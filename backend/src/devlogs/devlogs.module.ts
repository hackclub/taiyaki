import { Module } from '@nestjs/common';
import { DevlogsService } from './devlogs.service';
import {
  DevlogsAuthController,
  DevlogsPublicController,
} from './devlogs.controller';
import { PrismaService } from '../prisma.service';

@Module({
  // Auth first so `/api/projects/auth/:projectId/devlogs` never matches the
  // public route with projectId="auth".
  controllers: [DevlogsAuthController, DevlogsPublicController],
  providers: [DevlogsService, PrismaService],
})
export class DevlogsModule {}
