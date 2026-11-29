import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ListingAiController } from './listing-ai.controller';
import { ListingAiService } from './listing-ai.service';
import { ListingAiDraft, ListingAiDraftSchema } from './schemas/listing-ai-draft.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: ListingAiDraft.name, schema: ListingAiDraftSchema }])],
  controllers: [ListingAiController], providers: [ListingAiService],
})
export class ListingAiModule {}
