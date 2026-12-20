import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function smoke(args: string[], ci: string) {
  return spawnSync(process.execPath, ['libs/provider/layer-smoke.ts', ...args], {
    encoding: 'utf8', env: { ...process.env, CI: ci, SCENERRA_COMFY_ORIGIN: ci ? 'http://127.0.0.1:1' : '' },
  });
}

test('layer smoke refuses live CI and missing opt-in before dispatch', () => {
  for (const [args, ci] of [[['--live'], 'true'], [[], ''], [['--live'], '']] as const) {
    const run = smoke([...args], ci);
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /explicit local smoke/);
  }
});

test('offline smoke validates both documented prompt sets and recorded versus current workflows', () => {
  const proof = readFileSync(new URL('../layer-proof.md', import.meta.url), 'utf8');
  for (const latest of [false, true]) {
    const run = smoke(latest ? ['--dry-run', '--latest'] : ['--dry-run'], 'true');
    assert.equal(run.status, 0, run.stderr);
    for (const line of proof.split(/\r?\n/)) {
      if (line.startsWith('> ')) assert.ok(run.stdout.includes(line.slice(2)), line);
    }
    for (const id of ['guided-mask', 'flux-plate']) {
      assert.ok(run.stdout.includes(id + (latest ? '/v2' : '/v1')));
    }
    for (const seed of [718203, 718204, 718205, 718206, 718207, 718208, 718209, 718210]) {
      assert.ok(run.stdout.includes(String(seed)));
    }
  }
});
