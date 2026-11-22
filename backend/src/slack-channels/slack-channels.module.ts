import { Module } from '@nestjs/common';
import { SlackChannelsService } from './slack-channels.service';
import { SlackInteractivityController } from './slack-interactivity.controller';
import { SlackEventsController } from './slack-events.controller';
import { SlackChannelsAdminController } from './slack-channels-admin.controller';
import { SlackLeftService } from './slack-left.service';
import { SlackModule } from '../slack/slack.module';
import { PrismaService } from '../prisma.service';
import { YapModule } from '../yap/yap.module';
import { HuddlesModule } from '../huddles/huddles.module';

@Module({
  imports: [SlackModule, YapModule, HuddlesModule],
  controllers: [
    SlackInteractivityController,
    SlackEventsController,
    SlackChannelsAdminController,
  ],
  providers: [SlackChannelsService, SlackLeftService, PrismaService],
  exports: [SlackChannelsService],
})
export class SlackChannelsModule {}
