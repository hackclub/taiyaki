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
  private matching = false;

  constructor(private crew: CrewService) {}

  /** Find me a crew: match the queue every 15 minutes. */
  @Cron('*/15 * * * *')
  async match(): Promise<void> {
    if (this.matching) return;
    this.matching = true;
    try {
      const made = await this.crew.runMatching();
      if (made) this.logger.log(`Matched ${made} crew(s) from the queue`);
    } catch (err) {
      this.logger.error(`Crew matching failed: ${message(err)}`);
    } finally {
      this.matching = false;
    }
  }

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
