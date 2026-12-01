// SDK-JS-NODE-CALLER-1 real-use run. Usage: node real-use.mjs <apiBaseUrl>. Key by env name SMARTMEMORY_API_KEY (value never printed).
import { SmartMemoryClient } from '@smartmemory/sdk-js/core';
const base = process.argv[2];
let fetchCount = 0;
const fetchFn = (...a) => { fetchCount++; return fetch(...a); };
const ws = process.env.SMARTMEMORY_WORKSPACE_ID || `ws-sdkjs-real-use-${Date.now()}`;
const client = new SmartMemoryClient({ apiKey: process.env.SMARTMEMORY_API_KEY || 'local-dev', apiBaseUrl: base, storage: 'memory', fetchFn });
client.setWorkspaceId(ws);
const out = {}; const text = 'SDKJS-NOTE-1 the vendor contract renews on 2027-03-01';
try {
  const ev = { event_id: `sdkjs-${Date.now()}:ledger-1`, kind: 'guard_transition', run_id: 'sdkjs-run-1', bundle_id: 'c'.repeat(64), runner: 'local', occurred_at: new Date().toISOString(), outcome: 'committed', resolved_by: 'agent', rules_evaluated: [{ rule_id: 'dec-1#0', source: { record_id: 'dec-1', memory_type: 'decision', version: 2, content_hash: 'a'.repeat(64), chain_hash: 'b'.repeat(64), workspace_id: ws }, met: true, predicate_type: 'judged' }] };
  const r1 = await client.policy.recordEnforcementEvent(ev); out.policy1 = { event_id: r1.event_id, created: r1.created };
  const r2 = await client.policy.recordEnforcementEvent(ev); out.policy2 = { event_id: r2.event_id, created: r2.created };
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
out.note1Pass = !!(out.policy1?.event_id && out.policy1.created === true && out.policy2?.event_id === out.policy1?.event_id && out.policy2.created === false && out.receipt?.item_id && out.searchFound && out.readBackEqual);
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
console.log(JSON.stringify({ ws, ...out }, null, 1));
