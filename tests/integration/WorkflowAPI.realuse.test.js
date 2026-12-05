// SM-WORKFLOW-CLIENTS-1: notes B6 and P1 through `client.workflows` against a running service on throwaway stores.
// Frozen notes: smart-memory-ops/units/SM-WORKFLOW-CLIENTS-1/real-use-notes.md (made-up world).
// WF_REALUSE_FILE names a JSON file the run's driver writes: {url, workspace, tokens: {kyle, rina, theo, ada},
// ids: {...}} for members it made in one workspace. Without it the suite skips with a visible reason.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll } from 'vitest';
import { SmartMemoryClient } from '../../src/api/SmartMemoryClient.js';

const FILE = process.env.WF_REALUSE_FILE;
const POST = { kind: 'post idea', id: 'post-why-memory' };
const skipReason = 'workflow real-use notes skipped: WF_REALUSE_FILE is not set (no local service run)';

const postsSpec = () => ({
  name: "Rina's Posts", level: 'private', item_kinds: ['post idea'],
  stages: ['Idea', 'Drafting', 'Scheduled', 'Published'].map((label) => ({ label, marker: 'open' })),
});
const teamSpec = () => ({
  name: 'Team board', level: 'team', item_kinds: ['task', 'post idea'],
  stages: [['To do', 'open'], ['Doing', 'open'], ['Waiting', 'waiting'], ['Review', 'open'], ['Done', 'done']]
    .map(([label, marker]) => ({ label, marker })),
});
const outreachSpec = () => ({
  name: "Kyle's Outreach", level: 'private', item_kinds: ['person'],
  stages: [{ label: 'Found', marker: 'open' }, { label: 'Checked', marker: 'open' }],
});

it.skipIf(Boolean(FILE))(skipReason, ({ skip }) => { console.warn(skipReason); skip(skipReason); });

describe.skipIf(!FILE)('workflow real-use notes (B6, P1)', { timeout: 30000 }, () => {
  let fx;
  let as;
  let world;

  beforeAll(async () => {
    fx = JSON.parse(readFileSync(FILE, 'utf8'));
    as = (name) => {
      // A static bearer (the member's access token), sent as `Authorization: Bearer ...`.
      const c = new SmartMemoryClient({ apiBaseUrl: fx.url, apiKey: fx.tokens[name], storage: 'memory' });
      c.setWorkspaceId(fx.workspace);
      return c.workflows;
    };
    const rina = as('rina');
    const by = fx.ids.rina;
    const kyleWf = await as('kyle').create(outreachSpec());
    const rinaWf = await rina.create(postsSpec());
    const teamWf = await as('ada').create(teamSpec());
    const rp = (await rina.createPlacement(rinaWf.id, POST)).placement;
    await rina.appendMove(rp.id, { to: 'Drafting', by, via: 'ensemble', idempotencyKey: 'r-1' });
    const tp = (await rina.createPlacement(teamWf.id, POST)).placement;
    await rina.appendMove(tp.id, { to: 'Doing', by, via: 'ensemble', idempotencyKey: 't-1' });
    await rina.appendMove(rp.id, { to: 'Scheduled', by, via: 'ensemble', idempotencyKey: 'r-2' });
    world = { kyleWf, rinaWf, teamWf, rp: rp.id };
  });

  it('B6: Rina asks the history of a post idea', async () => {
    const rina = as('rina');
    const history = await rina.history(POST);
    console.log('B6', JSON.stringify(history.map((m) => [m.workflow_name, m.from, m.to, m.by === fx.ids.rina, Boolean(m.at)])));
    expect(history.map((m) => [m.workflow_name, m.to])).toEqual([
      ["Rina's Posts", 'Scheduled'], ['Team board', 'Doing'], ['Team board', 'To do'],
      ["Rina's Posts", 'Drafting'], ["Rina's Posts", 'Idea'],
    ]);
    expect(history.every((m) => m.by === fx.ids.rina && m.at)).toBe(true);
    expect(new Set(history.map((m) => m.workflow_id))).toEqual(new Set([world.rinaWf.id, world.teamWf.id]));
    const ats = history.map((m) => m.at);
    expect(ats).toEqual([...ats].sort().reverse());
    const again = await rina.appendMove(world.rp, { to: 'Scheduled', by: fx.ids.rina, via: 'ensemble', idempotencyKey: 'r-2' });
    expect(again.replayed).toBe(true);
    expect(await rina.history(POST)).toEqual(history);
    console.log('B6 replay', again.replayed, 'unchanged', true);
  });

  it('P1: Theo asks for Kyle\'s Outreach by its id', async () => {
    const theo = as('theo');
    const unknown = `wf_${randomUUID().replace(/-/g, '')}`;
    const answers = [];
    for (const id of [world.kyleWf.id, unknown]) {
      const error = await theo.get(id).catch((e) => e);
      answers.push([error.status, theo.errorCode(error), JSON.stringify(error.detail).replaceAll(id, '<id>')]);
    }
    console.log('P1', JSON.stringify(answers[0].slice(0, 2)), 'same-as-unknown', JSON.stringify(answers[0]) === JSON.stringify(answers[1]));
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0].slice(0, 2)).toEqual([404, 'workflow_not_found']);
    const listed = (await theo.list()).workflows.map((w) => w.id);
    expect(listed).not.toContain(world.kyleWf.id);
  });
});
