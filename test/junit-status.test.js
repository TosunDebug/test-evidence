import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseJUnit, importEvidence, verifyEvidence } from '../src/index.js';
import { fixture } from './helpers.js';

for (const status of ['notrun', 'disabled', 'unsupported']) {
  test(`JUnit ${status} cannot be replaced by a policy-permitted skip`, () => {
    const report = parseJUnit(`<testsuite><testcase name="case" status="${status}"><skipped/></testcase></testsuite>`);
    assert.equal(report.status, 'unknown');
    assert.ok(report.errors.length > 0);
  });
}

test('JUnit ordinary run, skip and explicit not-run controls retain their meaning', () => {
  assert.equal(parseJUnit('<testsuite><testcase name="case" status="run"/></testsuite>').status, 'passed');
  assert.equal(parseJUnit('<testsuite><testcase name="case" status="run"><skipped/></testcase></testsuite>').status, 'incomplete');
  for (const status of ['notrun', 'disabled']) {
    const report = parseJUnit(`<testsuite><testcase name="case" status="${status}"/></testsuite>`);
    assert.equal(report.status, 'incomplete');
    assert.equal(report.counts.not_run, 1);
  }
});

test('allow-skipped cannot accept imported conflicting JUnit status data', t => {
  const f = fixture(t);
  const input = path.join(f.parent, 'status-report.xml');
  for (const status of ['notrun', 'disabled', 'unsupported']) {
    writeFileSync(input, `<testsuite><testcase name="case" status="${status}"><skipped/></testcase></testsuite>`);
    const result = importEvidence({ repo: f.repo, input, format: 'junit', out: f.out() });
    assert.equal(verifyEvidence(result.directory, { repo: f.repo, allowImported: true, allowSkipped: true }).status, 'not_accepted', status);
  }
});
