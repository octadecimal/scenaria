import assert from 'node:assert/strict';
import test from 'node:test';
import * as policy from '../apps/hosted/policy.ts';
import { r2 } from '../apps/hosted/r2.ts';

test('reject missing, shadowed or widened egress policy and a changed worker identity', () => {
  const origin = 'http://100.90.80.70:8188';
  const rules = policy.hostRules(origin, 61002);
  const grant = { grants: [{ src: ['tag:scenerra-vps'], dst: ['100.90.80.70'], ip: ['tcp:8188'] }] };
  const check = (v4: string[], v6: string[], actual: unknown, uid = 61002) =>
    policy.checkPolicy(origin, 61001, uid, actual, v4.join('\n'), v6.join('\n'));
  check(rules.v4, rules.v6, grant);
  assert.throws(() => check([], [], grant));
  assert.throws(() => check(rules.v4, [], grant));
  assert.throws(() => check(['-A OUTPUT -j ACCEPT', ...rules.v4], rules.v6, grant));
  assert.throws(() => check(rules.v4, rules.v6, undefined));
  assert.throws(() => check(rules.v4, rules.v6, { ...grant, acls: [{}] }));
  assert.throws(() => check(rules.v4, rules.v6, grant, 61001));
  assert.throws(() => check(rules.v4, rules.v6, grant, 61003));
  assert.throws(() => check(policy.hostRules(origin, 61002, 'lo').v4, rules.v6, grant));
  for (const invalid of ['http://100.128.0.1:8188', 'http://localhost:8188', origin + '/path',
    'http://100.90.80.70:0', 'http://user@100.90.80.70:8188', 'http://100.90.80.70:65536']) {
    assert.throws(() => policy.hostRules(invalid, 61002));
  }
});

test('R2 requires a private bucket configuration and explicit credentials', () => {
  const config = { R2_ACCOUNT: 'a'.repeat(32), R2_BUCKET: 'scenerra-test', R2_ACCESS_KEY: 'test',
    R2_SECRET_KEY: 'test', R2_PRIVATE: 'yes' };
  assert.ok(r2(config));
  assert.throws(() => r2({ ...config, R2_PRIVATE: 'no' }));
  assert.throws(() => r2({ ...config, R2_SECRET_KEY: '' }));
  assert.throws(() => r2({ ...config, R2_ACCOUNT: 'elsewhere.invalid' }));
});
