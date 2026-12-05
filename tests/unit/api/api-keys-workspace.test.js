import { describe, it, expect, vi } from 'vitest';
import { AuthAPI } from '../../../src/api/AuthAPI.js';

// SVC-API-KEY-WORKSPACE-1: createAPIKey can bind the key to a workspace; old calls send exactly what they sent before.
function mockBaseAPI() {
  return { get: vi.fn().mockResolvedValue([]), post: vi.fn().mockResolvedValue({}), delete: vi.fn() };
}

describe('AuthAPI.createAPIKey workspace binding', () => {
  it('sends workspace_id when workspaceId is given', async () => {
    const api = mockBaseAPI();
    await new AuthAPI(api).createAPIKey('Research ingest', ['read:memories'], 30, { workspaceId: 'ws_research' });
    expect(api.post).toHaveBeenCalledWith('/memory/api-keys', {
      name: 'Research ingest',
      scopes: ['read:memories'],
      expires_in_days: 30,
      workspace_id: 'ws_research'
    });
  });

  it('an old three-argument call sends no workspace_id', async () => {
    const api = mockBaseAPI();
    await new AuthAPI(api).createAPIKey('k', ['read:memories'], 7);
    expect(api.post).toHaveBeenCalledWith('/memory/api-keys', {
      name: 'k',
      scopes: ['read:memories'],
      expires_in_days: 7
    });
    expect(api.post.mock.calls[0][1]).not.toHaveProperty('workspace_id');
  });

  it('a two-argument call and empty options send no workspace_id', async () => {
    const api = mockBaseAPI();
    const auth = new AuthAPI(api);
    await auth.createAPIKey('k', ['read:memories']);
    await auth.createAPIKey('k', ['read:memories'], null, { workspaceId: null });
    await auth.createAPIKey('k', ['read:memories'], null, {});
    for (const call of api.post.mock.calls) {
      expect(call[1]).toEqual({ name: 'k', scopes: ['read:memories'], expires_in_days: null });
    }
  });

  it('listAPIKeys returns the rows as the server sent them, workspace_id included', async () => {
    const api = mockBaseAPI();
    api.get.mockResolvedValue([{ key_id: 'key_1', workspace_id: 'ws_research' }, { key_id: 'key_2', workspace_id: null }]);
    const rows = await new AuthAPI(api).listAPIKeys();
    expect(api.get).toHaveBeenCalledWith('/memory/api-keys');
    expect(rows.map((r) => r.workspace_id)).toEqual(['ws_research', null]);
  });
});
