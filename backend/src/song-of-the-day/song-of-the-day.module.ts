import { Module } from '@nestjs/common';
import { SongOfTheDayController } from './song-of-the-day.controller';
import { SongOfTheDayService } from './song-of-the-day.service';
import { SongPickService } from './song-pick.service';

@Module({
  controllers: [SongOfTheDayController],
  providers: [SongOfTheDayService, SongPickService],
  exports: [SongOfTheDayService, SongPickService],
})
export class SongOfTheDayModule {}
