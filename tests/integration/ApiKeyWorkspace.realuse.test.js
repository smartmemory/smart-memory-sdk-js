// SVC-API-KEY-WORKSPACE-1, note K6 (JS half): one `createAPIKey` call makes a workspace-bound key and `listAPIKeys` reads the
// workspace back. Frozen notes: smart-memory-ops/units/SVC-API-KEY-WORKSPACE-1/real-use-notes.md.
// KEY_REALUSE_FILE names a JSON file the run's driver writes: {url, workspace, token} for a signed-in person on a local
// service with throwaway stores. Without it the suite skips with a visible reason.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { SmartMemoryClient } from '../../src/api/SmartMemoryClient.js';

const FILE = process.env.KEY_REALUSE_FILE;
const skipReason = 'API key workspace real-use note K6 skipped: KEY_REALUSE_FILE is not set (no local service run)';

it.skipIf(Boolean(FILE))(skipReason, ({ skip }) => { console.warn(skipReason); skip(skipReason); });

describe.skipIf(!FILE)('API key workspace binding (K6, JS SDK)', { timeout: 30000 }, () => {
  it('one call binds the key to the workspace and the list reads it back', async () => {
    const fx = JSON.parse(readFileSync(FILE, 'utf8'));
    const client = new SmartMemoryClient({ apiBaseUrl: fx.url, apiKey: fx.token, storage: 'memory' });
    client.setWorkspaceId(fx.workspace);
    const name = `Research ingest ${randomUUID().slice(0, 8)}`;
    const made = await client.authAPI.createAPIKey(name, ['read:memories'], null, { workspaceId: fx.workspace });
    expect(made.key).toMatch(/^sm_/);
    try {
      const rows = await client.authAPI.listAPIKeys();
      const row = rows.find((r) => r.key_id === made.key_id);
      expect(row.workspace_id).toBe(fx.workspace);
      expect(row).not.toHaveProperty('key');
      const plain = await client.authAPI.createAPIKey(`${name} unbound`, ['read:memories']);
      const plainRow = (await client.authAPI.listAPIKeys()).find((r) => r.key_id === plain.key_id);
      expect(plainRow.workspace_id).toBeNull();
      await client.authAPI.revokeAPIKey(plain.key_id);
    } finally {
      await client.authAPI.revokeAPIKey(made.key_id);
    }
  });
});
