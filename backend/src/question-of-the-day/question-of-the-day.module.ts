import { Module } from '@nestjs/common';
import { SlackModule } from '../slack/slack.module';
import { HuddlesModule } from '../huddles/huddles.module';
import { SongOfTheDayModule } from '../song-of-the-day/song-of-the-day.module';
import { YapModule } from '../yap/yap.module';
import { QuestionOfTheDayService } from './question-of-the-day.service';
import { DailyPostAdminController } from './daily-post-admin.controller';

@Module({
  imports: [SlackModule, HuddlesModule, SongOfTheDayModule, YapModule],
  controllers: [DailyPostAdminController],
  providers: [QuestionOfTheDayService],
})
export class QuestionOfTheDayModule {}
