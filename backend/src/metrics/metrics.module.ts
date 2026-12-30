import { Module } from '@nestjs/common';
import { MetricsService } from './metrics.service';
import { AirtableModule } from '../airtable/airtable.module';
import { PrismaService } from '../prisma.service';

@Module({
  imports: [AirtableModule],
  providers: [MetricsService, PrismaService],
  exports: [MetricsService],
})
export class MetricsModule {}
