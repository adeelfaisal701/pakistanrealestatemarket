import { BadRequestException, Injectable, TooManyRequestsException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { Model, Types } from 'mongoose';
import sharp = require('sharp');
import { DisabledListingAiProvider, type ListingAiImage, type ListingAiProvider } from './listing-ai.provider';
import { ListingAiDraft, type ListingAiDraftDocument } from './schemas/listing-ai-draft.schema';

interface UploadedImage { mimetype: string; size: number; buffer: Buffer }
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class ListingAiService {
  private readonly provider: ListingAiProvider = new DisabledListingAiProvider();
  private readonly recentRequests = new Map<string, number[]>();

  constructor(@InjectModel(ListingAiDraft.name) private readonly drafts: Model<ListingAiDraftDocument>) {}

  async createDraft(agentId: string, rawFacts: string, files: UploadedImage[]) {
    this.enforceRateLimit(agentId);
    const facts = this.parseFacts(rawFacts);
    if (!files.length) throw new BadRequestException('Select at least one property photo for AI assistance.');
    if (files.length > 10) throw new BadRequestException('A listing can have no more than 10 images.');
    const images = await Promise.all(files.map((file) => this.validateImage(file)));
    const draft = await this.drafts.create({
      agentId: new Types.ObjectId(agentId), status: 'pending', facts,
      imageChecksums: files.map((file) => createHash('sha256').update(file.buffer).digest('hex')),
      expiresAt: new Date(Date.now() + DRAFT_TTL_MS),
    });
    try {
      const suggestions = await this.provider.generate(facts, images);
      draft.status = 'completed';
      draft.suggestions = suggestions;
      await draft.save();
      return { id: String(draft._id), status: draft.status, suggestions };
    } catch (error) {
      draft.status = 'provider_unavailable';
      draft.failureReason = error instanceof Error ? error.message.slice(0, 300) : 'AI assistance is unavailable.';
      await draft.save();
      return { id: String(draft._id), status: draft.status, suggestions: null };
    }
  }

  private parseFacts(raw: string): Record<string, unknown> {
    try {
      const facts: unknown = JSON.parse(raw);
      if (!facts || typeof facts !== 'object' || Array.isArray(facts)) throw new Error();
      return facts as Record<string, unknown>;
    } catch {
      throw new BadRequestException('Listing facts must be a valid object.');
    }
  }

  private async validateImage(file: UploadedImage): Promise<ListingAiImage> {
    if (!file?.buffer || file.size !== file.buffer.length || file.size < 1 || file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Each image must be 10 MB or smaller.');
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      throw new BadRequestException('Upload a JPEG, PNG, or WebP image.');
    }
    const metadata = await sharp(file.buffer, { failOn: 'error' }).metadata().catch(() => undefined);
    if (!metadata || `image/${metadata.format === 'jpeg' ? 'jpeg' : metadata.format}` !== file.mimetype) {
      throw new BadRequestException('The uploaded image is invalid or unsupported.');
    }
    // Re-encoding strips embedded metadata before an eventual provider receives it.
    const buffer = file.mimetype === 'image/jpeg' ? await sharp(file.buffer).rotate().jpeg({ quality: 90 }).toBuffer()
      : file.mimetype === 'image/png' ? await sharp(file.buffer).rotate().png().toBuffer()
        : await sharp(file.buffer).rotate().webp({ quality: 90 }).toBuffer();
    return { contentType: file.mimetype as ListingAiImage['contentType'], buffer };
  }

  private enforceRateLimit(agentId: string) {
    const now = Date.now(); const windowStart = now - 60 * 60 * 1000;
    const recent = (this.recentRequests.get(agentId) ?? []).filter((value) => value > windowStart);
    if (recent.length >= 10) throw new TooManyRequestsException('Try AI listing assistance again later.');
    recent.push(now); this.recentRequests.set(agentId, recent);
  }
}
