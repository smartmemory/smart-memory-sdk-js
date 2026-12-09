// INGEST-BG-SDK-1, frozen note B8 (JS half): `memories.ingest` then `awaitReceipt` against a real service with the background
// save default and a running extract reader. Frozen notes: smart-memory-ops/units/INGEST-HOSTED-BACKGROUND-DEFAULT-1/real-use-notes.md.
// INGEST_BG_FILE names a JSON file the run's driver writes: {url, workspace, token} for a user on a local stack with throwaway
// stores (never a shared or production host). Without it the real-stack tests skip with a visible reason; the validation tests
// (no request is sent) always run.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { describe, it, expect, afterEach } from 'vitest';
import { SmartMemoryClient } from '../src/api/SmartMemoryClient.js';

const FILE = process.env.INGEST_BG_FILE;
const skipReason = 'INGEST-BG-SDK-1 real-stack tests skipped: INGEST_BG_FILE is not set (no local stack run)';
it.skipIf(Boolean(FILE))(skipReason, ({ skip }) => { console.warn(skipReason); skip(skipReason); });

const text = () => `We decided to keep invoices in Postgres and drop the Redis cache for them, because the cache served stale totals twice. Ref ${randomUUID().slice(0, 8)}.`;

describe('wait option is checked before a request', () => {
  const offline = new SmartMemoryClient({ apiBaseUrl: 'http://127.0.0.1:1', apiKey: 'x', storage: 'memory', fetchFn: () => { throw new Error('a request was sent'); } });

  it('refuses a wait that is not stored or extracted', async () => {
    await expect(offline.memories.create({ content: 'a note', wait: 'done' })).rejects.toThrow(TypeError);
    await expect(offline.memories.ingest('a note', { wait: 'done' })).rejects.toThrow(TypeError);
  });

  it("refuses wait: 'extracted' when analysis is off (G98)", async () => {
    await expect(offline.memories.create({ content: 'a note', usePipeline: false, wait: 'extracted' })).rejects.toThrow(/usePipeline/);
  });
});

describe.skipIf(!FILE)('background save and awaitReceipt (B8, JS SDK)', { timeout: 150000 }, () => {
  const fx = FILE ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  const client = FILE ? new SmartMemoryClient({ apiBaseUrl: fx.url, apiKey: fx.token, storage: 'memory' }) : null;
  const saved = [];
  if (client) client.setWorkspaceId(fx.workspace);
  afterEach(async () => {
    for (const id of saved.splice(0)) { try { await client.memories.delete(id); } catch { /* cleanup must not hide the test's own failure */ } }
  });

  it('ingest returns stored with a status_url, and awaitReceipt reaches extracted (no timeout, no 404)', async () => {
    const receipt = await client.memories.ingest(text());
    saved.push(receipt.item_id);
    expect(['stored', 'extracted']).toContain(receipt.processing_stage);
    expect(receipt.status_url).toMatch(/^\/memory\/status\//);
    const done = await client.memories.awaitReceipt(receipt, { timeoutMs: 120000 });
    expect(done.client_timed_out).toBeFalsy();
    expect(done.processing_stage).toBe('extracted');
    expect(done.terminal).toBe(true);
  });

  it('create without wait is stored at once, then awaitReceipt reaches extracted', async () => {
    const receipt = await client.memories.create({ content: text() });
    saved.push(receipt.item_id);
    expect(receipt.processing_stage).toBe('stored');
    expect(receipt.terminal).toBe(false);
    const done = await client.memories.awaitReceipt(receipt, { timeoutMs: 120000 });
    expect(done.client_timed_out).toBeFalsy();
    expect(done.processing_stage).toBe('extracted');
  });

  it("ingest with wait: 'extracted' holds until the reader is done", async () => {
    const receipt = await client.memories.ingest(text(), { wait: 'extracted' });
    saved.push(receipt.item_id);
    expect(receipt.processing_stage).toBe('extracted');
    expect(receipt.terminal).toBe(true);
    expect(await client.memories.awaitReceipt(receipt)).toBe(receipt); // a finished receipt needs no read
  });

  it("create with wait: 'extracted' holds until the reader is done", async () => {
    const receipt = await client.memories.create({ content: text(), wait: 'extracted' });
    saved.push(receipt.item_id);
    expect(receipt.processing_stage).toBe('extracted');
  });

  it('a status handle that is not the caller\'s own answers 404 and getStatus rejects it', async () => {
    await expect(client.memories.getStatus(`run_${randomUUID().replaceAll('-', '')}`)).rejects.toMatchObject({ status: 404 });
  });
});
