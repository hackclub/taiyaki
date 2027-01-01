import { Module } from '@nestjs/common';
import { ShokuAdminController } from './shoku-admin.controller';

@Module({
  controllers: [ShokuAdminController],
})
export class ShokuModule {}
