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
// Devlog clips get more room than images.
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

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

// MP4 brands written by phones, screen recorders, OBS and ffmpeg. Image and
// audio brands that share the container (avif, heic, M4A) are left out.
const MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'dash',
  'M4V ',
  'MSNV',
  'mmp4',
  '3gp4',
  '3gp5',
  '3g2a',
]);

/** Same idea as sniffImageType, for devlog clips: MP4, MOV or WebM. */
export function sniffVideoType(buf: Buffer): string | null {
  if (!buf || buf.length < 12) return null;
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'qt  ') return 'video/quicktime';
    return MP4_BRANDS.has(brand) ? 'video/mp4' : null;
  }
  // EBML header. Matroska shares it with WebM; the DocType says which.
  if (
    buf[0] === 0x1a &&
    buf[1] === 0x45 &&
    buf[2] === 0xdf &&
    buf[3] === 0xa3
  ) {
    return buf.subarray(0, 64).includes('webm') ? 'video/webm' : null;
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
    this.checkReady(file);
    const type = sniffImageType(file.buffer);
    if (!type) {
      throw new BadRequestException(
        'Only PNG, JPEG, GIF, WebP or AVIF images are allowed',
      );
    }
    return this.sendToCdn(file, type);
  }

  async uploadVideo(file: UploadableFile) {
    this.checkReady(file);
    const type = sniffVideoType(file.buffer);
    if (!type) {
      throw new BadRequestException('Videos must be MP4, WebM or MOV');
    }
    return this.sendToCdn(file, type);
  }

  private checkReady(file: UploadableFile) {
    if (!this.apiKey) {
      throw new BadRequestException('File uploads are not configured');
    }
    if (!file) {
      throw new BadRequestException('File is required');
    }
  }

  /** `type` comes from sniffing the bytes, never from the client. */
  private async sendToCdn(file: UploadableFile, type: string) {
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
      throw new InternalServerErrorException('Failed to upload file');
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
      throw new InternalServerErrorException('Failed to upload file');
    }

    const data = (await response.json()) as { url: string };
    return { url: data.url };
  }
}
