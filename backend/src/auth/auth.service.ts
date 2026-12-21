import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { AirtableService } from '../airtable/airtable.service';
import { SlackService } from '../slack/slack.service';
import { SlackChannelsService } from '../slack-channels/slack-channels.service';
import { StreakService } from '../streaks/streak.service';
import { isAgedOut, isHackClubEmail } from '../utils/age';
import { normaliseEmail } from '../utils/email';
import {
  firstNameOrNull,
  normalizeDisplayName,
  resolveDisplayName,
  slackIdsNeedingNames,
} from '../user/display-name';
import { slackAvatarUrl } from '../user/avatar';
import { Role } from './enums/role.enum';

import { createHmac } from 'crypto';
import * as jose from 'jose';
import { isEmail } from 'class-validator';
import { safeEqual } from './oauth-nonce';

interface HackClubTokenResponse {
  access_token: string;
  token_type: string;
  id_token: string;
  // space-separated scopes HCA actually granted
  scope?: string;
}

// Subset of one entry in REST /api/v1/me `identity.addresses`. HCA drops blank
// fields, so everything is optional here even where HCA's model requires it.
interface HackClubRestAddress {
  first_name?: string;
  last_name?: string;
  primary?: boolean;
}

interface HackClubAddress {
  street_address?: string;
  locality?: string;
  region?: string;
  postal_code?: string;
  country?: string;
}

interface HackClubIdTokenClaims {
  iss: string;
  sub: string;
  aud: string;
  exp: number;
  iat: number;
  name?: string;
  given_name?: string;
  family_name?: string;
  nickname?: string;
  updated_at?: number;
  email?: string;
  email_verified?: boolean;
  phone_number?: string;
  phone_number_verified?: boolean;
  birthdate?: string;
  address?: HackClubAddress;
  slack_id?: string;
  verification_status?: string;
  ysws_eligible?: boolean;
}

// Admin CSV import creates users before they've ever signed in, with a
// stand-in hcaId (see AdminService). Their first real login claims the row.
const isPlaceholderHcaId = (hcaId: string) => hcaId.startsWith('import-');

const DEFAULT_SCOPES =
  'openid email name profile birthdate address verification_status slack_id basic_info phone';
// Shipping needs these, but prod trims login down with HACKCLUB_OAUTH_SCOPES
// so signing up doesn't ask for an address and birthday. The ship step's
// re-auth adds whichever of them login left out.
const SHIP_SCOPES = ['birthdate', 'address', 'phone', 'basic_info'];

@Injectable()
export class AuthService {
  private readonly SESSION_EXPIRY_MS = 21 * 24 * 60 * 60 * 1000;
  // Previews point this at a staging Hack Club Auth instance.
  private readonly HACKCLUB_AUTH_URL = (
    process.env.HACKCLUB_AUTH_URL || 'https://auth.hackclub.com'
  ).replace(/\/+$/, '');
  private readonly STATE_TTL_MS = 600000; // 10 minutes
  private jwks: jose.JWTVerifyGetKey | null = null;

