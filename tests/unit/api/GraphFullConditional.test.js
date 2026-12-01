// GRAPH-REFRESH-NOT-FULL-1: getFullGraph sends the last ETag back and reuses the kept body on a 304.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BaseAPI } from '../../../src/api/BaseAPI.js';
import { GraphAPI } from '../../../src/api/GraphAPI.js';
import { AuthCore } from '../../../src/auth/AuthCore.js';
import { APIError } from '../../../src/errors/APIError.js';

function res(status, body, etag) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => (k.toLowerCase() === 'etag' ? etag ?? null : k.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: () => (status === 304 ? Promise.reject(new Error('a 304 has no body')) : Promise.resolve(body))
  };
}

describe('GraphAPI.getFullGraph conditional', () => {
  let fetchFn;
  let graph;
  beforeEach(() => {
    const auth = new AuthCore({ mode: 'sso', apiBaseUrl: 'http://localhost:9001', webAppUrl: 'http://localhost:5173', endpoints: { refresh: '/auth/refresh' }, storage: 'memory' });
    fetchFn = vi.fn();
    graph = new GraphAPI(new BaseAPI(auth, { fetchFn }));
  });
  const sentTag = (i) => fetchFn.mock.calls[i][1].headers['If-None-Match'];

  it('first call sends no tag; a 304 returns the same kept object', async () => {
    const body = { nodes: [{ item_id: 'n1' }], edges: [], node_count: 1, edge_count: 0 };
    fetchFn.mockResolvedValueOnce(res(200, body, '"t1"')).mockResolvedValueOnce(res(304, null, '"t1"'));
    const first = await graph.getFullGraph();
    const second = await graph.getFullGraph();
    expect(sentTag(0)).toBeUndefined();
    expect(sentTag(1)).toBe('"t1"');
    expect(second).toBe(first);
  });

  it('a changed graph (new ETag) returns the new body and keeps its tag', async () => {
    const v1 = { nodes: [], edges: [] };
    const v2 = { nodes: [{ item_id: 'new-note' }], edges: [] };
    fetchFn.mockResolvedValueOnce(res(200, v1, '"t1"')).mockResolvedValueOnce(res(200, v2, '"t2"')).mockResolvedValueOnce(res(304, null, '"t2"'));
    expect(await graph.getFullGraph()).toBe(v1);
    expect(await graph.getFullGraph()).toBe(v2);
    expect(await graph.getFullGraph()).toBe(v2);
    expect(sentTag(2)).toBe('"t2"');
  });

  it('tags are kept per path, a response without ETag keeps nothing, conditional:false sends no tag', async () => {
    fetchFn.mockResolvedValueOnce(res(200, { a: 1 }, '"full"')).mockResolvedValueOnce(res(200, { b: 1 }, null))
      .mockResolvedValueOnce(res(200, { b: 2 }, null)).mockResolvedValueOnce(res(200, { a: 2 }, '"x"'));
    await graph.getFullGraph();
    await graph.getFullGraph(25);
    await graph.getFullGraph(25);
    await graph.getFullGraph(undefined, { conditional: false });
    expect(sentTag(1)).toBeUndefined();
    expect(sentTag(2)).toBeUndefined();
    expect(fetchFn.mock.calls[3][1].headers['If-None-Match']).toBeUndefined();
    expect(fetchFn.mock.calls[2][0]).toBe('http://localhost:9001/memory/graph/full?limit=25');
  });

  it('errors still throw APIError', async () => {
    fetchFn.mockResolvedValueOnce(res(503, { detail: 'Graph read temporarily unavailable' }));
    await expect(graph.getFullGraph()).rejects.toBeInstanceOf(APIError);
  });
});
