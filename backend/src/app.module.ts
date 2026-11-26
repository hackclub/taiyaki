import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserModule } from './user/user.module';
import { AuthModule } from './auth/auth.module';
import { ProjectsModule } from './projects/projects.module';
import { DevlogsModule } from './devlogs/devlogs.module';
import { ExploreModule } from './explore/explore.module';
import { AdminModule } from './admin/admin.module';
import { ReviewerModule } from './reviewer/reviewer.module';
import { HealthModule } from './health/health.module';
import { UploadsModule } from './uploads/uploads.module';
import { ShopModule } from './shop/shop.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { HelpModule } from './help/help.module';
import { CommunityEventsModule } from './community-events/community-events.module';
import { GiftCodesModule } from './gift-codes/gift-codes.module';
import { SlackModule } from './slack/slack.module';
import { SlackChannelsModule } from './slack-channels/slack-channels.module';
import { HuddlesModule } from './huddles/huddles.module';
import { HackatimeModule } from './hackatime/hackatime.module';
import { UtilsModule } from './utils/utils.module';
import { GitHubModule } from './github/github.module';
import { LapseModule } from './lapse/lapse.module';
import { ManifestModule } from './manifest/manifest.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { StreakModule } from './streaks/streak.module';
import { LoopsModule } from './loops/loops.module';
import { QuestionOfTheDayModule } from './question-of-the-day/question-of-the-day.module';
import { SongOfTheDayModule } from './song-of-the-day/song-of-the-day.module';
import { ShokuModule } from './shoku/shoku.module';
import { ShipGoalModule } from './ship-goal/ship-goal.module';
import { AuthGuard } from './auth/auth.guard';
import { AppThrottlerGuard } from './auth/app-throttler.guard';
import { PrismaService } from './prisma.service';

@Module({
  imports: [
    ConfigModule.forRoot(),
    ScheduleModule.forRoot(),
    // Per user when signed in, per client IP otherwise (see AppThrottlerGuard).
    // Sensitive routes set tighter limits with @Throttle.
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 600,
      },
    ]),
    UserModule,
    AuthModule,
    ProjectsModule,
    DevlogsModule,
    ExploreModule,
    AdminModule,
    ReviewerModule,
    HealthModule,
    UploadsModule,
    ShopModule,
    AnnouncementsModule,
    HelpModule,
    CommunityEventsModule,
    GiftCodesModule,
    SlackModule,
    SlackChannelsModule,
    HuddlesModule,
    HackatimeModule,
    UtilsModule,
    GitHubModule,
    LapseModule,
    ManifestModule,
    IntegrationsModule,
    StreakModule,
    LoopsModule,
    QuestionOfTheDayModule,
    SongOfTheDayModule,
    ShokuModule,
    ShipGoalModule,
  ],
  providers: [
    PrismaService,
    // Order matters: AuthGuard sets req.user, which the throttler keys on.
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AppThrottlerGuard,
    },
  ],
})
export class AppModule {}
