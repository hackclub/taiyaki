import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { ShipGoalService } from './ship-goal.service';
import { ShipGoalResponse } from './dto/ship-goal-response.dto';

@Controller('api/ship-goal')
export class ShipGoalController {
  constructor(private shipGoalService: ShipGoalService) {}

  /** Community-wide progress toward the current ship goal (aggregate only, no per-user data). */
  @Get()
  @ApiOkResponse({ type: ShipGoalResponse })
  async getShipGoal(): Promise<ShipGoalResponse> {
    return this.shipGoalService.getShipGoal();
  }
}
