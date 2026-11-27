import { Injectable } from '@nestjs/common';

export type ExpoPushResult = { status: 'ok'; id?: string } | { status: 'error'; details?: { error?: string } };

export class PushTransportError extends Error {
  constructor(readonly retryable: boolean) {
    super('Expo push request failed.');
  }
}

@Injectable()
export class ExpoPushTransport {
  private async call<T>(path: 'send' | 'getReceipts', body: object): Promise<T> {
    const accessToken = process.env.EXPO_PUSH_ACCESS_TOKEN?.trim();
    const response = await fetch(`https://exp.host/--/api/v2/push/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new PushTransportError(response.status === 429);
    const payload = await response.json() as { data?: T };
    if (!payload.data) throw new PushTransportError(false);
    return payload.data;
  }

  async send(body: object) {
    const result = await this.call<ExpoPushResult[]>('send', [body]);
    if (!Array.isArray(result) || !result[0]) throw new PushTransportError(false);
    return result[0];
  }

  async receipt(ticketId: string) {
    const results = await this.call<Record<string, ExpoPushResult>>('getReceipts', { ids: [ticketId] });
    return results[ticketId];
  }
}
