// @vitest-environment node
import { createServer } from 'node:http';
import { once } from 'node:events';
import { afterEach, expect, it } from 'vitest';
import { AuthCore } from '../../../src/auth/AuthCore.js';
import { BaseAPI } from '../../../src/api/BaseAPI.js';
import { MemoryAPI } from '../../../src/api/MemoryAPI.js';
import { APIError } from '../../../src/errors/APIError.js';

// PERF-FIX-ASK-STREAM-1: `memories.askStream` over real HTTP against a local server that replays the frames
// `POST /memory/ask/stream` sends (`event: <kind>` plus one JSON `data:` line, a blank line between frames), cut into
// chunks at awkward places, a multi-byte character split across two chunks included.

const FACTS = { evidence: [{ item_id: 'n1', content: 'Team plan launches 2026‑09‑15' }], relations: [], decision: null, lanes_failed: [], answer_pending: true };
const DONE = { answer: 'It launches on 2026‑09‑15 [n1].', reasoning: '', evidence: FACTS.evidence, relations: [], decision: null, lanes_failed: [] };
const frame = (kind, data) => `event: ${kind}\ndata: ${JSON.stringify(data)}\n\n`;

let server;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = null;
});

async function serve(handler) {
  const requests = [];
  server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    requests.push({ url: req.url, accept: req.headers.accept, workspace: req.headers['x-workspace-id'], body: JSON.parse(body) });
    await handler(res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const auth = new AuthCore({ apiBaseUrl: `http://127.0.0.1:${server.address().port}`, apiKey: 'test_ask_stream_key' });
  auth.tokenManager.setWorkspaceId('test_ask_stream_ws');
  return { memories: new MemoryAPI(new BaseAPI(auth)), requests };
}

async function sendChunks(res, text) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const bytes = Buffer.from(text, 'utf8');
  for (let at = 0; at < bytes.length; at += 7) {
    res.write(bytes.subarray(at, at + 7));
    await new Promise((r) => setImmediate(r));
  }
  res.end();
}

async function collect(stream) {
  const out = [];
  for await (const item of stream) out.push(item);
  return out;
}

it('yields facts, the answer words and done, in order', async () => {
  const { memories, requests } = await serve((res) => sendChunks(res,
    frame('facts', FACTS) + frame('answer_delta', { text: 'It launches ' }) + frame('answer_delta', { text: 'on 2026‑09‑15 [n1].' }) + frame('done', DONE)));
  const events = await collect(memories.askStream('When does the Team plan launch?', { limit: 7 }));
  expect(events.map((e) => e.event)).toEqual(['facts', 'answer_delta', 'answer_delta', 'done']);
  expect(events[0].data).toEqual(FACTS);
  expect(events[1].data.text + events[2].data.text).toBe(DONE.answer);
  expect(events[3].data).toEqual(DONE);
  expect(requests).toEqual([{ url: '/memory/ask/stream', accept: 'text/event-stream', workspace: 'test_ask_stream_ws', body: { question: 'When does the Team plan launch?', limit: 7 } }]);
});

it('throws the JSON route error in place of done after an error event', async () => {
  const { memories } = await serve((res) => sendChunks(res,
    frame('facts', FACTS) + frame('error', { status: 502, body: { detail: 'Unable to answer with the configured LLM' } })));
  const seen = [];
  const error = await (async () => { for await (const e of memories.askStream('q')) seen.push(e.event); })().catch((e) => e);
  expect(seen).toEqual(['facts']);
  expect(error).toBeInstanceOf(APIError);
  expect(error.status).toBe(502);
  expect(error.message).toBe('Unable to answer with the configured LLM');
});

it('throws an APIError before any event when the route refuses the question', async () => {
  const { memories } = await serve((res) => {
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ detail: 'question must not be blank' }));
  });
  const error = await collect(memories.askStream('  ')).catch((e) => e);
  expect(error).toBeInstanceOf(APIError);
  expect(error.status).toBe(400);
});
