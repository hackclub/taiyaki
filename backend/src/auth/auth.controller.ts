import {
  Controller,
  Post,
  Put,
  Get,
  Req,
  Res,
  Query,
  Body,
  ForbiddenException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiQuery,
  ApiBody,
} from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';
import {
  HCA_CALLBACK_PATH,
  HCA_NONCE_COOKIE,
  newOAuthNonce,
  setOAuthNonceCookie,
  takeOAuthNonceCookie,
} from './oauth-nonce';
import {
  AuthUrlResponse,
  AuthCallbackResponse,
  LogoutResponse,
  CompleteOnboardingResponse,
  OnboardingStatusResponse,
  RafflePosResponse,
  ReferralCodeResponse,
  ReferralsResponse,
  DisplayNameResponse,
} from './response';
import { DisplayNameDto } from './dto/display-name.dto';

@ApiTags('Auth')
@Controller('api/user/auth')
export class AuthController {
  private readonly SESSION_EXPIRY_MS = 21 * 24 * 60 * 60 * 1000;

  constructor(private authService: AuthService) {}

  @Get('login')
  @Public()
  @ApiOperation({ summary: 'Get HCA OAuth login URL' })
  @ApiQuery({ name: 'referralCode', required: false })
  @ApiQuery({ name: 'email', required: false })
  @ApiQuery({ name: 'utm_source', required: false })
  @ApiQuery({ name: 'redirect', required: false })
  @ApiOkResponse({ type: AuthUrlResponse })
  // Per client IP. Students sign up from school networks that share one
  // public address, so this has to absorb a classroom clicking at once while
  // still capping Airtable writes from a single source.
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async getAuthUrl(
    @Res({ passthrough: true }) res: Response,
    @Query('referralCode') referralCode?: string,
    @Query('email') email?: string,
    @Query('utm_source') utmSource?: string,
    @Query('redirect') redirect?: string,
  ): Promise<AuthUrlResponse> {
    // `redirect` rides in the signed state and the callback enforces
    // relative-paths-only, so a tampered value can't leave the origin.
    const nonce = newOAuthNonce();
    const result = this.authService.getAuthUrl(
      nonce,
      email,
      referralCode,
      redirect,
      utmSource,
    );
    setOAuthNonceCookie(res, HCA_NONCE_COOKIE, HCA_CALLBACK_PATH, nonce);
    return result;
  }

  @Get('callback')
  @Public()
  @ApiOperation({ summary: 'Handle HCA OAuth callback and redirect to app' })
  @ApiQuery({ name: 'code', required: true })
  @ApiQuery({ name: 'state', required: false })
  async handleCallback(
    @Query('code') code: string,
    @Query('state') state: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const cookieNonce = takeOAuthNonceCookie(
      req,
      res,
      HCA_NONCE_COOKIE,
      HCA_CALLBACK_PATH,
    );
    let result: Awaited<ReturnType<AuthService['handleCallback']>>;
    try {
      result = await this.authService.handleCallback(code, state, cookieNonce);
    } catch (error) {
      // Pressing the browser's back button out of onboarding comes back
      // through here with a used nonce, code or state. If they're already
      // signed in, send them back into the app (which picks onboarding up
      // again) instead of showing the raw error. Bans and eligibility still
      // show theirs.
      if (
        !(error instanceof ForbiddenException) &&
        (await this.authService.hasValidSession(
          req.cookies?.sessionId as string | undefined,
        ))
      ) {
        return res.redirect('/app');
      }
      throw error;
    }

    // Secure is always on: browsers treat http://localhost as secure, so
    // local dev still gets the cookie.
    res.cookie('sessionId', result.sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: this.cookieSameSite(),
      path: '/',
      domain: this.cookieDomain(),
      maxAge: this.SESSION_EXPIRY_MS,
    });

    if (result.isNewUser) {
      res.cookie('email', result.user.email, {
        httpOnly: true,
        secure: true,
        sameSite: this.cookieSameSite(),
        path: '/',
        domain: this.cookieDomain(),
        maxAge: 10 * 60 * 1000,
      });
    }

