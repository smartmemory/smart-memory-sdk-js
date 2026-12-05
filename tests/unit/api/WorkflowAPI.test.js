// SM-WORKFLOW-CLIENTS-1: the `workflows` namespace on the wire. A stubbed `fetch` behind the real BaseAPI, so
// URLs, headers, bodies and the APIError mapping are the ones a caller gets. Real-service run (notes B6, P1):
// `tests/integration/workflows.realuse.mjs`.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SmartMemoryClient } from '../../../src/api/SmartMemoryClient.js';
import { WorkflowAPI, workflowErrorCode } from '../../../src/api/WorkflowAPI.js';
import { APIError } from '../../../src/errors/APIError.js';

function reply(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

let calls;
let next;
let handler;

beforeEach(() => {
  calls = [];
  next = reply(200, {});
  handler = async () => next;
});

const fetchFn = vi.fn(async (url, init) => {
  calls.push({ url: new URL(url), init });
  return handler(url, init);
});

function client() {
  const c = new SmartMemoryClient({ apiBaseUrl: 'http://svc.test', apiKey: 'sk_test_unit', storage: 'memory', fetchFn });
  c.setWorkspaceId('ws-wf-demo');
  return c.workflows;
}

const last = () => {
  const { url, init } = calls[calls.length - 1];
  const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return { method: init.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: init.body ? JSON.parse(init.body) : undefined, headers };
};

const ROWS = [
  ['list', (w) => w.list({ status: 'active', owner: 'kyle', limit: 10, offset: 5 }), 'GET', '/memory/workflows', { status: 'active', owner: 'kyle', limit: '10', offset: '5' }, undefined],
  ['create', (w) => w.create({ name: "Kyle's Outreach" }), 'POST', '/memory/workflows', {}, { name: "Kyle's Outreach" }],
  ['get', (w) => w.get('wf 1'), 'GET', '/memory/workflows/wf%201', {}, undefined],
  ['update', (w) => w.update('wf-1', { name: 'New' }), 'PATCH', '/memory/workflows/wf-1', {}, { name: 'New' }],
  ['listVersions', (w) => w.listVersions('wf-1', { limit: 2 }), 'GET', '/memory/workflows/wf-1/versions', { limit: '2' }, undefined],
  ['proposeChange', (w) => w.proposeChange('wf-1', { name: 'x' }, { baseVersion: 3, proposedBy: 'rina' }), 'POST', '/memory/workflows/wf-1/versions', {}, { after: { name: 'x' }, base_version: 3, proposed_by: 'rina' }],
  ['accept', (w) => w.accept('wf-1', { expectedVersion: 4 }), 'POST', '/memory/workflows/wf-1/accept', {}, { expected_version: 4 }],
  ['dismiss', (w) => w.dismiss('wf-1'), 'POST', '/memory/workflows/wf-1/dismiss', {}, {}],
  ['archive', (w) => w.archive('wf-1'), 'POST', '/memory/workflows/wf-1/archive', {}, {}],
  ['createPlacement', (w) => w.createPlacement('wf-1', { kind: 'person', id: 'p-1' }, { stage: 'Found' }), 'POST', '/memory/workflows/wf-1/placements', {}, { item_ref: { kind: 'person', id: 'p-1' }, stage: 'Found' }],
  ['listPlacements', (w) => w.listPlacements('wf-1', { stage: 'Found' }), 'GET', '/memory/workflows/wf-1/placements', { stage: 'Found' }, undefined],
  ['getPlacement', (w) => w.getPlacement('pl-1'), 'GET', '/memory/placements/pl-1', {}, undefined],
  ['deletePlacement', (w) => w.deletePlacement('pl-1', { reason: 'done' }), 'DELETE', '/memory/placements/pl-1', { reason: 'done' }, undefined],
  ['appendMove', (w) => w.appendMove('pl-1', { to: 'Checked', by: 'kyle', via: 'ensemble', idempotencyKey: 'k1' }), 'POST', '/memory/placements/pl-1/moves', {}, { to: 'Checked', by: 'kyle', via: 'ensemble', idempotency_key: 'k1' }],
  ['listMoves', (w) => w.listMoves('pl-1', { limit: 5 }), 'GET', '/memory/placements/pl-1/moves', { limit: '5' }, undefined],
  ['itemPlacements', (w) => w.itemPlacements({ kind: 'post_idea', id: 'i-1' }, { includeMoves: true }), 'GET', '/memory/items/placements', { kind: 'post_idea', id: 'i-1', include_moves: 'true' }, undefined],
];

describe('WorkflowAPI', () => {
  it('is the client.workflows namespace', () => {
    expect(client()).toBeInstanceOf(WorkflowAPI);
  });

  it.each(ROWS)('%s sends its route', async (_name, call, method, path, query, body) => {
    await call(client());
    const sent = last();
    expect([sent.method, sent.path, sent.query, sent.body]).toEqual([method, path, query, body]);
    expect(sent.headers['x-workspace-id']).toBe('ws-wf-demo');
    expect(sent.headers['x-workflow-admin-open']).toBeUndefined();
  });

  it('sends the admin-open header only when asked', async () => {
    await client().get('wf-1', { adminOpen: 'audit' });
    expect(last().headers['x-workflow-admin-open']).toBe('audit');
    await client().listMoves('pl-1', { adminOpen: '' });
    expect(last().headers['x-workflow-admin-open']).toBe('admin open');
  });

  it('sends the delete idempotency key as a header', async () => {
    await client().deletePlacement('pl-1', { idempotencyKey: 'rm-1' });
    expect(last().headers['idempotency-key']).toBe('rm-1');
  });

  it.each([
    [404, 'workflow_not_found'],
    [400, 'workflow_invalid'],
    [409, 'version_conflict'],
    [403, 'not_owner'],
    [405, 'move_immutable'],
  ])('a %i throws APIError carrying the contract code %s', async (status, code) => {
    next = reply(status, { error: code, message: 'm' });
    const error = await client().get('wf-1').catch((e) => e);
    expect(error).toBeInstanceOf(APIError);
    expect(error.status).toBe(status);
    expect(workflowErrorCode(error)).toBe(code);
  });

  it('a 500 throws APIError with the service code', async () => {
    next = reply(500, { detail: { code: 'internal', message: 'internal server error' } });
    const error = await client().get('wf-1').catch((e) => e);
    expect(error.status).toBe(500);
    expect(workflowErrorCode(error)).toBe('internal');
  });

  it('refuses bad ids, refs and a missing move key before any request', async () => {
    for (const bad of ['', '..', 'a/b']) await expect(client().get(bad)).rejects.toThrow();
    await expect(client().createPlacement('wf-1', { kind: 'person' })).rejects.toThrow();
    await expect(client().appendMove('pl-1', { to: 'x', by: 'k', via: 'ensemble' })).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it('history reads every page, newest first', async () => {
    const pages = [
      { placements: [{ moves: [{ id: 'a', at: '2026-12-07T09:00:00Z' }] }], total: 2 },
      { placements: [{ moves: [{ id: 'b', at: '2026-12-07T10:00:00Z' }] }], total: 2 },
    ];
    handler = async (url) => reply(200, pages[Number(new URL(url).searchParams.get('offset') || 0)]);
    const moves = await client().history({ kind: 'post_idea', id: 'i-1' });
    expect(moves.map((m) => m.id)).toEqual(['b', 'a']);
  });

  it('history stamps the workflow on each move and reads a truncated move list', async () => {
    const placement = { id: 'pl-1', workflow_id: 'wf-r', workflow_name: "Rina's Posts", moves_truncated: true, moves: [{ id: 'm2', at: '2026-12-07T10:00:00Z' }] };
    handler = async (url) => (new URL(url).pathname === '/memory/items/placements'
      ? reply(200, { placements: [placement], total: 1 })
      : reply(200, { moves: [{ id: 'm2', at: '2026-12-07T10:00:00Z' }, { id: 'm1', at: '2026-12-07T09:00:00Z' }], total: 2 }));
    const moves = await client().history({ kind: 'post idea', id: 'i-1' });
    expect(moves.map((m) => [m.id, m.workflow_name, m.workflow_id])).toEqual([['m2', "Rina's Posts", 'wf-r'], ['m1', "Rina's Posts", 'wf-r']]);
  });
});
