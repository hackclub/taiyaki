import { ApiProperty } from '@nestjs/swagger';

export class SongOfTheDay {
  @ApiProperty()
  title: string;

  @ApiProperty({ type: String, nullable: true })
  artist: string | null;

  @ApiProperty({
    description: 'The day it is the song for, YYYY-MM-DD (New York)',
  })
  date: string;

  @ApiProperty({ enum: ['youtube', 'spotify'] })
  provider: 'youtube' | 'spotify';

  @ApiProperty({ description: 'YouTube video id or Spotify track id' })
  embedId: string;

  @ApiProperty({ description: 'The link as entered in Airtable' })
  link: string;

  @ApiProperty({ type: String, nullable: true, description: 'Art for the CD' })
  coverUrl: string | null;
}

export class SongOfTheDayResponse {
  @ApiProperty({
    type: SongOfTheDay,
    nullable: true,
    description:
      "Today's song, or the most recent one. Null when there are none.",
  })
  song: SongOfTheDay | null;
}
