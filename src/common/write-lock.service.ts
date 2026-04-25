import { Injectable } from '@nestjs/common';

@Injectable()
export class WriteLockService {
  private queue: Promise<void> = Promise.resolve();

  async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });

    const prev = this.queue;
    this.queue = prev.then(() => next);

    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

