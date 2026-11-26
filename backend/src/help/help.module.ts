import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SlackModule } from '../slack/slack.module';
import { HelpAdminController, HelpController } from './help.controller';
import { HelpService } from './help.service';
import { FaqCanvasSyncService } from './faq-canvas-sync.service';
import { FaqEditorsService } from './faq-editors.service';

@Module({
  imports: [SlackModule],
  controllers: [HelpAdminController, HelpController],
  providers: [
    HelpService,
    FaqCanvasSyncService,
    FaqEditorsService,
    PrismaService,
  ],
})
export class HelpModule {}
