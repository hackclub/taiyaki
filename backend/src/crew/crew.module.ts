import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { BalanceModule } from '../balance/balance.module';
import { SlackModule } from '../slack/slack.module';
import { CrewController } from './crew.controller';
import { CrewAdminController } from './crew-admin.controller';
import { CrewService } from './crew.service';
import { CrewSlackService } from './crew-slack.service';
import { CrewCronService } from './crew-cron.service';

@Module({
  imports: [BalanceModule, SlackModule],
  controllers: [CrewController, CrewAdminController],
  providers: [CrewService, CrewSlackService, CrewCronService, PrismaService],
})
export class CrewModule {}
