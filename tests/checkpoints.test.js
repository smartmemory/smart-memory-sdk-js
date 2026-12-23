// CONTINUITY-SDK-1: checkpoint methods (CORE-PLAN-NEXT-LOOP-1 contract; frozen cases E1, E3, E4, E6, E11).
// The request-shape tier runs everywhere. The stack tier runs against a real service on throwaway stores:
// CHECKPOINT_STACK_FILE names a JSON file the run's driver writes, {url, owner: {token, workspace}, other, kestrel,
// fresh}. Without it that suite is skipped with a visible reason. Made-up people only.
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { MemoryAPI } from '../src/api/MemoryAPI.js';
import { SmartMemoryClient } from '../src/api/SmartMemoryClient.js';
import { APIError } from '../src/errors/APIError.js';
import { UnsupportedReceiptError } from '../src/errors/ReceiptErrors.js';

const ID = 'ckpt_0123456789ab';
const RECEIPT = { kind: 'stored', checkpoint_id: ID };
const ACTION = { text: 'Ask Dana', action_kind: 'ask' };

function fake(receipt = RECEIPT) {
  const api = { get: vi.fn(async () => ({})), post: vi.fn(async () => receipt) };
  return { api, memories: new MemoryAPI(api) };
}

describe('checkpoint request shapes', () => {
  it('uses the contract routes with no trailing slash before the query', async () => {
    const { api, memories } = fake();
    const body = { progress: 'Half done', next_action: { text: 'Ask Dana', action_kind: 'ask' } };
    await memories.saveCheckpoint(body);
    await memories.getLatestCheckpoint();
    await memories.getLatestCheckpoint({ thread: 'a/b', planId: 'p1' });
    await memories.listCheckpoints();
    await memories.listCheckpoints({ thread: 't', limit: 3 });
    await memories.getCheckpoint(ID);
    expect(api.post.mock.calls).toEqual([['/memory/checkpoints', body]]);
    expect(api.get.mock.calls.map((c) => c[0])).toEqual([
      '/memory/checkpoints/latest',
      '/memory/checkpoints/latest?thread=a%2Fb&plan_id=p1',
      '/memory/checkpoints?thread=default&limit=10',
      '/memory/checkpoints?thread=t&limit=3',
      `/memory/checkpoints/${ID}`,
    ]);
  });

  it('never sends an id that is not a checkpoint id', async () => {
    const { api, memories } = fake();
    for (const bad of ['latest', '../plans', '', undefined]) {
      await expect(memories.getCheckpoint(bad)).rejects.toThrow('Invalid checkpoint id');
    }
    expect(api.get).not.toHaveBeenCalled();
  });

  it('refuses an empty thread or plan id before any request', async () => {
    const { api, memories } = fake();
    const body = { progress: 'Half done', next_action: ACTION };
    const refusals = [
      ['thread', () => memories.saveCheckpoint({ ...body, thread: '' })],
      ['plan_id', () => memories.saveCheckpoint({ ...body, plan_id: '' })],
      ['thread', () => memories.getLatestCheckpoint({ thread: '' })],
      ['plan_id', () => memories.getLatestCheckpoint({ planId: '' })],
      ['thread', () => memories.listCheckpoints({ thread: '' })],
    ];
    for (const [field, call] of refusals) {
      const error = await call().catch((e) => e);
      expect([error.name, error.status, error.detail?.detail?.code, error.detail?.detail?.field])
        .toEqual(['APIError', 400, 'checkpoint_invalid', field]);
    }
    expect(api.get).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('never reports a save without a stored receipt as saved', async () => {
    const replies = [null, undefined, {}, [], 'ok', { kind: 'stored', checkpoint_id: null },
      { kind: 'derived', checkpoint_id: ID }, { kind: 'stored', checkpoint_id: 'Half done' }];
    for (const reply of replies) {
      const { api, memories } = fake();
      api.post.mockResolvedValue(reply);
      const error = await memories.saveCheckpoint({ progress: 'Half done', next_action: ACTION }).catch((e) => e);
      expect(error).toBeInstanceOf(UnsupportedReceiptError);
      expect(error.code).toBe('write_outcome_unknown');
      expect(error.message).toContain('look at the thread before saving again');
      expect(error.message).not.toContain('Half done');
      expect(api.post).toHaveBeenCalledTimes(1);
    }
  });

  it('treats an unreadable success body as unconfirmed and keeps a refusal as it is', async () => {
    const { api, memories } = fake();
    api.post.mockRejectedValueOnce(new APIError('Response body could not be read', 200, 'invalid_response'));
    const unread = await memories.saveCheckpoint({ progress: 'x', next_action: ACTION }).catch((e) => e);
    expect(unread.code).toBe('write_outcome_unknown');
    const refusal = new APIError('not ready', 409, { detail: { code: 'next_action_not_ready' } });
    api.post.mockRejectedValueOnce(refusal);
    await expect(memories.saveCheckpoint({ progress: 'x', next_action: ACTION })).rejects.toBe(refusal);
  });
});

const FILE = process.env.CHECKPOINT_STACK_FILE;
const skipReason = 'checkpoint frozen cases skipped: CHECKPOINT_STACK_FILE is not set (no local service run)';

it.skipIf(Boolean(FILE))(skipReason, ({ skip }) => { console.warn(skipReason); skip(skipReason); });

describe.skipIf(!FILE)('checkpoint frozen cases against a real service', { timeout: 60000 }, () => {
  it('E1, E3, E4, E6, E11', async () => {
    const stack = JSON.parse(readFileSync(FILE, 'utf8'));
    const as = (who) => {
      const client = new SmartMemoryClient({ apiBaseUrl: stack.url, apiKey: stack[who].token, storage: 'memory' });
      client.setWorkspaceId(stack[who].workspace);
      return client;
    };
    const priya = as('owner');
    const titles = ['Write the export query', 'Add the CSV writer', 'Run the export on the March data',
      'Send the file to Dana in finance'];
    const made = await priya.memories.api.post('/memory/plans/create', {
      title: 'Ship the invoice export',
      tasks: titles.map((content, i) => (i ? { content, depends_on: [i - 1] } : { content })),
    });
    const { plan_id: plan, task_ids: ids } = made;
    await priya.memories.updatePlanTask(plan, { taskId: ids[0], status: 'complete' });
    await priya.memories.updatePlanTask(plan, { taskId: ids[1], status: 'in_progress' });
    const note = await priya.memories.api.post('/memory/add', {
      content: 'The March data has 41 duplicate rows from the old importer', use_pipeline: false,
    });
    const n1 = note.id || note.item_id;

    const e1 = await priya.memories.saveCheckpoint({
      plan_id: plan,
      progress: 'Export query done and tested. CSV writer written for header and body, quoting of commas not done.',
      next_action: { text: 'Finish comma quoting in the CSV writer', action_kind: 'task', task_id: ids[1] },
      sources: [{ ref_type: 'item', ref: n1, field: 'progress' }],
    });
    expect(e1.checkpoint_id).toMatch(/^ckpt_[0-9a-f]{12}$/);
    expect([e1.kind, e1.thread, e1.visibility, e1.supersedes]).toEqual(['stored', plan, 'workspace', null]);
    expect([e1.next_action.ready, e1.next_action.ready_reason]).toEqual([true, 'dependencies_complete']);

    const refused = await priya.memories.saveCheckpoint({
      plan_id: plan, progress: 'x',
      next_action: { text: 'Send the file to Dana', action_kind: 'task', task_id: ids[3] },
    }).catch((error) => error);
    expect([refused.name, refused.status, refused.detail.detail.code]).toEqual(['APIError', 409, 'next_action_not_ready']);
    expect([...refused.detail.detail.unmet_dependencies].sort()).toEqual([ids[1], ids[2]].sort());
    expect((await priya.memories.listCheckpoints({ thread: plan })).checkpoints).toHaveLength(1);

    const e4 = await priya.memories.saveCheckpoint({
      plan_id: plan,
      progress: 'CSV writer done. Export run failed on 41 duplicate rows.',
      blocker: { text: 'Duplicates must be removed or kept, Dana has to decide', waiting_on: 'owner' },
      next_action: { text: 'Ask Dana whether the 41 duplicate March rows are dropped or kept', action_kind: 'ask' },
    });
    expect(e4.supersedes).toBe(e1.checkpoint_id);
    expect(e4.next_action.ready_reason).toBe('no_task');
    expect((await priya.memories.getLatestCheckpoint()).checkpoint.checkpoint_id).toBe(e4.checkpoint_id);
    expect((await priya.memories.getCheckpoint(e4.checkpoint_id)).progress).toBe(e4.progress);
    const history = await priya.memories.listCheckpoints({ thread: plan });
    expect(history.checkpoints.map((c) => c.checkpoint_id)).toEqual([e4.checkpoint_id, e1.checkpoint_id]);

    const none = { state: 'none', checkpoint: null };
    expect(await as('other').memories.getLatestCheckpoint()).toEqual(none);
    const missing = await as('other').memories.getCheckpoint(e4.checkpoint_id).catch((error) => error);
    expect([missing.status, missing.detail.detail.code]).toEqual([404, 'checkpoint_not_found']);
    expect(await as('kestrel').memories.getLatestCheckpoint()).toEqual(none);
    expect(await as('fresh').memories.getLatestCheckpoint()).toEqual(none);
  });
});
