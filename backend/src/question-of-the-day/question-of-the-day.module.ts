import { Module } from '@nestjs/common';
import { SlackModule } from '../slack/slack.module';
import { QuestionOfTheDayService } from './question-of-the-day.service';

@Module({
  imports: [SlackModule],
  providers: [QuestionOfTheDayService],
})
export class QuestionOfTheDayModule {}
