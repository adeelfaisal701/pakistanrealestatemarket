export interface ListingAiImage {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  buffer: Buffer;
}

export interface ListingAiSuggestions {
  title?: string;
  description?: string;
  tags: string[];
  observations: Array<{ field: string; value: string; confidence: 'high' | 'medium'; note: string }>;
  unknownFields: string[];
}

export interface ListingAiProvider {
  generate(facts: Record<string, unknown>, images: ListingAiImage[]): Promise<ListingAiSuggestions>;
}

/** Safe default: no external service, credentials, or paid request is used. */
export class DisabledListingAiProvider implements ListingAiProvider {
  async generate(): Promise<ListingAiSuggestions> {
    throw new Error('AI listing assistance is not configured.');
  }
}
