import { Module } from '@nestjs/common';
import { UserService } from './user.service';
import { PrismaService } from '../prisma.service';
import { SlackModule } from '../slack/slack.module';

@Module({
  imports: [SlackModule],
  providers: [UserService, PrismaService],
})
export class UserModule {}
