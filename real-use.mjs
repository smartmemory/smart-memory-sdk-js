// SDK-JS-NODE-CALLER-1 real-use run. Usage: node real-use.mjs <apiBaseUrl>. Key by env name SMARTMEMORY_API_KEY (value never printed).
import { SmartMemoryClient } from '@smartmemory/sdk-js/core';
const base = process.argv[2];
let fetchCount = 0;
const fetchFn = (...a) => { fetchCount++; return fetch(...a); };
const ws = process.env.SMARTMEMORY_WORKSPACE_ID || `ws-sdkjs-real-use-${Date.now()}`;
const apiKey = process.env.SMARTMEMORY_API_KEY;
if (!apiKey || !base) { console.error('usage: SMARTMEMORY_API_KEY=<key> SMARTMEMORY_WORKSPACE_ID=<ws> node real-use.mjs <apiBaseUrl>'); process.exit(2); }
const client = new SmartMemoryClient({ apiKey, apiBaseUrl: base, storage: 'memory', fetchFn });
client.setWorkspaceId(ws);
const out = {}; let submittedEventId; const text = 'SDKJS-NOTE-1 the vendor contract renews on 2027-03-01';
try {
  const ev = { event_id: `sdkjs-${Date.now()}:ledger-1`, kind: 'guard_transition', run_id: 'sdkjs-run-1', bundle_id: 'c'.repeat(64), runner: 'local', occurred_at: new Date().toISOString(), outcome: 'committed', resolved_by: 'agent', rules_evaluated: [{ rule_id: 'dec-1#0', source: { record_id: 'dec-1', memory_type: 'decision', version: 2, content_hash: 'a'.repeat(64), chain_hash: 'b'.repeat(64), workspace_id: ws }, met: true, predicate_type: 'judged' }] };
  submittedEventId = ev.event_id;
  const r1 = await client.policy.recordEnforcementEvent(ev); out.policy1 = { event_id: r1.event_id, item_id: r1.item_id, created: r1.created };
  const r2 = await client.policy.recordEnforcementEvent(ev); out.policy2 = { event_id: r2.event_id, item_id: r2.item_id, created: r2.created };
  const rc = await client.memories.create({ content: text, usePipeline: false, idempotencyKey: `sdkjs-note-${Date.now()}` });
  out.receipt = { item_id: rc.item_id, status: rc.status };
  let found = false, hits = 0;
  for (let i = 0; i < 10 && !found; i++) {
    const s = await client.memories.search('vendor contract renews', { topK: 5 });
    const list = s.results || s.items || (Array.isArray(s) ? s : []);
    hits = list.length; found = list.some(x => (x.item_id || x.id) === rc.item_id);
    if (!found) await new Promise(r => setTimeout(r, 1000));
  }
  out.searchFound = found; out.hits = hits;
  const got = await client.memories.get(rc.item_id); out.readBackEqual = (got.content ?? got.text) === text;
} catch (e) { out.note1Error = { name: e.name, status: e.status, msg: String(e.message).slice(0, 200), detail: JSON.stringify(e.detail || '').slice(0, 300) }; }
// fix r2 (delta M4): both replies must carry the submitted event id (two missing ids no longer compare equal).
const nonEmpty = v => typeof v === 'string' && v.length > 0;
out.note1Pass = Boolean(!out.note1Error && out.policy1?.created === true && nonEmpty(out.policy1?.item_id) && nonEmpty(submittedEventId) && out.policy1?.event_id === submittedEventId && out.policy2?.event_id === submittedEventId
  && out.policy2?.item_id === out.policy1?.item_id && out.policy2?.created === false && nonEmpty(out.receipt?.item_id) && out.searchFound && out.readBackEqual);
const ac = new AbortController(); ac.abort(); let n = 0;
for (const [name, fn] of Object.entries({
  policy: () => client.policy.recordEnforcementEvent({ event_id: 'x', kind: 'x' }, { signal: ac.signal }),
  search: () => client.memories.search('x', { signal: ac.signal }),
  create: () => client.memories.create({ content: 'x', usePipeline: false, signal: ac.signal }),
})) {
  const before = fetchCount;
  try { await fn(); } catch (e) { if (e.name === 'AbortError' && fetchCount === before) n++; else out[`${name}Bad`] = e.name; }
}
out.note2 = `${n}/3`;
// Note 3 (fix r1, no network: a counting stub transport). Trailing-options create makes no request when aborted, an abort during a
// Retry-After wait rejects at once, and a transport error that echoes the request headers never carries the key.
const stub = (impl) => { const calls = { n: 0 }; const c = new SmartMemoryClient({ apiKey, apiBaseUrl: 'http://localhost:1', storage: 'memory', fetchFn: (...a) => { calls.n++; return impl(...a); } }); c.setWorkspaceId('ws-stub'); return { c, calls }; };
{
  const a = stub(async () => new Response('{}', { status: 200 })); const ac3 = new AbortController(); ac3.abort();
  const r = await a.c.memories.create({ content: 'x', usePipeline: false }, { signal: ac3.signal }).catch(e => e);
  const trailingOk = r?.name === 'AbortError' && a.calls.n === 0;
  const b = stub(async () => new Response('{}', { status: 503, headers: { 'retry-after': '5', 'content-type': 'application/json' } })); const ac4 = new AbortController();
  setTimeout(() => ac4.abort(), 20); const t0 = Date.now();
  const w = await b.c.memories.create({ content: 'x', usePipeline: false, signal: ac4.signal }).catch(e => e);
  const waitOk = w?.name === 'AbortError' && Date.now() - t0 < 1000 && b.calls.n === 1;
  const leaks = []; const warn = console.warn; console.warn = (...x) => leaks.push(x.map(String).join(' '));
  const d = stub(async (_u, init) => { throw new Error(`socket hang up headers=${JSON.stringify(init.headers)}`); });
  const e = await d.c.memories.search('x').catch(err => err); console.warn = warn;
  const redactOk = !String(e.message).includes(apiKey) && !leaks.join('\n').includes(apiKey) && e.message === 'Network request failed: Error' && !leaks.join('\n').includes('socket hang up'); // fix r2: allow-only, the transport's own text is dropped
  out.note3 = { trailingOk, waitOk, redactOk, pass: trailingOk && waitOk && redactOk };
}
out.pass = Boolean(out.note1Pass && out.note2 === '3/3' && out.note3.pass);
console.log(JSON.stringify({ ws, ...out }, null, 1));
process.exit(out.pass ? 0 : 1);
