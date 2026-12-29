import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import express from 'express';
import cors from 'cors';
import { resolveWebOrigins, permitsSocketOrigin } from '../src/shared/web-origin.js';
import { createRealtimeTestServer } from '../src/shared/realtime/realtime.server.js';

async function listen(server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return 'http://127.0.0.1:' + address.port;
}

describe('pilot browser origins', () => {
  it('rejects missing production configuration and malformed origins', () => {
    for (const value of ['', ' ', '*', 'null', 'javascript:alert(1)', 'https://me@site.test',
      'https://site.test/app', 'https://site.test?key=test', 'https://site.test#hash', 'https://*.site.test']) {
      assert.throws(() => resolveWebOrigins({ NODE_ENV: 'production', PILOT_WEB_ORIGIN: value }), /PILOT_WEB_ORIGIN/);
    }
  });

  it('keeps the default limited to local development', () => {
    const allowed = resolveWebOrigins({});
    assert.deepEqual(allowed, ['http://127.0.0.1:5173', 'http://localhost:5173']);
    assert.equal(permitsSocketOrigin(undefined, allowed), true);
    assert.equal(permitsSocketOrigin('http://localhost:5173', allowed), true);
    assert.equal(permitsSocketOrigin('https://example.org', allowed), false);
    assert.equal(permitsSocketOrigin('null', allowed), false);
  });

  it('returns a preflight grant only for the exact configured web origin', async (t) => {
    const app = express();
    const allowed = resolveWebOrigins({ PILOT_WEB_ORIGIN: ' https://web.test/ ' });
    app.use(cors({ origin: allowed }));
    const server = createServer(app);
    const url = await listen(server);
    t.after(() => server.close());
    for (const origin of ['https://web.test', 'https://web.test:8443', 'https://web.test.other', 'http://localhost:5173']) {
      const reply = await fetch(url, {
        method: 'OPTIONS', headers: { origin, 'Access-Control-Request-Method': 'POST' },
      });
      assert.equal(reply.headers.get('access-control-allow-origin'), origin === 'https://web.test' ? origin : null);
      assert.equal(permitsSocketOrigin(origin, allowed), origin === 'https://web.test');
    }
  });

  it('also refuses Socket.IO handshakes from an unlisted web page', async (t) => {
    const server = createServer();
    const { io } = createRealtimeTestServer(server, async () => null);
    const url = await listen(server);
    t.after(async () => { await io.close(); });
    const res = await fetch(url + '/socket.io/?EIO=4&transport=polling', {
      headers: { Origin: 'https://not-allowed.invalid' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });
});
