import { Module } from '@nestjs/common';
import { SongOfTheDayController } from './song-of-the-day.controller';
import { SongOfTheDayService } from './song-of-the-day.service';

@Module({
  controllers: [SongOfTheDayController],
  providers: [SongOfTheDayService],
  exports: [SongOfTheDayService],
})
export class SongOfTheDayModule {}
