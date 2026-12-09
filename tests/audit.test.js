// AUDIT-LOG-SDK-1: `client.audit` against a running service on throwaway stores (the audit log's loops running).
// AUDIT_REALUSE_FILE names a JSON file the run's driver writes: {url, workspace, tier, tokens: {admin, member},
// ids: [item ids the admin saved]} for made-up people (Nora admin, Ben member) in one workspace whose tenant is on
// `tier` (free, team or enterprise). The driver runs this file once per tier. Without it the suite skips, visibly.
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import { SmartMemoryClient } from '../src/api/SmartMemoryClient.js';
import { APIError } from '../src/errors/APIError.js';

const FILE = process.env.AUDIT_REALUSE_FILE;
const skipReason = 'audit log client notes skipped: AUDIT_REALUSE_FILE is not set (no local service run)';

it.skipIf(Boolean(FILE))(skipReason, ({ skip }) => { console.warn(skipReason); skip(skipReason); });

// The request shape alone, no service: what the SDK sends is what the caller named, and nothing else.
describe('audit request shape', () => {
  const seen = [];
  const fetchFn = async (url, init) => {
    seen.push({ url, headers: init.headers });
    return new Response(JSON.stringify({ events: [], next_cursor: null }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  const make = () => {
    const c = new SmartMemoryClient({ apiBaseUrl: 'http://audit.invalid', apiKey: 'k', storage: 'memory', fetchFn });
    c.setWorkspaceId('ws-own');
    return c;
  };

  it('sends the named workspace on that call only and the filters as given', async () => {
    const c = make();
    await c.audit.listEvents('ws-named', { kinds: ['memory.create', 'decision.'], result: 'ok', limit: 5,
      since: new Date('2026-12-01T00:00:00Z') });
    const { url, headers } = seen.at(-1);
    expect(url).toContain('/memory/audit/events?');
    expect(url).toContain('kind=memory.create&kind=decision.');
    expect(url).toContain('since=2026-12-01T00%3A00%3A00.000Z');
    expect(headers['X-Workspace-Id']).toBe('ws-named');
    await c.audit.listEvents('ws-named');
    expect(seen.at(-1).url.endsWith('/memory/audit/events')).toBe(true);
  });

  it('refuses a call that names no workspace, and a bad export format, before any request', async () => {
    const c = make();
    const before = seen.length;
    await expect(c.audit.listEvents()).rejects.toThrow(TypeError);
    await expect(c.audit.exportEvents('ws', { since: 'a', until: 'b', format: 'xml' })).rejects.toThrow(TypeError);
    expect(seen.length).toBe(before);
  });
});

describe.skipIf(!FILE)('audit log client against the service', { timeout: 30000 }, () => {
  let fx;
  let nora;
  let ben;
  const window = () => ({ since: new Date(Date.now() - 86400000), until: new Date(Date.now() + 60000) });
  const codeOf = async (promise) => {
    try { await promise; } catch (e) { return e; }
    throw new Error('expected the call to throw');
  };
  const client = (token) => {
    const c = new SmartMemoryClient({ apiBaseUrl: fx.url, apiKey: token, storage: 'memory' });
    c.setWorkspaceId(fx.workspace);
    return c;
  };

  beforeAll(() => {
    fx = JSON.parse(readFileSync(FILE, 'utf8'));
    nora = client(fx.tokens.admin);
    ben = client(fx.tokens.member);
  });

  describe.skipIf(!['team', 'enterprise'].includes(process.env.AUDIT_TIER))('team and enterprise', () => {
    it('lists the recorded creates newest first, with filters and a cursor', async () => {
      const page = await nora.audit.listEvents(fx.workspace);
      expect(page.workspace_id).toBe(fx.workspace);
      const creates = page.events.filter((e) => e.kind === 'memory.create');
      const targets = new Set(creates.flatMap((e) => e.target_ids));
      expect(fx.ids.every((id) => targets.has(id))).toBe(true);
      const stamps = page.events.map((e) => e.occurred_at);
      expect(stamps).toEqual([...stamps].sort().reverse());
      const first = await nora.audit.listEvents(fx.workspace, { kinds: ['memory.create'], limit: 1 });
      expect(first.events).toHaveLength(1);
      expect(first.next_cursor).toBeTruthy();
      const second = await nora.audit.listEvents(fx.workspace, { kinds: ['memory.create'], limit: 1,
        cursor: first.next_cursor });
      expect(second.events[0].event_id).not.toBe(first.events[0].event_id);
      expect((await nora.audit.listEvents(fx.workspace, { kinds: ['decision.'] })).events).toEqual([]);
    });

    it('a bad limit is the documented 422, not an empty list', async () => {
      const err = await codeOf(nora.audit.listEvents(fx.workspace, { limit: 5000 }));
      expect(err).toBeInstanceOf(APIError);
      expect([err.status, nora.audit.errorCode(err)]).toEqual([422, 'audit_query_invalid']);
    });

    it('a workspace the caller is not in is a 404, and the client keeps its own workspace', async () => {
      const err = await codeOf(nora.audit.listEvents('ws-not-mine'));
      expect([err.status, nora.audit.errorCode(err)]).toEqual([404, 'workspace_not_found']);
      expect(nora.getWorkspaceId()).toBe(fx.workspace);
    });

    it('a member who is not an admin is a 403', async () => {
      const err = await codeOf(ben.audit.listEvents(fx.workspace));
      expect([err.status, ben.audit.errorCode(err)]).toEqual([403, 'audit_log_admin_only']);
    });
  });

  describe.skipIf(process.env.AUDIT_TIER !== 'team')('team export', () => {
    it('is a 402 with an upgrade link and no lines', async () => {
      const err = await codeOf(nora.audit.exportEvents(fx.workspace, window()));
      expect([err.status, nora.audit.errorCode(err)]).toEqual([402, 'audit_export_enterprise_only']);
      expect(JSON.stringify(err.detail)).toContain('upgrade_url');
    });
  });

  describe.skipIf(process.env.AUDIT_TIER !== 'enterprise')('enterprise export', () => {
    it('equals the list, oldest first, as jsonl and as csv', async () => {
      const listed = (await nora.audit.listEvents(fx.workspace, { ...window(), limit: 200 })).events;
      const out = await nora.audit.exportEvents(fx.workspace, window());
      expect(out.filename).toMatch(/\.jsonl$/);
      const rows = [];
      for await (const line of out.lines) if (line) rows.push(JSON.parse(line));
      expect(rows.map((r) => r.event_id)).toEqual(listed.map((e) => e.event_id).reverse());
      const csv = await nora.audit.exportEvents(fx.workspace, { ...window(), format: 'csv' });
      const lines = [];
      for await (const line of csv.lines) if (line) lines.push(line);
      expect(lines[0]).toContain('event_id');
      expect(lines).toHaveLength(listed.length + 1);
    });

    it('a window over a year is a 422', async () => {
      const err = await codeOf(nora.audit.exportEvents(fx.workspace, { since: '2024-01-01T00:00:00Z',
        until: '2026-01-01T00:00:00Z' }));
      expect([err.status, nora.audit.errorCode(err)]).toEqual([422, 'audit_query_invalid']);
    });
  });

  describe.skipIf(process.env.AUDIT_TIER !== 'free')('free plan', () => {
    it('list is a 402 plan-required', async () => {
      const err = await codeOf(nora.audit.listEvents(fx.workspace));
      expect([err.status, nora.audit.errorCode(err)]).toEqual([402, 'audit_log_plan_required']);
    });
  });
});
