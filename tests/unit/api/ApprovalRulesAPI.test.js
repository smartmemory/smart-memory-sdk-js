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
    expect(api.get).toHaveBeenCalledWith('/memory/approval-rules');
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
