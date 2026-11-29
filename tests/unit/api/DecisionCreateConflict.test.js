// @vitest-environment node
// DECISION-CREATE-CONFLICT-CHECK-ALL-PATHS-1: DecisionAPI.create throws the typed error on the contract's 409 body
// (smart-memory-docs DECISION-CREATE-CONFLICT-CHECK-ALL-PATHS-1/decision-create-conflict-contract.json) and sends
// conflict_choices on the second call. Real AuthCore, real fetch, real loopback HTTP server on an ephemeral port.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthCore } from '../../../src/auth/AuthCore.js';
import { BaseAPI } from '../../../src/api/BaseAPI.js';
import { DecisionAPI } from '../../../src/api/DecisionAPI.js';
import { APIError, DecisionConflictError } from '../../../src/index.js';

const RULE = { id: 'dec_monthly', content: 'Invoices are sent monthly.', kind: 'replaces' };
const CONFLICT_409 = {
  detail: {
    error_code: 'decision_conflict',
    message: 'Not recorded: this contradicts 1 rule in force.',
    conflicts: [RULE],
    choices: ['replace', 'keep_both', 'cancel'],
  },
};

let server;
let seen;
afterEach(() => new Promise(resolve => (server ? server.close(resolve) : resolve())));

async function serve() {
  seen = [];
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', c => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      seen.push(body);
      const refuse = body.conflict_choices === undefined;
      res.writeHead(refuse ? 409 : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(refuse ? CONFLICT_409 : { decision_id: 'dec_new' }));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const auth = new AuthCore({ apiBaseUrl: `http://127.0.0.1:${server.address().port}`, apiKey: 'test_dcc_key' });
  return new DecisionAPI(new BaseAPI(auth));
}

describe('decision_conflict', () => {
  it('a contradicting create throws the typed error with the rules and choices', async () => {
    const api = await serve();
    const error = await api.create({ content: 'Invoices are sent weekly.' }).catch(e => e);
    expect(error).toBeInstanceOf(DecisionConflictError);
    expect(error).toBeInstanceOf(APIError);
    expect(error.status).toBe(409);
    expect(error.code).toBe('decision_conflict');
    expect(error.conflicts).toEqual([RULE]);
    expect(error.choices).toEqual(['replace', 'keep_both', 'cancel']);
    expect(error.reason).toContain('Not recorded');
    expect(seen[0]).not.toHaveProperty('conflict_choices');
  });

  it('a string choice is sent as an object and the second call succeeds', async () => {
    const api = await serve();
    const out = await api.create({ content: 'Invoices are sent weekly.', conflictChoices: { dec_monthly: 'replace' } });
    expect(out.decision_id).toBe('dec_new');
    expect(seen[0].conflict_choices).toEqual({ dec_monthly: { choice: 'replace' } });
  });

  it('keep_both with a scope passes through unchanged', async () => {
    const api = await serve();
    await api.create({
      content: 'Invoices are sent weekly.',
      conflictChoices: { dec_monthly: { choice: 'keep_both', scope: 'EU customers' } },
    });
    expect(seen[0].conflict_choices).toEqual({ dec_monthly: { choice: 'keep_both', scope: 'EU customers' } });
  });
});
