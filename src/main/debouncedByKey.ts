export class DebouncedByKey {
  private timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly delayMs: number,
    private readonly callback: (key: string) => void
  ) {}

  schedule(key: string) {
    const existing = this.timers.get(key);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.timers.delete(key);
      this.callback(key);
    }, this.delayMs);
    this.timers.set(key, timer);
  }

  cancel(key: string) {
    const existing = this.timers.get(key);
    if (!existing) return;
    clearTimeout(existing);
    this.timers.delete(key);
  }
}

