import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { Role } from '../auth/enums/role.enum';
import { hasRole } from '../auth/roles.util';

const FIELDS = {
  userId: true,
  firstName: true,
  lastName: true,
  email: true,
  slackUserId: true,
  roles: true,
} as const;

type Row = {
  userId: number;
  firstName: string;
  lastName: string;
  email: string;
  slackUserId: string | null;
  roles: string[];
};

/** Roles that can already edit the FAQ and guides without being a collaborator. */
const CAN_EDIT_ALREADY = [Role.Admin, Role.EventViewer];

/**
 * FAQ collaborators: people given the `faq_editor` role, which opens the FAQ
 * and guides pages of the admin dashboard. Admins add and remove them from the
 * FAQ page.
 */
@Injectable()
export class FaqEditorsService {
  constructor(private prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.user.findMany({
      where: { roles: { has: Role.FaqEditor } },
      select: FIELDS,
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    return rows.map((r) => this.shape(r));
  }

  /** Up to 10 people matching a name, email or Slack ID. */
  async search(query: string) {
    const q = (query ?? '').trim();
    if (q.length < 2) return [];
    const words = q.split(/\s+/).slice(0, 3);
    const rows = await this.prisma.user.findMany({
      where: {
        AND: words.map((w) => ({
          OR: [
            { email: { contains: w, mode: 'insensitive' as const } },
            { firstName: { contains: w, mode: 'insensitive' as const } },
            { lastName: { contains: w, mode: 'insensitive' as const } },
            { slackUserId: { equals: w.toUpperCase() } },
            { slackUsername: { contains: w, mode: 'insensitive' as const } },
          ],
        })),
      },
      select: FIELDS,
      take: 10,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.shape(r));
  }

  async add(userId: number) {
    const user = await this.find(userId);
    if (user.roles.includes(Role.FaqEditor)) return this.shape(user);
    if (hasRole(user.roles, ...CAN_EDIT_ALREADY)) {
      throw new BadRequestException(
        `${this.name(user)} can already edit the FAQ.`,
      );
    }
    const updated = await this.prisma.user.update({
      where: { userId },
      data: { roles: [...user.roles, Role.FaqEditor] },
      select: FIELDS,
    });
    return this.shape(updated);
  }

  async remove(userId: number) {
    const user = await this.find(userId);
    const roles = user.roles.filter((r) => r !== String(Role.FaqEditor));
    if (roles.length !== user.roles.length) {
      await this.prisma.user.update({
        where: { userId },
        data: { roles: roles.length ? roles : [Role.User] },
      });
    }
    return { success: true };
  }

  private async find(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: FIELDS,
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  private name(u: Row) {
    return `${u.firstName} ${u.lastName}`.trim() || u.email;
  }

  private shape(u: Row) {
    return {
      userId: u.userId,
      name: this.name(u),
      email: u.email,
      slackUserId: u.slackUserId,
      isEditor: u.roles.includes(Role.FaqEditor),
      canEditAlready: hasRole(u.roles, ...CAN_EDIT_ALREADY),
    };
  }
}
