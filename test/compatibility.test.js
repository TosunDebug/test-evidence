import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJUnit } from '../src/index.js';
import { fixture } from './helpers.js';

test('actual Node JUnit reporter output is accepted without a wrapping suite', t => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'test-evidence-junit-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const source = path.join(directory, 'actual.test.cjs');
  writeFileSync(source, "require('node:test')('actual-node-pass', () => require('node:assert/strict').equal(2 + 2, 4));\n");
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=junit', source], {
    cwd: directory, encoding: 'utf8', timeout: 10000, env,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /<testsuites/);
  const report = parseJUnit(result.stdout);
  assert.equal(report.status, 'passed', JSON.stringify(report.errors));
  assert.equal(report.tests.length, 1);
  assert.equal(report.tests[0].name, 'actual-node-pass');
});

test('JUnit direct root cases preserve identity and aggregate totals', () => {
  const report = parseJUnit('<testsuites tests="2" failures="0" errors="0"><testcase name="same"/><testsuite name="child" tests="1"><testcase name="same"/></testsuite></testsuites>');
  assert.equal(report.status, 'passed');
  assert.deepEqual(report.tests[0].suite, []);
  assert.deepEqual(report.tests[1].suite, ['child']);
  assert.notEqual(report.tests[0].id, report.tests[1].id);
});

test('CLI filesystem errors suppress paths while controlled errors stay actionable', t => {
  const f = fixture(t);
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  const canary = 'SYNTHETIC_ERROR_ONLY';
  const missing = path.join(f.parent, `token=${canary}.xml`);
  const result = spawnSync(process.execPath, [cli, 'import', '--repo', f.repo, '--input', missing, '--format', 'junit', '--out', f.out()], {
    cwd: f.repo, encoding: 'utf8', timeout: 10000,
  });
  assert.equal(result.status, 2);
  const diagnostic = JSON.parse(result.stderr);
  assert.equal(diagnostic.error, 'ENOENT');
  assert.ok(!diagnostic.message.includes(canary));
  assert.ok(!diagnostic.message.includes(f.parent));
  const controlled = spawnSync(process.execPath, [cli, 'run', 'unit', '--repo', f.repo, '--config', f.configPath, '--out', f.out()], {
    cwd: f.repo, encoding: 'utf8', timeout: 10000,
  });
  assert.equal(controlled.status, 2);
  assert.match(JSON.parse(controlled.stderr).message, /Explicit --allow-run is required/);
});

test('CLI version and help report the package version', () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  const versionResult = spawnSync(process.execPath, [cli, '--version'], { encoding: 'utf8', timeout: 10000 });
  const helpResult = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(versionResult.status, 0, versionResult.stderr);
  assert.equal(versionResult.stdout.trim(), version);
  assert.equal(helpResult.status, 0, helpResult.stderr);
  assert.equal(helpResult.stdout.split('\n')[0], `test-evidence ${version}`);
});
