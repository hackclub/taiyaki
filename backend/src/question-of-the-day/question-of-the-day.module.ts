import { Module } from '@nestjs/common';
import { SlackModule } from '../slack/slack.module';
import { HuddlesModule } from '../huddles/huddles.module';
import { QuestionOfTheDayService } from './question-of-the-day.service';

@Module({
  imports: [SlackModule, HuddlesModule],
  providers: [QuestionOfTheDayService],
})
export class QuestionOfTheDayModule {}
