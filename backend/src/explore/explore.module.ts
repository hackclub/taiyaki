import { Module } from '@nestjs/common';
import { ExploreController } from './explore.controller';
import { ExploreService } from './explore.service';
import { SlackModule } from '../slack/slack.module';
import { PrismaService } from '../prisma.service';

@Module({
  imports: [SlackModule],
  controllers: [ExploreController],
  providers: [ExploreService, PrismaService],
})
export class ExploreModule {}
