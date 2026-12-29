import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJUnit,parseTap,parseReport } from '../src/index.js';

test('JUnit keeps identical names in distinct suites separate', () => {
  const r = parseJUnit('<testsuites><testsuite name="a" tests="1"><testcase name="same" classname="C" time="0.2"/></testsuite><testsuite name="b" tests="1"><testcase name="same" classname="C"/></testsuite></testsuites>');
  assert.equal(r.status,'passed'); assert.equal(r.tests.length,2); assert.notEqual(r.tests[0].id,r.tests[1].id); assert.equal(r.tests[0].durationMs,200);
});
test('JUnit failures, errors, skipped and notrun stay separate', () => {
  const r = parseJUnit('<testsuite name="s" tests="5"><testcase name="a"/><testcase name="b"><failure/></testcase><testcase name="c"><error/></testcase><testcase name="d"><skipped/></testcase><testcase name="e" status="notrun"/></testsuite>');
  assert.deepEqual(r.counts,{ passed:1,failed:1,errored:1,skipped:1,not_run:1,unknown:0 }); assert.equal(r.status,'failed');
});
test('JUnit nested suites count leaf testcases once', () => {
  const r = parseJUnit('<testsuite name="outer" tests="1"><testsuite name="inner" tests="1"><testcase name="x"/></testsuite></testsuite>');
  assert.equal(r.status,'passed'); assert.deepEqual(r.tests[0].suite,['outer','inner']);
});
for (const [name,xml] of [
  ['malformed XML','<testsuite><testcase name="x"></testsuite>'],
  ['unsupported root','<root><testcase name="x"/></root>'],
  ['count mismatch','<testsuite tests="2"><testcase name="x"/></testsuite>'],
  ['missing testcase name','<testsuite><testcase/></testsuite>'],
  ['negative duration','<testsuite><testcase name="x" time="-1"/></testsuite>'],
  ['duplicate identity','<testsuite><testcase name="x"/><testcase name="x"/></testsuite>'],
  ['ambiguous result','<testsuite><testcase name="x"><failure/><skipped/></testcase></testsuite>'],
  ['doctype','<!DOCTYPE testsuite [<!ENTITY x "fixture">]><testsuite><testcase name="&x;"/></testsuite>'],
  ['unknown entity','<testsuite><testcase name="&undefined;"/></testsuite>'],
  ['case inside unsupported wrapper','<testsuites><wrapper><testcase name="x"/></wrapper></testsuites>'],
  ['too deep','<testsuite>'.repeat(65)+'</testsuite>'.repeat(65)],
]) test(`JUnit ${name} never passes`, () => assert.equal(parseJUnit(xml).status,'unknown'));
test('JUnit empty suite and blank file are not passes', () => { assert.equal(parseJUnit('<testsuite tests="0"/>').status,'not_run'); assert.equal(parseJUnit('').status,'unknown'); });
test('JUnit basic character entities decode without a DTD', () => { const r=parseJUnit('<testsuite name="a&amp;b"><testcase name="x&lt;y"/></testsuite>'); assert.equal(r.status,'passed'); assert.equal(r.tests[0].name,'x<y'); });
test('JUnit skipped-only is incomplete', () => assert.equal(parseJUnit('<testsuite><testcase name="x"><skipped/></testcase></testsuite>').status,'incomplete'));
test('TAP leaves parse passed/failed/skipped/TODO', () => {
  const r=parseTap('TAP version 13\nok 1 - pass\nnot ok 2 - fail\nok 3 - skip # SKIP later\nnot ok 4 - todo # TODO future\n1..4\n');
  assert.deepEqual(r.counts,{passed:1,failed:1,errored:0,skipped:1,not_run:1,unknown:0}); assert.equal(r.status,'failed');
});
test('TAP nested suite wrapper is not counted as another test', () => {
  const r=parseTap('TAP version 13\n# Subtest: suite\n    ok 1 - leaf\n    1..1\nok 1 - suite\n1..1\n');
  assert.equal(r.status,'passed'); assert.equal(r.tests.length,1); assert.match(r.tests[0].id,/suite.*leaf/);
});
for (const [name,value] of [
  ['missing plan','TAP version 13\nok 1 - x\n'],
  ['plan mismatch','TAP version 13\nok 1 - x\n1..2\n'],
  ['bailout','TAP version 13\nBail out! fixture interruption\n'],
  ['random text','hello world\n'],
  ['duplicate names','TAP version 13\nok 1 - x\nok 2 - x\n1..2\n'],
]) test(`TAP ${name} is unknown`, () => assert.equal(parseTap(value).status,'unknown'));
test('TAP zero plan never means tests passed', () => assert.equal(parseTap('TAP version 13\n1..0 # SKIP unsupported\n').status,'not_run'));
test('TAP TODO is not a successful assertion', () => assert.equal(parseTap('TAP version 13\nnot ok 1 - work # TODO future\n1..1\n').status,'incomplete'));
test('oversized input and unsupported formats are unknown', () => { assert.equal(parseTap('x'.repeat(2*1024*1024+1)).status,'unknown'); assert.equal(parseReport('{}','json').status,'unknown'); });
test('overlong XML test identities are explicitly unknown', ()=>{const r=parseJUnit('<testsuite name="'+ 'x'.repeat(4100) +'"><testcase name="works"/></testsuite>');assert.equal(r.status,'unknown');assert.ok(r.errors.includes('identity_limit_exceeded'));});
test('JUnit duration must be a finite decimal number of seconds', () => {
  for (const time of ['', ' ', '0x10', '1e309', '1e308']) {
    const r = parseJUnit('<testsuite><testcase name="x" time="' + time + '"/></testsuite>');
    assert.equal(r.status, 'unknown', time);
    assert.ok(r.errors.includes('invalid_duration'));
  }
  for (const time of ['0', '0.123', '12.5', '1e-3', ' +1 ']) {
    const r = parseJUnit('<testsuite><testcase name="x" time="' + time + '"/></testsuite>');
    assert.equal(r.status, 'passed', time);
  }
});
