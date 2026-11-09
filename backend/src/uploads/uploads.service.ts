import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type UploadableFile = {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
};

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/**
 * Detect the image type from the file's magic bytes. The multipart mimetype
 * is whatever the client claims, so it can't be trusted to keep non-images
 * off the CDN.
 */
export function sniffImageType(buf: Buffer): string | null {
  if (!buf || buf.length < 12) return null;
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.subarray(0, 8).equals(PNG)) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  const head = buf.subarray(0, 6).toString('ascii');
  if (head === 'GIF87a' || head === 'GIF89a') return 'image/gif';
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
  }
  return null;
}

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);
  private readonly apiKey: string | null;
  private readonly baseUrl = 'https://cdn.hackclub.com/api/v4';

  constructor(private configService: ConfigService) {
    this.apiKey = this.configService.get<string>('HC_CDN_API_KEY') ?? null;
    if (!this.apiKey) {
      this.logger.warn(
        'HC_CDN_API_KEY is not set – file uploads will be disabled',
      );
    }
  }

  async uploadImage(file: UploadableFile) {
    if (!this.apiKey) {
      throw new BadRequestException('File uploads are not configured');
    }
    if (!file) {
      throw new BadRequestException('File is required');
    }
    const type = sniffImageType(file.buffer);
    if (!type) {
      throw new BadRequestException(
        'Only PNG, JPEG, GIF, WebP or AVIF images are allowed',
      );
    }

    const blob = new Blob([new Uint8Array(file.buffer)], { type });
    const formData = new FormData();
    formData.append('file', blob, file.originalname);

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}` },
        body: formData,
      });
    } catch {
      throw new InternalServerErrorException('Failed to upload image');
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      this.logger.error(`CDN upload failed (${response.status}): ${body}`);
      if (response.status === 401) {
        throw new InternalServerErrorException('CDN authentication failed');
      }
      if (response.status === 402) {
        throw new BadRequestException('CDN storage quota exceeded');
      }
      throw new InternalServerErrorException('Failed to upload image');
    }

    const data = await response.json();
    return { url: data.url };
  }
}
