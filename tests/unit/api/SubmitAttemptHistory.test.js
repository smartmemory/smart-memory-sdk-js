// BUG-WEB-SAVE-OUTCOME-IGNORES-EARLIER-UNCERTAIN-ATTEMPT-1: a save that gives up carries what every attempt saw,
// so a caller can tell "refused" from "an earlier attempt may have been stored" after a mixed failure sequence.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APIError } from '../../../src/errors/APIError.js';
import { AdmissionConflictError } from '../../../src/errors/ReceiptErrors.js';
import { MemoryAPI } from '../../../src/api/MemoryAPI.js';
import { submitWithRetry } from '../../../src/api/submit.js';

const net = () => new APIError('response lost after send', 0, 'network_error');
const http = (status, detail = null) => new APIError(`HTTP ${status}`, status, detail);
const run = (errors) => {
  const queue = [...errors];
  return submitWithRetry(async () => { throw queue.shift(); }, { idempotencyKey: 'k', sleep: async () => {}, random: () => 0 })
    .catch(e => e);
};

describe('submitWithRetry attempt history', () => {
  let warn;
  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => warn.mockRestore());

  it('transport loss then 429s: the final 429 says an earlier attempt may have been stored', async () => {
    const error = await run([net(), http(429), http(429), http(429)]);
    expect(error.status).toBe(429);
    expect(error.attemptStatuses).toEqual([0, 429, 429, 429]);
    expect(error.earlierAttemptMayHaveStored).toBe(true);
    expect(error.idempotencyKey).toBe('k');
  });

  it.each([[408], [500], [503]])('an earlier %s is unresolved too', async (status) => {
    const error = await run([http(status), http(403)]);
    expect(error.attemptStatuses).toEqual([status, 403]);
    expect(error.earlierAttemptMayHaveStored).toBe(true);
  });

  it('a clean 4xx on the first and only attempt says nothing earlier was stored', async () => {
    const error = await run([http(400)]);
    expect(error.attemptStatuses).toEqual([400]);
    expect(error.earlierAttemptMayHaveStored).toBe(false);
  });

  it('only 429s before the final refusal: no earlier attempt could have been stored', async () => {
    const error = await run([http(429), http(429), http(422)]);
    expect(error.earlierAttemptMayHaveStored).toBe(false);
  });

  it('the history survives the scoped 409 mapping in a save', async () => {
    const queue = [net(), http(409, { detail: { admission_error: { code: 'revision_conflict', message: 'stale' } } })];
    const memory = new MemoryAPI({ post: vi.fn(async () => { throw queue.shift(); }) });
    const error = await memory.create({ content: 'x' }).catch(e => e);
    expect(error).toBeInstanceOf(AdmissionConflictError);
    expect(error.attemptStatuses).toEqual([0, 409]);
    expect(error.earlierAttemptMayHaveStored).toBe(true);
  });
});
