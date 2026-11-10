import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  UploadsService,
  UploadableFile,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_BYTES,
} from './uploads.service';

@Controller('api/uploads')
export class UploadsController {
  constructor(private uploadsService: UploadsService) {}

  @Post()
  // ttl is in milliseconds in @nestjs/throttler v6.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_UPLOAD_BYTES,
        files: 1,
      },
    }),
  )
  async upload(@UploadedFile() file: UploadableFile) {
    return this.uploadsService.uploadImage(file);
  }

  // Separate route so the screenshot fields that use POST /api/uploads stay
  // image-only. Used by devlog clips.
  @Post('video')
  // Clips are bigger, so fewer per minute than images.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_VIDEO_BYTES,
        files: 1,
      },
    }),
  )
  async uploadVideo(@UploadedFile() file: UploadableFile) {
    return this.uploadsService.uploadVideo(file);
  }
}
