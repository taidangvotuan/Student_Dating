import { createServer } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { createDrain, startRecurringTask, handleTermination } from '../src/app/shutdown.js';
import { createRealtimeTestServer } from '../src/shared/realtime/realtime.server.js';

function gate() {
  let resolve!: () => void;
  const ready = new Promise<void>((done) => { resolve = done; });
  return { ready, resolve };
}

describe('application shutdown', () => {
  it('drains an active HTTP request and worker once on repeated signals before disconnecting the DB', async (t) => {
    const request = gate(), complete = gate(), worker = gate();
    const server = createServer(async (_req, res) => {
      request.resolve();
      await complete.ready;
      res.end('done');
    });
    const { io } = createRealtimeTestServer(server, async () => null);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const pending = fetch('http://127.0.0.1:' + address.port);
    await request.ready;
    const events: string[] = [];
    const drain = createDrain(
      [async () => { events.push('worker'); await worker.ready; }],
      async () => { await io.close(); events.push('http'); },
      async () => { events.push('notifications'); },
      async () => { events.push('db'); }
    );
    const unregister = handleTermination(drain);
    t.after(() => { unregister(); complete.resolve(); worker.resolve(); });
    process.emit('SIGTERM', 'SIGTERM');
    process.emit('SIGINT', 'SIGINT');
    const closed = once(server, 'close');
    complete.resolve();
    assert.equal(await (await pending).text(), 'done');
    await closed;
    await Promise.resolve();
    assert.deepEqual(events, ['worker', 'http']);
    worker.resolve();
    await drain();
    assert.deepEqual(events, ['worker', 'http', 'notifications', 'db']);
  });

  it('stops scheduling immediately, waits for the active tick and prevents overlap', async () => {
    const finish = gate();
    let count = 0;
    const stop = startRecurringTask(async () => { count++; await finish.ready; }, 5, assert.fail);
    await wait(20);
    let stopped = false;
    const done = stop().then(() => { stopped = true; });
    await wait(15);
    assert.equal(stopped, false);
    finish.resolve();
    await done;
    await wait(15);
    assert.equal(count, 1);
  });

  it('releases the database even if the realtime service fails to close', async () => {
    let closed = false;
    const drain = createDrain([], async () => { throw new Error('close failed'); },
      async () => {}, async () => { closed = true; });
    await assert.rejects(drain());
    assert.equal(closed, true);
  });
});
