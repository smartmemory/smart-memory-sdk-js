import { describe, it, expect, vi } from 'vitest';
import { ApprovalRulesAPI } from '../../../src/api/ApprovalRulesAPI.js';
import { SmartMemoryClient } from '../../../src/api/SmartMemoryClient.js';

function mockBaseAPI() {
  return { get: vi.fn().mockResolvedValue({}), post: vi.fn().mockResolvedValue({}) };
}

describe('ApprovalRulesAPI (DECISION-APPROVAL-RULES-1)', () => {
  it('reads the rules', async () => {
    const api = mockBaseAPI();
    await new ApprovalRulesAPI(api).get();
    expect(api.get).toHaveBeenCalledWith('/memory/approval-rules', {});
  });

  it('reads another workspace for one call (fix r2 M2)', async () => {
    const api = mockBaseAPI();
    await new ApprovalRulesAPI(api).get({ workspaceId: 'ws_b' });
    expect(api.get).toHaveBeenCalledWith('/memory/approval-rules', { __workspaceId: 'ws_b' });
  });

  it('sends the named workspace on the wire and leaves the current one unchanged (fix r2 M2)', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ can_change: false }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
    const client = new SmartMemoryClient({ apiKey: 'test-key', apiBaseUrl: 'http://localhost:1', storage: 'memory', fetchFn });
    client.setWorkspaceId('ws_a');
    await client.approvalRules.get({ workspaceId: 'ws_b' });
    await client.approvalRules.get();
    const sent = fetchFn.mock.calls.map(([, init]) => new Headers(init.headers).get('X-Workspace-Id'));
    expect(sent).toEqual(['ws_b', 'ws_a']);
    expect(client.getWorkspaceId()).toBe('ws_a');
  });

  it('lists waiting changes with paging', async () => {
    const api = mockBaseAPI();
    await new ApprovalRulesAPI(api).listWaiting({ limit: 10, offset: 20 });
    expect(api.get).toHaveBeenCalledWith('/memory/approval-rules/pending?limit=10&offset=20');
  });

  it('approves and rejects with the reason, quoting the id', async () => {
    const api = mockBaseAPI();
    const rules = new ApprovalRulesAPI(api);
    await rules.approve('r/1', { reason: 'checked' });
    await rules.reject('r/1', { reason: 'no' });
    expect(api.post).toHaveBeenNthCalledWith(1, '/memory/approval-rules/pending/r%2F1/approve', { reason: 'checked' });
    expect(api.post).toHaveBeenNthCalledWith(2, '/memory/approval-rules/pending/r%2F1/reject', { reason: 'no' });
  });

  it('is registered on the client', () => {
    const client = new SmartMemoryClient({ baseUrl: 'http://localhost:9001', apiKey: 'k' });
    expect(client.approvalRules).toBeInstanceOf(ApprovalRulesAPI);
  });
});
