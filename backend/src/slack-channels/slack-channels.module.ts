import { Module } from '@nestjs/common';
import { SlackChannelsService } from './slack-channels.service';
import { SlackInteractivityController } from './slack-interactivity.controller';
import { SlackEventsController } from './slack-events.controller';
import { SlackLeftService } from './slack-left.service';
import { SlackModule } from '../slack/slack.module';
import { PrismaService } from '../prisma.service';

@Module({
  imports: [SlackModule],
  controllers: [SlackInteractivityController, SlackEventsController],
  providers: [SlackChannelsService, SlackLeftService, PrismaService],
  exports: [SlackChannelsService],
})
export class SlackChannelsModule {}
