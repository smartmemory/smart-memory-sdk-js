// ONTO-PACKS-INSTALL-1: `client.ontology.installPack` / `listInstalledPacks` request shape and refusal surface.
// Contract: smart-memory-docs/docs/features/ONTO-PACKS-INSTALL-1/install-contract.json
import { describe, it, expect } from 'vitest';
import { SmartMemoryClient } from '../src/api/SmartMemoryClient.js';

const PACK = { format: 'smartmemory-pack/1', pack_id: 'trial-logistics', pack_version: '1.0.0' };

function make(status, body) {
  const seen = [];
  const fetchFn = async (url, init) => {
    seen.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  const c = new SmartMemoryClient({ apiBaseUrl: 'http://packs.invalid', apiKey: 'k', storage: 'memory', fetchFn });
  c.setWorkspaceId('ws-acme');
  return { c, seen };
}

describe('ontology pack install (ONTO-PACKS-INSTALL-1)', () => {
  it('installPack sends the pack and dry_run only by default', async () => {
    const { c, seen } = make(200, { status: 'installed', pack_id: 'trial-logistics' });
    const out = await c.ontology.installPack(PACK);
    expect(out.status).toBe('installed');
    expect(seen[0].method).toBe('POST');
    expect(seen[0].url).toBe('http://packs.invalid/memory/ontology/packs/install');
    expect(seen[0].body).toEqual({ pack: PACK, dry_run: false });
    expect(seen[0].headers['X-Workspace-Id']).toBe('ws-acme');
  });

  it('installPack maps dryRun and the expected pair to the contract fields', async () => {
    const { c, seen } = make(200, { status: 'dry_run' });
    await c.ontology.installPack(PACK, { dryRun: true, expectedPackId: 'trial-logistics', expectedPackVersion: '1.0.0' });
    expect(seen[0].body).toEqual({
      pack: PACK, dry_run: true, expected_pack_id: 'trial-logistics', expected_pack_version: '1.0.0',
    });
  });

  it('installPack sends the packs beneath it and the previewed plan only when given (PACKS-BUILDS-ON-1)', async () => {
    const { c, seen } = make(200, { status: 'installed' });
    const work = { ...PACK, pack_id: 'work' };
    const plan = `sha256:${'a'.repeat(64)}`;
    await c.ontology.installPack(PACK, { bundle: [work], expectedPlan: plan });
    await c.ontology.installPack(PACK, { bundle: [] });
    expect(seen[0].body).toEqual({ pack: PACK, dry_run: false, bundle: [work], expected_plan: plan });
    expect(seen[1].body).toEqual({ pack: PACK, dry_run: false, bundle: [] });
  });

  it('a half pair is sent as given for the service to refuse', async () => {
    const { c, seen } = make(400, { detail: { code: 'partial_expected', reasons: ['give both or neither'] } });
    await expect(c.ontology.installPack(PACK, { expectedPackVersion: '1.0.0' })).rejects.toMatchObject({ status: 400 });
    expect(seen[0].body).toEqual({ pack: PACK, dry_run: false, expected_pack_version: '1.0.0' });
  });

  it.each([
    [403, 'not_admin'],
    [409, 'version_conflict'],
    [409, 'plan_changed'],
    [400, 'dependency_cycle'],
    [404, null],
  ])('a %i refusal rejects with that status', async (status, code) => {
    const body = code ? { detail: { code, reasons: ['r'] } } : { detail: 'Not Found' };
    const { c } = make(status, body);
    await expect(c.ontology.installPack(PACK)).rejects.toMatchObject({ status });
  });

  it('listInstalledPacks reads the current workspace list', async () => {
    const items = [{ pack_id: 'trial-logistics', pack_version: '1.0.0', fingerprint: 'sha256:abc',
      installed_by: 'u1', installed_at: '2026-12-15T00:00:00Z', kit: null }];
    const { c, seen } = make(200, { items });
    expect(await c.ontology.listInstalledPacks()).toEqual({ items });
    expect(seen[0].method).toBe('GET');
    expect(seen[0].url).toBe('http://packs.invalid/memory/ontology/packs');
  });
});
