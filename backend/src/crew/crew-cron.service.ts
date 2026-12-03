import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CrewService } from './crew.service';

/**
 * Crew's schedule. Each post is claimed with a timestamp on the row before
 * it goes out (CrewService), so a second run or replica can't double-post.
 */
@Injectable()
export class CrewCronService {
  private readonly logger = new Logger(CrewCronService.name);

  constructor(private crew: CrewService) {}

  /** The Monday check-in, 10:00 New York time. */
  @Cron('0 10 * * 1', { timeZone: 'America/New_York' })
  async checkins(): Promise<void> {
    try {
      const posted = await this.crew.postCheckins();
      this.logger.log(`Posted ${posted} crew check-in(s)`);
    } catch (err) {
      this.logger.error(`Crew check-ins failed: ${message(err)}`);
    }
  }

  /** Private nudges for anyone quiet for 3 days, 14:00 New York time. */
  @Cron('0 14 * * *', { timeZone: 'America/New_York' })
  async nudges(): Promise<void> {
    try {
      const sent = await this.crew.sendNudges();
      if (sent) this.logger.log(`Sent ${sent} crew nudge(s)`);
    } catch (err) {
      this.logger.error(`Crew nudges failed: ${message(err)}`);
    }
  }

  /** Results after each tier's date, and "made it" once hours are approved. */
  @Cron('5 * * * *')
  async results(): Promise<void> {
    try {
      await this.crew.postResults();
    } catch (err) {
      this.logger.error(`Crew results failed: ${message(err)}`);
    }
  }
}

function message(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === 'string' ? err : 'unknown error';
}
