import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ShipGoalController } from './ship-goal.controller';
import { ShipGoalService } from './ship-goal.service';

@Module({
  controllers: [ShipGoalController],
  providers: [ShipGoalService, PrismaService],
})
export class ShipGoalModule {}
