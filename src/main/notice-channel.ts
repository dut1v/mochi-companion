import type { Notice } from '../shared/types';

const MAX_QUEUED = 3;

export function createNoticeChannel(send: (n: Notice) => void): { post(n: Notice): void; setReady(ready: boolean): void } {
  let ready = false;
  let queue: Notice[] = [];
  return {
    post(n) {
      if (ready) send(n);
      else queue = [...queue, n].slice(-MAX_QUEUED);
    },
    setReady(r) {
      ready = r;
      if (!r) return;
      const pending = queue;
      queue = [];
      pending.forEach(send);
    }
  };
}
