export const IMPRESSION_WINDOW_MS = 30 * 60 * 1000;
export const MINIMUM_VISIBLE_RATIO = 0.5;

export type ImpressionResult = 'offscreen' | 'sent' | 'failed' | 'deduplicated';

export function visibleRatio(top: number, height: number, viewportHeight: number): number {
  if (!Number.isFinite(top) || !Number.isFinite(height) || !Number.isFinite(viewportHeight) || height <= 0 || viewportHeight <= 0) return 0;
  const visibleTop = Math.max(top, 0);
  const visibleBottom = Math.min(top + height, viewportHeight);
  return Math.max(0, visibleBottom - visibleTop) / height;
}

export function isSufficientlyVisible(top: number, height: number, viewportHeight: number): boolean {
  return visibleRatio(top, height, viewportHeight) >= MINIMUM_VISIBLE_RATIO;
}

export function isWithinViewportDistance(
  top: number,
  height: number,
  viewportHeight: number,
  distance: number,
): boolean {
  if (
    !Number.isFinite(top) ||
    !Number.isFinite(height) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(distance) ||
    height < 0 ||
    viewportHeight <= 0 ||
    distance < 0
  ) {
    return false;
  }
  return top + height >= -distance && top <= viewportHeight + distance;
}

type DwellTimer = ReturnType<typeof setTimeout>;

/** Requires one uninterrupted eligible period before invoking the callback. */
export class ImpressionDwellTracker {
  private timer: DwellTimer | undefined;
  private eligible = false;
  private firedForCurrentPeriod = false;

  constructor(
    private readonly dwellMs: number,
    private readonly onReady: () => void,
    private readonly schedule: (callback: () => void, delay: number) => DwellTimer = setTimeout,
    private readonly cancel: (timer: DwellTimer) => void = clearTimeout,
  ) {}

  update(sufficientlyVisible: boolean, appActive = true): void {
    const eligible = sufficientlyVisible && appActive;
    if (!eligible) {
      this.reset();
      return;
    }
    this.eligible = true;
    if (this.firedForCurrentPeriod || this.timer) return;
    this.timer = this.schedule(() => {
      this.timer = undefined;
      if (!this.eligible) return;
      this.firedForCurrentPeriod = true;
      this.onReady();
    }, this.dwellMs);
  }

  /** A failed request may try again after a later visibility notification. */
  allowRetry(): void {
    this.firedForCurrentPeriod = false;
  }

  reset(): void {
    this.eligible = false;
    this.firedForCurrentPeriod = false;
    if (!this.timer) return;
    this.cancel(this.timer);
    this.timer = undefined;
  }

  dispose(): void {
    this.reset();
  }
}

export class ImpressionDeduplicator {
  private readonly successfulAt = new Map<string, number>();
  private readonly inFlight = new Map<string, Promise<ImpressionResult>>();

  record(key: string, send: () => Promise<boolean>, now = Date.now()): Promise<ImpressionResult> {
    const lastSuccess = this.successfulAt.get(key);
    if (lastSuccess !== undefined && now - lastSuccess < IMPRESSION_WINDOW_MS) {
      return Promise.resolve('deduplicated');
    }
    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const request = send()
      .then((succeeded): ImpressionResult => {
        if (!succeeded) return 'failed';
        this.successfulAt.set(key, now);
        return 'sent';
      })
      .catch((): ImpressionResult => 'failed')
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, request);
    return request;
  }
}

export function recordVisibleImpression({
  top,
  height,
  viewportHeight,
  key,
  send,
  deduplicator,
  now,
}: {
  top: number;
  height: number;
  viewportHeight: number;
  key: string;
  send: () => Promise<boolean>;
  deduplicator: ImpressionDeduplicator;
  now?: number;
}): Promise<ImpressionResult> {
  if (!isSufficientlyVisible(top, height, viewportHeight)) return Promise.resolve('offscreen');
  return deduplicator.record(key, send, now);
}
