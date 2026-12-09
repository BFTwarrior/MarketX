type Job = { start: () => void; signal?: AbortSignal; cancel: () => void };

/** Bound independent providers' HTTP work, including history and manual tests. */
export class CustomRequestPool {
  private active = 0;
  private readonly queue: Job[] = [];
  constructor(private readonly capacity = 4, private readonly maxPending = 80) {}

  run<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) { reject(new Error("数据请求已取消")); return; }
      if (this.queue.length >= this.maxPending) { reject(new Error("数据源请求过多，请稍后重试")); return; }
      const job: Job = {
        signal,
        cancel: () => {
          const index = this.queue.indexOf(job);
          if (index < 0) return;
          this.queue.splice(index, 1);
          signal?.removeEventListener("abort", job.cancel);
          reject(new Error("数据请求已取消"));
        },
        start: () => {
          signal?.removeEventListener("abort", job.cancel);
          this.active += 1;
          void Promise.resolve().then(work).then(resolve, reject).finally(() => {
            this.active -= 1;
            this.drain();
          });
        },
      };
      this.queue.push(job);
      signal?.addEventListener("abort", job.cancel, { once: true });
      this.drain();
    });
  }

  private drain() {
    while (this.active < this.capacity && this.queue.length) {
      const job = this.queue.shift()!;
      job.start();
    }
  }
}

export const customRequestPool = new CustomRequestPool();
