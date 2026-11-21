import { Module } from '@nestjs/common';
import { DevlogsService } from './devlogs.service';
import {
  DevlogsAuthController,
  DevlogsPublicController,
} from './devlogs.controller';
import { DevlogsAdminController } from './devlogs-admin.controller';
import { DevlogsAdminService } from './devlogs-admin.service';
import { PrismaService } from '../prisma.service';

@Module({
  // Auth first so `/api/projects/auth/:projectId/devlogs` never matches the
  // public route with projectId="auth".
  controllers: [
    DevlogsAuthController,
    DevlogsPublicController,
    DevlogsAdminController,
  ],
  providers: [DevlogsService, DevlogsAdminService, PrismaService],
})
export class DevlogsModule {}
