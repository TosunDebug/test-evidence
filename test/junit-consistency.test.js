import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJUnit } from '../src/index.js';

for (const element of ['testsuite', 'testsuites']) {
  for (const count of ['failures', 'errors', 'skipped', 'disabled']) {
    test(`JUnit ${element} contradictory ${count} total is unknown`, () => {
      const body = '<testcase name="passing"/>';
      const children = element === 'testsuite' ? body : `<testsuite>${body}</testsuite>`;
      const report = parseJUnit(`<${element} tests="1" ${count}="1">${children}</${element}>`);
      assert.equal(report.status, 'unknown');
      assert.ok(report.errors.length > 0);
    });
  }
}

test('JUnit aggregate tests total counts actual descendant cases', () => {
  const report = parseJUnit('<testsuites tests="2"><testsuite tests="1"><testcase name="only"/></testsuite></testsuites>');
  assert.equal(report.status, 'unknown');
});

for (const parent of ['testsuite', 'testsuites']) {
  for (const result of ['failure', 'error', 'skipped']) {
    test(`JUnit ${result} outside testcase under ${parent} is unknown`, () => {
      const body = parent === 'testsuite'
        ? '<testcase name="passing"/>'
        : '<testsuite><testcase name="passing"/></testsuite>';
      assert.equal(parseJUnit(`<${parent}>${body}<${result}/></${parent}>`).status, 'unknown');
    });
  }
}

test('JUnit declared totals require nonnegative integer text', () => {
  for (const count of ['tests', 'failures', 'errors', 'skipped', 'disabled']) {
    for (const value of ['-1', '0.0', 'zero', '0e0', '']) {
      const xml = `<testsuites ${count}="${value}"><testsuite><testcase name="passing"/></testsuite></testsuites>`;
      assert.equal(parseJUnit(xml).status, 'unknown', `${count}=${JSON.stringify(value)}`);
    }
  }
});

test('JUnit nested and aggregate totals count each leaf result once', () => {
  const report = parseJUnit(`<testsuites tests="6" failures="1" errors="1" skipped="1" disabled="1">
    <testsuite name="outer" tests="5" failures="1" errors="1" skipped="1" disabled="1">
      <testcase name="passed"/>
      <testsuite name="inner" tests="4" failures="1" errors="1" skipped="1" disabled="1">
        <testcase name="failed"><failure message="expected fixture failure"/></testcase>
        <testcase name="errored"><error/></testcase>
        <testcase name="skipped"><skipped/></testcase>
        <testcase name="disabled" status="notrun"/>
      </testsuite>
    </testsuite>
    <testsuite name="sibling" tests="1" failures="0" errors="0" skipped="0" disabled="0">
      <testcase name="also passed"/>
    </testsuite>
  </testsuites>`);
  assert.equal(report.status, 'failed');
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.counts, { passed: 2, failed: 1, errored: 1, skipped: 1, not_run: 1, unknown: 0 });
  assert.deepEqual(report.tests[1].suite, ['outer', 'inner']);
});

test('JUnit valid totals can be omitted independently without losing pass results', () => {
  const report = parseJUnit('<testsuites tests="2" errors="0"><testsuite name="outer" failures="0"><testcase name="one"/><testsuite name="inner" skipped="0"><testcase name="two"/></testsuite></testsuite></testsuites>');
  assert.equal(report.status, 'passed');
  assert.equal(report.tests.length, 2);
  assert.deepEqual(report.errors, []);
});
