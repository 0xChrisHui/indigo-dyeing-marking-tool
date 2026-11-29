import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { deliverModules } from './batch-cycle.mjs';
import { finishBatch } from './batch-finish.mjs';
import { newLedger, readLedger, reserve, saveLedger } from './batch-state.mjs';

const planSha = 'a'.repeat(40);
const mergeSha = 'b'.repeat(40);
const headSha = 'c'.repeat(40);
const now = '2026-11-29T07:00:00Z';

function createLedger(dependent = false) {
  return newLedger({
    project: 'd3-test',
    batch: 'recovery',
    now,
    plan: {
      sha: planSha,
      modules: [
        { id: 'foundation', dependsOn: [], writablePaths: ['**'] },
        { id: 'storefront', dependsOn: ['foundation'], writablePaths: ['src/storefront/**'] },
        ...(dependent ? [{ id: 'checkout', dependsOn: ['storefront'], writablePaths: ['src/checkout/**'] }] : []),
      ],
    },
  });
}

test('an unidentifiable reservation settles before the batch deadline and keeps its evidence',
  { skip: process.platform === 'win32' && 'The Linux dispatcher fsyncs ledger directories' }, async t => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'cezar-batch-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const ledgerPath = join(dir, 'recovery.json');
  const summaryPath = join(dir, 'recovery-summary.md');
  const stored = createLedger(true);
  reserve(stored.modules[0], now);
  saveLedger(ledgerPath, stored);
  const ledger = readLedger(ledgerPath);
  const services = {
    now,
    summaryPath,
    save: record => saveLedger(ledgerPath, record),
    notify() {},
    cezar: {
      listRuns: async () => [],
      submit: async workflow => {
        assert.equal(workflow, 'final-report');
        throw new Error('report request unavailable');
      },
    },
    forge: { listOpenPrs: () => [] },
  };

  await deliverModules(ledger, services);
  await finishBatch(ledger, services);

  const disk = readLedger(ledgerPath);
  assert.equal(disk.modules[0].status, 'reconcile');
  assert.equal(disk.modules[1].status, 'skipped');
  assert.equal(disk.closedAt, now);
  assert.match(fs.readFileSync(summaryPath, 'utf8'), /待人工对账/);
});

test('a lost submission reply recovers the accepted run and preserves its draft PR', async () => {
  const ledger = createLedger();
  const [module] = ledger.modules;
  const draft = {
    number: 4, state: 'OPEN', baseRefName: 'integration', headRefName: module.expectedBranch,
    headRefOid: headSha, isCrossRepository: false, isDraft: true,
  };
  reserve(module, now);
  await deliverModules(ledger, {
    now, save() {},
    cezar: {
      listRuns: async () => [{
        id: 'accepted-run', workflow: 'module-delivery', task: module.key, status: 'running',
        branch: module.expectedBranch, prRef: { number: draft.number },
      }],
      submit: async () => assert.fail('the reserved task must not be submitted again'),
    },
    forge: { readPr: () => draft },
  });
  assert.equal(module.status, 'running');
  assert.equal(module.runId, 'accepted-run');
  assert.equal(module.prNumber, draft.number);
  assert.equal(module.headSha, headSha);
});

test('a temporary PR query failure keeps an identifiable active run in its slot', async () => {
  const ledger = createLedger();
  const [module] = ledger.modules;
  reserve(module, now);
  await deliverModules(ledger, {
    now, save() {},
    cezar: {
      listRuns: async () => [{
        id: 'accepted-run', workflow: 'module-delivery', task: module.key, status: 'running',
        branch: module.expectedBranch, prRef: { number: 4 },
      }],
    },
    forge: {
      readPr() { throw new Error('temporary query failure'); },
    },
  });
  assert.equal(module.status, 'running');
  assert.equal(module.runId, 'accepted-run');
  assert.match(module.reconcileReason, /GitHub/);
});

for (const source of ['queued Cezar repair', 'existing GitHub draft', 'unavailable GitHub repair listing']) {
  test('a repair waits when its overlap check sees ' + source, async () => {
    const ledger = createLedger(true);
    Object.assign(ledger.modules[0], { status: 'merged', mergeSha });
    const submissions = [];
    const run = { workflow: 'module-delivery', status: 'queued', task: 'Existing repair\nTask branch: fix/storefront-9' };
    const services = {
      now, save() {},
      cezar: {
        listRuns: async () => source === 'queued Cezar repair' ? [run] : [],
        submit: async (_workflow, task) => {
          submissions.push(task);
          return { id: 'new-run' };
        },
      },
      forge: {
        listOpenPrs: () => [],
        listOpenRepairBranches() {
          if (source === 'unavailable GitHub repair listing') throw new Error('temporary query failure');
          return source === 'existing GitHub draft' ? ['fix/storefront-9'] : [];
        },
        integrationProof: () => ({
          tip: mergeSha, contains: [mergeSha], fullE2e: { sha: mergeSha, outcome: 'red', workflowRun: 42 },
        }),
      },
    };

    await deliverModules(ledger, services);

    assert.equal(ledger.repairs[0].status, 'pending');
    if (source === 'unavailable GitHub repair listing') assert.match(ledger.repairs[0].reason, /could not confirm/);
    assert.deepEqual(submissions, []);
  });
}