  private getStateSecret(): string {
    const secret = process.env.STATE_SECRET || process.env.JWT_SECRET;
    if (!secret) {
      throw new HttpException(
        'STATE_SECRET not configured',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
    return secret;
  }

  private signState(payload: object): string {
    const data = JSON.stringify(payload);
    const signature = createHmac('sha256', this.getStateSecret())
      .update(data)
      .digest('hex');
    return Buffer.from(JSON.stringify({ data, signature })).toString(
      'base64url',
    );
  }

  private verifyState(encodedState: string): {
    referralCode: string | null;
    timestamp: number;
    redirectPath: string | null;
    utmSource: string | null;
    nonce?: string;
    shipScopes?: boolean;
  } {
    try {
      const { data, signature } = JSON.parse(
        Buffer.from(encodedState, 'base64url').toString(),
      );
      const expectedSignature = createHmac('sha256', this.getStateSecret())
        .update(data)
        .digest('hex');

      if (!safeEqual(signature, expectedSignature)) {
        throw new UnauthorizedException('Invalid state signature');
      }

      const payload = JSON.parse(data);

      if (Date.now() - payload.timestamp > this.STATE_TTL_MS) {
        throw new UnauthorizedException('State expired');
      }

      return payload;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new BadRequestException('Invalid state parameter');
    }
  }

  constructor(
    private prisma: PrismaService,
    private airtableService: AirtableService,
    private slackService: SlackService,
    private slackChannelsService: SlackChannelsService,
    private streakService: StreakService,
  ) {}

  private syncSlackTimezone(userId: number, slackUserId: string) {
    this.slackService
      .getSlackUserTimezone(slackUserId)
      .then(async (tz) => {
        if (!tz) return;
        await this.prisma.user.update({
          where: { userId },
          data: { timezone: tz },
        });
      })
      .catch((err) =>
        console.error(`Failed to sync Slack timezone for user ${userId}:`, err),
      );
  }

  private syncSlackDisplayName(userId: number, slackUserId: string) {
    this.slackService.refreshDisplayName(slackUserId).catch((err) =>
      console.error(
        `Failed to refresh Slack display name for user ${userId}:`,
        err,
      ),
    );
  }

  getAuthUrl(
    nonce: string,
    email?: string,
    referralCode?: string,
    redirectPath?: string,
    utmSource?: string,
    forShipping = false,
  ): { url: string } {
    // `email` is attacker-controlled on the public login route and gets
    // forwarded to Airtable, so only real email addresses get through.
    if (email !== undefined && email !== '' && !isEmail(email)) {
      throw new BadRequestException('Invalid email');
    }

    const clientId = process.env.HACKCLUB_CLIENT_ID;
    const redirectUri = process.env.HACKCLUB_REDIRECT_URI;

    if (!clientId || !redirectUri) {
      throw new HttpException(
        'OAuth not configured',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    const state = this.signState({
      referralCode: referralCode || null,
      timestamp: Date.now(),
      redirectPath: redirectPath || null,
      utmSource: utmSource || null,
      nonce,
      shipScopes: forShipping,
    });

    const loginScopes = (process.env.HACKCLUB_OAUTH_SCOPES || DEFAULT_SCOPES)
      .split(/\s+/)
      .filter(Boolean);
    const scope = [
      ...new Set([...loginScopes, ...(forShipping ? SHIP_SCOPES : [])]),
    ].join(' ');

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope,
      state,
    });

    if (email) {
      params.set('login_hint', email);

      this.airtableService
        .syncPreAuthSignUp(normaliseEmail(email))
        .catch((err) =>
          console.error('Error syncing pre-auth signUp to Airtable:', err),
        );
    }

    const oauthUrl = `${this.HACKCLUB_AUTH_URL}/oauth/authorize?${params.toString()}`;
    const joinParams = new URLSearchParams({ return_to: oauthUrl });
    if (email) joinParams.set('email', email);

    // return {
    //   url: `${this.HACKCLUB_AUTH_URL}/oauth/welcome?${joinParams.toString()}`,
    // };

    return {
      url: oauthUrl
    }
  }

  async handleCallback(
    code: string,
    state: string | undefined,
    cookieNonce: string | undefined,
  ): Promise<{
    sessionId: string;
    isNewUser: boolean;
    user: any;
    redirectPath: string | null;
  }> {
    const clientId = process.env.HACKCLUB_CLIENT_ID;
    const clientSecret = process.env.HACKCLUB_CLIENT_SECRET;
    const redirectUri = process.env.HACKCLUB_REDIRECT_URI;

    if (!clientId || !clientSecret || !redirectUri) {
      throw new HttpException(
        'OAuth not configured',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    if (!state) {
      throw new BadRequestException('Missing state parameter');
    }

    const { referralCode, redirectPath, utmSource, nonce, shipScopes } =
      this.verifyState(state);

    // The state must come back to the same browser that asked for it.
    if (!safeEqual(nonce, cookieNonce)) {
      throw new UnauthorizedException(
        'Login link expired or was opened in a different browser — try signing in again',
      );
    }

    const tokenResponse = await fetch(`${this.HACKCLUB_AUTH_URL}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
        grant_type: 'authorization_code',
      }).toString(),
    });

    if (!tokenResponse.ok) {
      const error = await tokenResponse.text();
      console.error('Token exchange failed:', error);
      throw new UnauthorizedException('Failed to authenticate with Hack Club');
    }

    const tokens: HackClubTokenResponse = await tokenResponse.json();

    const userInfoResponse = await fetch(
      `${this.HACKCLUB_AUTH_URL}/oauth/userinfo`,
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      },
    );

    if (!userInfoResponse.ok) {
      throw new UnauthorizedException(
        'Failed to fetch user info from Hack Club',
      );
    }

    const userInfo = await userInfoResponse.json();

    if (!userInfo.email) {
      throw new BadRequestException('Email not provided by Hack Club Auth');
    }

    const claims: HackClubIdTokenClaims = {
      iss: this.HACKCLUB_AUTH_URL,
      sub: userInfo.sub,
      aud: process.env.HACKCLUB_CLIENT_ID,
      exp: 0,
      iat: 0,
      email: userInfo.email,
      email_verified: userInfo.email_verified,
      phone_number: userInfo.phone_number,
      phone_number_verified: userInfo.phone_number_verified,
      name: userInfo.name,
      given_name: userInfo.given_name,
      family_name: userInfo.family_name,
      nickname: userInfo.nickname,
      updated_at: userInfo.updated_at,
      birthdate: userInfo.birthdate,
      address: userInfo.address,
      slack_id: userInfo.slack_id,
      verification_status: userInfo.verification_status,
      ysws_eligible: userInfo.ysws_eligible,
    };

    const { user, isNewUser } = await this.findOrCreateUser(
      claims,
      referralCode,
      utmSource,
    );

    if (user.banned) {
      throw new ForbiddenException('Your account has been banned.');
    }

    // The ship re-auth asks for these, and one that brings neither over looks
    // like nothing happened. Logging what HCA granted tells "scope not
    // granted" apart from "the account just doesn't have it". Names only, no
    // values. Plain logins don't ask for them, so they'd always be missing.
    const missingClaims = [
      !claims.birthdate && 'birthdate',
      !claims.address?.street_address && 'address',
    ].filter(Boolean);
    if (shipScopes && missingClaims.length > 0) {
      console.warn(
        `[Auth] ship re-auth: HCA sent no ${missingClaims.join(' or ')} for user ${user.userId} (granted scopes: ${tokens.scope ?? 'not reported'})`,
      );
    }

    const yswsExemptRoles: string[] = [
      Role.Reviewer,
      Role.Tier2Reviewer,
      Role.Admin,
      Role.EventViewer,
      Role.Superadmin,
    ];
    // Hack Club staff sign in with their @hackclub.com address, whatever
    // their age.
    const hackClubStaff =
      claims.email_verified !== false && isHackClubEmail(claims.email);
    // Only gate first-time signups. Users who joined while eligible but have
    // since aged out of Hack Club must still be able to log in so they can
    // ship their pre-existing projects and spend their balance.
    if (
      claims.ysws_eligible === false &&
      isNewUser &&
      !hackClubStaff &&
      !user.roles.some((r) => yswsExemptRoles.includes(r))
    ) {
      throw new ForbiddenException('You are not eligible for YSWS.');
    }

    await this.syncAddressName(user.userId, tokens.access_token);

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.userId,
        expiresAt: new Date(Date.now() + this.SESSION_EXPIRY_MS),
      },
    });

    return {
      sessionId: session.id,
      isNewUser: !user.onboardComplete || user.firstName === 'Temporary',
      user: {
        userId: user.userId,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      redirectPath,
    };
  }

  // The OIDC address claim has no recipient name, so read it from the primary
  // address in HCA's REST API. The access token only exists during the
  // callback; any failure keeps the stored name and lets the login continue.
  private async syncAddressName(userId: number, accessToken: string) {
    let addresses: HackClubRestAddress[];
    try {
      const response = await fetch(`${this.HACKCLUB_AUTH_URL}/api/v1/me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        console.error(
          `[Auth] HCA /api/v1/me returned ${response.status} for user ${userId}`,
        );
        return;
      }
      const body = await response.json();
      // HCA's compact_blank removes an empty `addresses` array entirely, so a
      // missing key with the address scope granted means "no addresses".
      if (!Array.isArray(body?.scopes) || !body.scopes.includes('address')) {
        return;
      }
      addresses = Array.isArray(body.identity?.addresses)
        ? body.identity.addresses
        : [];
    } catch (error) {
      console.error(`[Auth] HCA /api/v1/me failed for user ${userId}:`, error);
      return;
    }

    const primary = addresses.find((a) => a.primary === true);

    try {
      await this.prisma.user.update({
        where: { userId },
        data: {
          addressFirstName: primary?.first_name || null,
          addressLastName: primary?.last_name || null,
        },
      });
    } catch (error) {
      console.error(`[Auth] Saving address name failed for user ${userId}:`, error);
    }
  }

  private async verifyIdToken(idToken: string): Promise<HackClubIdTokenClaims> {
    if (!this.jwks) {
      this.jwks = jose.createRemoteJWKSet(
        new URL(`${this.HACKCLUB_AUTH_URL}/oauth/discovery/keys`),
      );
    }

    try {
      const { payload } = await jose.jwtVerify(idToken, this.jwks, {
        issuer: this.HACKCLUB_AUTH_URL,
        audience: process.env.HACKCLUB_CLIENT_ID,
      });
      return payload as unknown as HackClubIdTokenClaims;
    } catch (error) {
      console.error('ID token verification failed:', error);
      throw new UnauthorizedException('Invalid ID token');
    }
  }

  private async resolveReferrer(
    referralCode: string | null,
    selfUserId?: number,
  ): Promise<number | null> {
    if (!referralCode) return null;

    const referrer = await this.prisma.user.findUnique({
      where: { referralCode },
      select: { userId: true },
    });

    if (!referrer) return null;
    if (selfUserId && referrer.userId === selfUserId) return null;

    return referrer.userId;
  }

  /**
   * A `?ref=` that isn't anyone's referral code is a campaign link
   * (`?ref=haven`), the way the RSVP site used it. Keep it as the source so
   * those sign-ups show up under it on the admin dashboard. Cleaned to
   * lowercase letters, numbers, - and _ (at most 64), since it's
   * user-controlled and shown in admin.
   */
  private refAsSource(referralCode: string | null): string | null {
    if (!referralCode) return null;
    const cleaned = referralCode
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 64);
    return cleaned || null;
  }

  private async findOrCreateUser(
    claims: HackClubIdTokenClaims,
    referralCode: string | null,
    utmSource: string | null,
  ) {
    const email = claims.email && normaliseEmail(claims.email);
    const hcaId = claims.sub;

    let existingUser = await this.prisma.user.findUnique({ where: { hcaId } });
    if (!existingUser) {
      existingUser = await this.prisma.user.findUnique({ where: { email } });
      // Falling back to email only adopts rows that were never tied to an HCA
      // identity, and only on a verified email. Otherwise a second HCA
      // account carrying the same email would be logged into the first one.
      if (existingUser) {
        if (
          existingUser.hcaId &&
          !isPlaceholderHcaId(existingUser.hcaId) &&
          existingUser.hcaId !== hcaId
        ) {
          throw new ForbiddenException(
            'This email is already linked to a different Hack Club account',
          );
        }
        if (claims.email_verified === false) {
          throw new ForbiddenException(
            'Verify your email on Hack Club Auth, then sign in again',
          );
        }
      }
    }

    if (!existingUser) {
      const hackatimeAccount = await this.checkHackatimeAccount(email);

      const firstName = claims.given_name || 'Temporary';
      const lastName = claims.family_name || 'User';
      const birthday = claims.birthdate ? new Date(claims.birthdate) : null;
      const slackUserId = claims.slack_id || null;
      const verificationStatus = claims.verification_status || null;

      let rafflePos: string | null = null;
      try {
        const airtableUser = await this.prisma.$queryRaw<
          Array<{
            code: string | null;
          }>
        >`
          SELECT CAST(code AS TEXT) as code
          FROM users_airtable
          WHERE email = ${email}
          LIMIT 1
        `;

        if (airtableUser && airtableUser.length > 0) {
          rafflePos = airtableUser[0].code ?? null;
        } else {
          const maxUserCodeResult = await this.prisma.$queryRaw<
            Array<{ max_code: string | null }>
          >`
            SELECT CAST(MAX(CAST(raffle_pos AS INTEGER)) AS TEXT) as max_code
            FROM users WHERE raffle_pos IS NOT NULL AND raffle_pos ~ '^[0-9]+$'
          `;
          const maxAirtableCodeResult = await this.prisma.$queryRaw<
            Array<{ max_code: string | null }>
          >`
            SELECT CAST(MAX(code) AS TEXT) as max_code FROM users_airtable
          `;
          const maxUserCode = maxUserCodeResult?.[0]?.max_code
            ? parseInt(maxUserCodeResult[0].max_code, 10)
            : 0;
          const maxAirtableCode = maxAirtableCodeResult?.[0]?.max_code
            ? parseInt(maxAirtableCodeResult[0].max_code, 10)
            : 0;
          rafflePos = (Math.max(maxUserCode, maxAirtableCode) + 1).toString();
        }
      } catch (error) {
        console.error('Error checking users_airtable:', error);
      }

      const referredByUserId = await this.resolveReferrer(referralCode);

      existingUser = await this.prisma.user.create({
        data: {
          hcaId,
          email,
          firstName,
          lastName,
          birthday,
          slackUserId,
          verificationStatus,
          phoneNumber: claims.phone_number || null,
          phoneNumberVerified: claims.phone_number_verified ?? null,
          addressLine1: claims.address?.street_address?.split('\n')[0] || null,
          addressLine2: claims.address?.street_address?.split('\n')[1] || null,
          city: claims.address?.locality || null,
          state: claims.address?.region || null,
          zipCode: claims.address?.postal_code || null,
          country: claims.address?.country || null,
          roles: ['user'],
          hackatimeAccount: hackatimeAccount?.toString() || null,
          ...(referredByUserId
            ? { referredBy: { connect: { userId: referredByUserId } } }
            : {}),
          rafflePos,
          utmSource: referredByUserId
            ? (utmSource ? `${utmSource}+referral` : 'referral')
            : utmSource || this.refAsSource(referralCode),
        },
      });

      const newUserId = existingUser.userId;
      void (async () => {
        await this.airtableService.syncUserEvent(email, newUserId, 'signUp');
        await this.airtableService.syncUserEvent(
          email,
          newUserId,
          'authedWithHCA',
        );
      })().catch((err) =>
        console.error('Error syncing sign-up events to Airtable:', err),
      );

      if (slackUserId) {
        this.syncSlackTimezone(existingUser.userId, slackUserId);
        this.syncSlackDisplayName(existingUser.userId, slackUserId);
      }

      return { user: existingUser, isNewUser: true };
    }

    const updateData: Record<string, any> = {};
    const previousEmail = existingUser.email;
    let emailChanged = false;
    if (!existingUser.hcaId || isPlaceholderHcaId(existingUser.hcaId)) {
      updateData.hcaId = hcaId;
    }
    // A user may change their email in HCA; we match by hcaId, so sync the
    // fresh email back to our record. Guard against the (anomalous) case where
    // the new email already belongs to a different account to avoid hitting the
    // unique constraint.
    if (email && existingUser.email !== email) {
      const conflicting = await this.prisma.user.findUnique({
        where: { email },
        select: { userId: true },
      });
      if (conflicting && conflicting.userId !== existingUser.userId) {
        console.error(
          `Cannot sync new HCA email for user ${existingUser.userId}: email ${email} already belongs to user ${conflicting.userId}`,
        );
      } else {
        updateData.email = email;
        emailChanged = true;
      }
    }
    // Referrals only apply to new users — existing users cannot retroactively gain a referrer
    if (claims.given_name && existingUser.firstName !== claims.given_name) {
      updateData.firstName = claims.given_name;
    }
    if (claims.family_name && existingUser.lastName !== claims.family_name) {
      updateData.lastName = claims.family_name;
    }
    if (claims.slack_id && existingUser.slackUserId !== claims.slack_id) {
      updateData.slackUserId = claims.slack_id;
    }
    if (
      claims.verification_status &&
      existingUser.verificationStatus !== claims.verification_status
    ) {
      updateData.verificationStatus = claims.verification_status;
    }
    if (
      claims.phone_number !== undefined &&
      (existingUser.phoneNumber ?? null) !== (claims.phone_number || null)
    ) {
      // Only overwrite the verified flag when a new number actually arrived —
      // otherwise a claim without the flag would clobber a known-good value.
      updateData.phoneNumber = claims.phone_number || null;
      if (claims.phone_number) {
        updateData.phoneNumberVerified = claims.phone_number_verified ?? false;
      }
    }
    if (claims.birthdate) {
      const incomingBirthday = new Date(claims.birthdate);
      if (
        !existingUser.birthday ||
        existingUser.birthday.getTime() !== incomingBirthday.getTime()
      ) {
        updateData.birthday = incomingBirthday;
      }
    }
    // The HCA address replaces ours as a unit, so a changed address can't
    // leave stale pieces (a dropped line 2, a missing region) merged into the
    // new one. A claim without a street address is skipped rather than
    // applied, so a transiently empty claim never wipes a stored address.
    if (claims.address?.street_address) {
      const line1 = claims.address.street_address.split('\n')[0] || null;
      const line2 = claims.address.street_address.split('\n')[1] || null;
      const incomingAddress = {
        addressLine1: line1,
        addressLine2: line2,
        city: claims.address.locality || null,
        state: claims.address.region || null,
        zipCode: claims.address.postal_code || null,
        country: claims.address.country || null,
      };
      if (
        Object.entries(incomingAddress).some(
          ([field, value]) => existingUser[field] !== value,
        )
      ) {
        Object.assign(updateData, incomingAddress);
      }
    }

    if (Object.keys(updateData).length > 0) {
      existingUser = await this.prisma.user.update({
        where: { userId: existingUser.userId },
        data: updateData,
      });
    }

    // Propagate the email change to the linked Airtable record so Loops /
    // transactional emails follow the new address.
    if (emailChanged) {
      this.airtableService
        .updateUserEmail(previousEmail, email, existingUser.airtableRecId)
        .catch((err) =>
          console.error('Error syncing email change to Airtable:', err),
        );
    }

    const effectiveSlackUserId =
      (updateData.slackUserId as string | undefined) ?? existingUser.slackUserId;
    if (
      effectiveSlackUserId &&
      (updateData.slackUserId || !existingUser.timezone)
    ) {
      this.syncSlackTimezone(existingUser.userId, effectiveSlackUserId);
    }
    if (effectiveSlackUserId) {
      this.syncSlackDisplayName(existingUser.userId, effectiveSlackUserId);
    }

    return { user: existingUser, isNewUser: false };
  }

  async hasValidSession(sessionId: string | undefined): Promise<boolean> {
    if (!sessionId) return false;
    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
      select: { expiresAt: true, user: { select: { banned: true } } },
    });
    return !!session && session.expiresAt >= new Date() && !session.user.banned;
  }

