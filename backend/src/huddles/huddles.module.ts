import { Module } from '@nestjs/common';
import { HuddlesController } from './huddles.controller';
import { HuddlesService } from './huddles.service';
import { HuddleTrackerService } from './huddle-tracker.service';
import { HuddleRoomService } from './huddle-room.service';
import { HuddleStatsService } from './huddle-stats.service';
import { HuddleCommandController } from './huddle-command.controller';
import { HuddlesAdminController } from './huddles-admin.controller';
import { SlackModule } from '../slack/slack.module';
import { PrismaService } from '../prisma.service';
import { YapModule } from '../yap/yap.module';

@Module({
  imports: [SlackModule, YapModule],
  controllers: [
    HuddlesController,
    HuddleCommandController,
    HuddlesAdminController,
  ],
  providers: [
    HuddlesService,
    HuddleTrackerService,
    HuddleRoomService,
    HuddleStatsService,
    PrismaService,
  ],
  exports: [HuddlesService, HuddleStatsService],
})
export class HuddlesModule {}
