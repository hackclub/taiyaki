import { Module } from '@nestjs/common';
import { SlackModule } from '../slack/slack.module';
import { HuddlesModule } from '../huddles/huddles.module';
import { SongOfTheDayModule } from '../song-of-the-day/song-of-the-day.module';
import { QuestionOfTheDayService } from './question-of-the-day.service';

@Module({
  imports: [SlackModule, HuddlesModule, SongOfTheDayModule],
  providers: [QuestionOfTheDayService],
})
export class QuestionOfTheDayModule {}
