import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SongOfTheDayService } from './song-of-the-day.service';
import { SongOfTheDayResponse } from './dto/song-of-the-day-response.dto';

// The dashboard's mini CD player. Signed-in users only (the global AuthGuard).
// Songs are queued by the team in the Airtable Songs of the Day table.
@ApiTags('Song of the day')
@ApiBearerAuth()
@Controller('api/song-of-the-day')
export class SongOfTheDayController {
  constructor(private songs: SongOfTheDayService) {}

  @Get()
  @ApiOperation({
    summary: "Today's song, or the most recent one when today has none",
  })
  @ApiOkResponse({ type: SongOfTheDayResponse })
  async get(): Promise<SongOfTheDayResponse> {
    return this.songs.getSong();
  }
}
