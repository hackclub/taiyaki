import { Module } from '@nestjs/common';
import { SlackModule } from '../slack/slack.module';
import { PrismaService } from '../prisma.service';
import { JamController } from './jam.controller';
import { JamAdminController } from './jam-admin.controller';
import { JamService } from './jam.service';
import { JamAirtableService } from './jam-airtable.service';

/** Taiyaki's Jam to Japan: entries, gallery, voting, leaderboard. */
@Module({
  imports: [SlackModule],
  controllers: [JamController, JamAdminController],
  providers: [JamService, JamAirtableService, PrismaService],
})
export class JamModule {}
