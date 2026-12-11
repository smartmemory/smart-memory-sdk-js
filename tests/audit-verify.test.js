// PLAT-AUDIT-VERIFY-MCP-1: `client.audit.verify` request shape and refusals, no service needed.
import { describe, it, expect } from 'vitest';
import { SmartMemoryClient } from '../src/api/SmartMemoryClient.js';
import { APIError } from '../src/errors/APIError.js';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function make(reply) {
  const seen = [];
  const fetchFn = async (url, init) => { seen.push({ url, headers: init.headers }); return reply(); };
  const c = new SmartMemoryClient({ apiBaseUrl: 'http://audit.invalid', apiKey: 'k', storage: 'memory', fetchFn });
  c.setWorkspaceId('ws-own');
  return { c, seen };
}

describe('audit.verify', () => {
  it('item mode sends item_id with the client workspace and returns the body verbatim', async () => {
    const body = { mode: 'item', item_id: 'n1', chain_verified: null, chain_state: 'legacy' };
    const { c, seen } = make(() => json(200, body));
    expect(await c.audit.verify({ itemId: 'n1' })).toEqual(body);
    expect(seen[0].url).toContain('/memory/audit/verify?item_id=n1&item_limit=100&item_offset=0');
    expect(seen[0].headers['X-Workspace-Id']).toBe('ws-own');
  });

  it('workspace mode pages, names its workspace on that call only, and never recomputes the state', async () => {
    const body = { mode: 'workspace', state: 'stale', items_checked: 5, items_total: 9 };
    const { c, seen } = make(() => json(200, body));
    expect(await c.audit.verify({ itemLimit: 5, itemOffset: 5, workspaceId: 'ws-named' })).toEqual(body);
    expect(seen[0].url).not.toContain('item_id');
    expect(seen[0].url).toContain('item_offset=5');
    expect(seen[0].headers['X-Workspace-Id']).toBe('ws-named');
    expect(c.getWorkspaceId()).toBe('ws-own');
  });

  it.each([[''], ['   '], [null]])('an explicit blank workspace %j is refused before any request', async (blank) => {
    const { c, seen } = make(() => json(200, {}));
    if (blank === null) { await c.audit.verify({ workspaceId: blank }); expect(seen[0].headers['X-Workspace-Id']).toBe('ws-own'); return; }
    await expect(c.audit.verify({ workspaceId: blank })).rejects.toThrow(TypeError);
    expect(seen).toEqual([]);
  });

  it.each([[402, 'enterprise_required'], [503, 'chain_verification_unavailable']])(
    'a %i is thrown with its code, never returned as a result', async (status, code) => {
      const { c } = make(() => json(status, { detail: { error: code, upgrade_url: 'https://x.invalid/up' } }));
      let err;
      try { await c.audit.verify(); } catch (e) { err = e; }
      expect(err).toBeInstanceOf(APIError);
      expect([err.status, c.audit.errorCode(err)]).toEqual([status, code]);
    });
});
