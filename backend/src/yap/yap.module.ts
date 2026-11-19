import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { YapService } from './yap.service';

@Module({
  providers: [YapService, PrismaService],
  exports: [YapService],
})
export class YapModule {}