  async getCurrentUser(sessionId: string) {
    if (!sessionId) {
      throw new UnauthorizedException('Session not found');
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          select: {
            userId: true,
            hcaId: true,
            firstName: true,
            lastName: true,
            email: true,
            birthday: true,
            ageOverride: true,
            slackUserId: true,
            verificationStatus: true,
            roles: true,
            onboardComplete: true,
            onboardedAt: true,
            hackatimeAccount: true,
            hackatimeStartDate: true,
            referralCode: true,
            referredByUserId: true,
            rafflePos: true,
            createdAt: true,
            updatedAt: true,
            addressLine1: true,
            city: true,
            state: true,
            country: true,
            zipCode: true,
            timezone: true,
            currentStreak: true,
            longestStreak: true,
            lastActiveDate: true,
            // the name they set in their profile (null = use the Slack name)
            displayName: true,
            projects: {
              where: { deletedAt: null },
              include: { submissions: true },
            },
          },
        },
      },
    });

    if (!session || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired session');
    }

    const user = session.user as any;
    const hasAddress = !!(
      user.addressLine1 &&
      user.city &&
      user.state &&
      user.country &&
      user.zipCode
    );
    const {
      addressLine1,
      city,
      state,
      country,
      zipCode,
      ...userWithoutAddress
    } = user;
    if (userWithoutAddress.projects) {
      userWithoutAddress.projects = userWithoutAddress.projects.map(
        ({
          hoursJustification: _hoursJustification,
          adminComment: _adminComment,
          joeProjectId: _joeProjectId,
          joeFraudPassed: _joeFraudPassed,
          joeFraudReviewedAt: _joeFraudReviewedAt,
          joeReviewResult: _joeReviewResult,
          joeTrustScore: _joeTrustScore,
          joeJustification: _joeJustification,
          joeCreditedHours: _joeCreditedHours,
          joeDeflateHours: _joeDeflateHours,
          joeHackatimeRanges: _joeHackatimeRanges,
          joeOutcomeStatus: _joeOutcomeStatus,
          joeOutcomeReason: _joeOutcomeReason,
          joeOutcomeRecordedAt: _joeOutcomeRecordedAt,
          submissions,
          ...project
        }: any) => ({
          ...project,
          submissions: (submissions || []).map((s: any) => {
            const {
              reviewPassed: _rp,
              silentReject: _sr,
              pendingSendEmail: _pe,
              finalizedAt: _fa,
              reviewedBy: _rb,
              airtableRecId: _ar,
              reviewerAnalysis: _ra,
              aiHours: _ah,
              aiReductionApplied: _ara,
              // Admin-queue escalation is internal — mirror the deny list in
              // ProjectsService.scopeSubmissionForUser.
              sentToAdminAt: _sa,
              sentToAdminById: _sb,
              sentToAdminNote: _sn,
              claimedById: _cb,
              claimedAt: _ca,
              claimHeartbeatAt: _ch,
              reviewedAt: _rat,
              reviewerPayoutId: _rpi,
              reviewerApprovedHours: _rah,
              tier2ReviewedAt: _t2a,
              tier2ReviewedById: _t2b,
              tier2Note: _t2n,
              tier2Justification: _t2j,
              ...safe
            } = s;
            const approvalStatus = s.silentReject
              ? 'pending'
              : s.approvalStatus;
            return {
              ...safe,
              approvalStatus,
              hoursJustification:
                approvalStatus === 'pending' ? null : safe.hoursJustification,
            };
          }),
        }),
      );
    }

    const slackDisplayName = user.slackUserId
      ? await this.slackService.getDisplayName(user.slackUserId)
      : null;

    const decayedStreak = this.streakService.applyLazyDecay({
      currentStreak: user.currentStreak ?? 0,
      lastActiveDate: user.lastActiveDate ?? null,
      timezone: user.timezone ?? null,
    });

    // Drives the "aged out" notice on the new-project form, so Hack Club
    // emails (who can start projects at any age) never see it.
    const agedOut =
      isAgedOut(user.birthday, user.ageOverride) && !isHackClubEmail(user.email);

    return {
      ...userWithoutAddress,
      currentStreak: decayedStreak,
      hasAddress,
      slackDisplayName,
      // their Slack picture, for the profile window
      avatarUrl: slackAvatarUrl(session.user.slackUserId),
      agedOut,
    };
  }

  /**
   * Set the name other players see (explore, public project page, your sign).
   * Empty goes back to the Slack name. Cosmetic only: firstName/lastName
   * (Unified, shipping, Airtable) are untouched.
   */
  async setDisplayName(userId: number, raw: string | null) {
    const customDisplayName = normalizeDisplayName(raw);
    const user = await this.prisma.user.update({
      where: { userId },
      data: { displayName: customDisplayName },
      select: { displayName: true, slackUserId: true, firstName: true },
    });
    const slackNames = await this.slackService.getDisplayNames(
      slackIdsNeedingNames([user]),
    );
    return {
      customDisplayName: user.displayName,
      // same fallback as the sign: first name when Slack can't say
      displayName: resolveDisplayName(
        user,
        slackNames,
        firstNameOrNull(user.firstName),
      ),
    };
  }

  async logout(sessionId: string) {
    if (sessionId) {
      await this.prisma.userSession.deleteMany({ where: { id: sessionId } });
    }
    return { message: 'Logged out successfully' };
  }

  async getRafflePos(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: { rafflePos: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return { rafflePos: user.rafflePos };
  }

  async getReferralCode(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: { referralCode: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    if (user.referralCode) {
      return { referralCode: user.referralCode };
    }

    const updated = await this.prisma.user.update({
      where: { userId },
      data: { referralCode: userId.toString() },
      select: { referralCode: true },
    });

    return { referralCode: updated.referralCode };
  }

  async getReferrals(userId: number) {
    const users = await this.prisma.user.findMany({
      where: { referredByUserId: userId },
      select: {
        slackUserId: true,
        displayName: true,
        onboardComplete: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const slackNames = await this.slackService.getDisplayNames(
      slackIdsNeedingNames(users),
    );

    return {
      referrals: users.map((u) => ({
        slackUserId: u.slackUserId,
        displayName: resolveDisplayName(u, slackNames),
        onboardComplete: u.onboardComplete,
        createdAt: u.createdAt.toISOString(),
      })),
    };
  }

  async completeOnboarding(userId: number) {
    const user = await this.prisma.user.update({
      where: { userId },
      data: { onboardComplete: true },
    });

    this.airtableService
      .syncUserEvent(user.email, userId, 'onboardingCompleted')
      .catch((err) =>
        console.error(
          'Error syncing onboardingCompleted event to Airtable:',
          err,
        ),
      );

    this.slackChannelsService
      .inviteSingleUser(userId)
      .catch((err) =>
        console.error('[SlackChannels] inviteSingleUser failed:', err),
      );

    return {
      message: 'Onboarding completed successfully',
      user: {
        userId: user.userId,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        onboardComplete: user.onboardComplete,
      },
    };
  }

  async getOnboardingStatus(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: {
        onboardComplete: true,
        firstName: true,
        lastName: true,
        birthday: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // birthday is optional, so a missing one counts the same as the placeholder
    const defaultBirthday = new Date('2000-01-01');
    const needsBirthday =
      !user.birthday || user.birthday.getTime() === defaultBirthday.getTime();
    const isTemporaryUser = user.firstName === 'Temporary';

    return {
      onboardComplete: user.onboardComplete,
      needsBirthday,
      isTemporaryUser,
      hasPrefilledData: !isTemporaryUser && !needsBirthday,
    };
  }

  async checkHackatimeAccount(email: string): Promise<number | null> {
    const STATS_API_KEY = process.env.STATS_API_KEY;

    if (!STATS_API_KEY) {
      console.warn('STATS_API_KEY not configured, skipping Hackatime lookup');
      return null;
    }

    try {
      const encodedEmail = encodeURIComponent(email);
      const url = `https://hackatime.hackclub.com/api/v1/users/lookup_email/${encodedEmail}`;

      const res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${STATS_API_KEY}` },
      });

      if (!res.ok) {
        if (res.status === 404) return null;
        console.error('Failed to check Hackatime account:', res.status);
        return null;
      }

      const data = await res.json();
      return data.user_id || null;
    } catch (error) {
      console.error('Error checking Hackatime account:', error);
      return null;
    }
  }
}
