import { Module } from '@nestjs/common';
import { ShokuAdminController } from './shoku-admin.controller';
import { PrismaService } from '../prisma.service';
import { YapModule } from '../yap/yap.module';

@Module({
  imports: [YapModule],
  controllers: [ShokuAdminController],
  providers: [PrismaService],
})
export class ShokuModule {}
