import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiProperty } from '@nestjs/swagger';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { QuestionOfTheDayService } from './question-of-the-day.service';

export class DailyPostPreviewResponse {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "shoku!'s daily post as Slack mrkdwn, built from live data right now; null when there'd be nothing to post",
  })
  text: string | null;
}

/** Admin-only preview of shoku!'s daily 11:00 ET post. Posts nothing. */
@Controller('api/admin/daily-post')
@UseGuards(RolesGuard)
@Roles(Role.Admin)
export class DailyPostAdminController {
  constructor(private qotd: QuestionOfTheDayService) {}

  @Get('preview')
  @ApiOkResponse({ type: DailyPostPreviewResponse })
  async preview(): Promise<DailyPostPreviewResponse> {
    return { text: await this.qotd.preview() };
  }
}
