import { Module } from '@nestjs/common';
import { ShokuAdminController } from './shoku-admin.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [ShokuAdminController],
  providers: [PrismaService],
})
export class ShokuModule {}
