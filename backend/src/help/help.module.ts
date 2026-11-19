import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { HelpAdminController, HelpController } from './help.controller';
import { HelpService } from './help.service';

@Module({
  controllers: [HelpAdminController, HelpController],
  providers: [HelpService, PrismaService],
})
export class HelpModule {}
