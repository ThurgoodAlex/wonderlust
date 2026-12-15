import type { SolverCall, SolverReply, WorkerRequest, WorkerResponse } from './protocol';

export class SolverError extends Error {
  override name = 'SolverError';
  constructor(
    message: string,
    /** The pack file doesn't exist yet. */
    readonly missing: boolean,
  ) {
    super(message);
  }
}

/** Promise wrapper around the solver Web Worker. Calls are answered in order. */
export class SolverClient {
  private readonly worker = new Worker(new URL('./solver.worker.ts', import.meta.url), {
    type: 'module',
  });
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (value: never) => void; reject: (error: Error) => void }
  >();

  constructor() {
    this.worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const reply = event.data;
      const waiting = this.pending.get(reply.id);
      if (!waiting) return;
      this.pending.delete(reply.id);
      if (reply.ok) waiting.resolve(reply.value as never);
      else waiting.reject(new SolverError(reply.error, reply.missing));
    });
  }

  call<T extends SolverCall>(call: T): Promise<SolverReply<T>> {
    const id = this.nextId++;
    return new Promise<SolverReply<T>>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: never) => void, reject });
      this.worker.postMessage({ ...call, id } satisfies WorkerRequest);
    });
  }

  terminate(): void {
    this.worker.terminate();
  }
}