    const defaultPath = result.isNewUser ? '/app/onboarding' : '/app';
    // const defaultPath = '/app';
    // New users always land on onboarding — a stored redirect (e.g. back to
    // the admin login's target) must not let them skip it.
    const redirectPath = result.isNewUser
      ? defaultPath
      : (result.redirectPath ?? defaultPath);
    res.redirect(this.safeRedirectPath(redirectPath));
  }

  /**
   * Prevent open redirects: only same-site paths. Resolving against a dummy
   * origin also catches tricks like `/\evil.com`, which browsers treat as
   * `//evil.com`.
   */
  private safeRedirectPath(path: unknown): string {
    if (typeof path !== 'string' || !path.startsWith('/')) return '/app';
    try {
      const base = 'https://taiyaki.invalid';
      const url = new URL(path, base);
      if (url.origin !== base) return '/app';
      return `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return '/app';
    }
  }

  private cookieSameSite(): 'strict' | 'lax' {
    return process.env.NODE_ENV === 'production' ? 'strict' : 'lax';
  }

  private cookieDomain(): string | undefined {
    return (
      process.env.COOKIE_DOMAIN ||
      (process.env.NODE_ENV === 'production' ? undefined : 'localhost')
    );
  }

  @Get('me')
  @SkipThrottle()
  @ApiOperation({ summary: 'Get current user' })
  async getCurrentUser(@Req() req: Request) {
    return this.authService.getCurrentUser(req.cookies.sessionId);
  }

  @Post('verify-session')
  @ApiOperation({ summary: 'Verify current session' })
  async verifySession(@Req() req: Request) {
    const sessionId = req.cookies.sessionId;
    return this.authService.getCurrentUser(sessionId);
  }

  @Post('logout')
  @ApiOperation({ summary: 'Logout and clear session' })
  @ApiOkResponse({ type: LogoutResponse })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponse> {
    const sessionId = req.cookies.sessionId;

    const cookieOptions = {
      httpOnly: true,
      secure: true,
      sameSite: this.cookieSameSite(),
      path: '/',
      domain: this.cookieDomain(),
    };

    res.clearCookie('sessionId', cookieOptions);
    res.clearCookie('email', cookieOptions);

    return this.authService.logout(sessionId);
  }

  @Post('complete-onboarding')
  @ApiOperation({ summary: 'Mark onboarding as complete' })
  @ApiOkResponse({ type: CompleteOnboardingResponse })
  async completeOnboarding(
    @Req() req: Request,
  ): Promise<CompleteOnboardingResponse> {
    const userId = req.user.userId;
    return this.authService.completeOnboarding(userId);
  }

  @Get('onboarding-status')
  @ApiOperation({ summary: 'Get onboarding status' })
  @ApiOkResponse({ type: OnboardingStatusResponse })
  async getOnboardingStatus(
    @Req() req: Request,
  ): Promise<OnboardingStatusResponse> {
    const userId = req.user.userId;
    return this.authService.getOnboardingStatus(userId);
  }

  @Get('raffle-pos')
  @ApiOperation({ summary: 'Get raffle position' })
  @ApiOkResponse({ type: RafflePosResponse })
  async getRafflePos(@Req() req: Request): Promise<RafflePosResponse> {
    const userId = req.user.userId;
    return this.authService.getRafflePos(userId);
  }

  @Get('referral-code')
  @ApiOperation({ summary: 'Get or generate referral code' })
  @ApiOkResponse({ type: ReferralCodeResponse })
  async getReferralCode(@Req() req: Request): Promise<ReferralCodeResponse> {
    const userId = req.user.userId;
    return this.authService.getReferralCode(userId);
  }

  @Get('referrals')
  @ApiOperation({ summary: 'Get list of users referred by current user' })
  @ApiOkResponse({ type: ReferralsResponse })
  async getReferrals(@Req() req: Request): Promise<ReferralsResponse> {
    const userId = req.user.userId;
    return this.authService.getReferrals(userId);
  }

  @Put('display-name')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Set the name other players see (empty goes back to your Slack name)',
  })
  @ApiOkResponse({ type: DisplayNameResponse })
  async setDisplayName(
    @Req() req: Request,
    @Body() dto: DisplayNameDto,
  ): Promise<DisplayNameResponse> {
    return this.authService.setDisplayName(req.user.userId, dto.displayName);
  }

  @Post('sync')
  @ApiOperation({
    summary: 'Get re-login URL to force sync user data from HCA',
  })
  @ApiOkResponse({ type: AuthUrlResponse })
  @ApiBody({
    required: false,
    schema: {
      type: 'object',
      properties: {
        redirectPath: { type: 'string' },
        // the ship step's re-auth also asks for birthdate, address, phone and
        // basic_info, which plain login leaves out
        forShipping: { type: 'boolean' },
      },
    },
  })
  async syncHcaData(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: { redirectPath?: string; forShipping?: boolean },
  ): Promise<AuthUrlResponse> {
    const nonce = newOAuthNonce();
    const result = this.authService.getAuthUrl(
      nonce,
      req.user.email,
      undefined,
      body?.redirectPath,
      undefined,
      body?.forShipping === true,
    );
    setOAuthNonceCookie(res, HCA_NONCE_COOKIE, HCA_CALLBACK_PATH, nonce);
    return result;
  }
}
