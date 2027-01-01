import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { YapService } from './yap.service';
import { FishService } from './fish.service';
import { SlackModule } from '../slack/slack.module';

@Module({
  imports: [SlackModule],
  providers: [YapService, FishService, PrismaService],
  exports: [YapService, FishService],
})
export class YapModule {}
