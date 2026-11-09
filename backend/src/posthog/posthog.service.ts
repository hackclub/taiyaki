import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { PostHog } from 'posthog-node';

interface CapturePayload {
  distinctId: string;
  event: string;
  properties?: Record<string, unknown>;
}

@Injectable()
export class PosthogService implements OnModuleDestroy {
  private client: PostHog | null;
  private readonly logger = new Logger(PosthogService.name);

  constructor() {
    // Analytics are off unless POSTHOG_API_KEY is set. POSTHOG_API_HOST is
    // optional; without it posthog-node uses its own default host.
    const apiKey = process.env.POSTHOG_API_KEY;
    const apiHost = process.env.POSTHOG_API_HOST;
    this.client = apiKey
      ? new PostHog(apiKey, apiHost ? { host: apiHost } : {})
      : null;
    if (this.client) {
      this.logger.log(
        `PostHog client initialized${apiHost ? ` for ${apiHost}` : ''}`,
      );
    } else {
      this.logger.log('POSTHOG_API_KEY not set, analytics disabled');
    }
  }

  capture(payload: CapturePayload) {
    if (!this.client) {
      return;
    }

    this.client.capture({
      distinctId: payload.distinctId,
      event: payload.event,
      properties: payload.properties,
    });
    this.logger.debug(`PostHog capture ${payload.event}`);
  }

  async onModuleDestroy() {
    if (!this.client) {
      return;
    }

    await this.client.shutdown();
    this.logger.log('PostHog client shutdown');
  }
}
