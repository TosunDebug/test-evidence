import { SaxesParser } from 'saxes';
import { Parser } from 'tap-parser';
import { MAX_BYTES, sha256 } from './util.js';

const STATES = ['passed', 'failed', 'errored', 'skipped', 'not_run', 'unknown'];
function appendCase(tests, result, budget) {
  if (result.id.length > 4096 || result.name.length > 4096) throw new Error('identity_limit_exceeded');
  const bytes = Buffer.byteLength(JSON.stringify(result),'utf8');
  if (budget.bytes + bytes > MAX_BYTES || tests.length >= 10000) throw new Error('result_budget_exceeded');
  budget.bytes += bytes;
  tests.push(result);
}
export function summarize(tests, errors = []) {
  const counts = Object.fromEntries(STATES.map(s => [s, 0]));
  for (const t of tests) counts[STATES.includes(t.status) ? t.status : 'unknown']++;
  let status = 'passed';
  if (errors.length || counts.unknown) status = 'unknown';
  else if (counts.failed || counts.errored) status = 'failed';
  else if (!tests.length) status = 'not_run';
  else if (counts.skipped || counts.not_run) status = 'incomplete';
  return { tests, counts, errors, status };
}
function input(value, format) {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > MAX_BYTES) return { format, ...summarize([], ['input_too_large_or_not_text']) };
  return null;
}
export function parseJUnit(xml) {
  const invalid = input(xml, 'junit'); if (invalid) return invalid;
  const tests = [], errors = [], stack = [], suites = [], scopes = [], budget = { bytes:0 };
  const totals = { tests:0, failures:0, errors:0, skipped:0, disabled:0 };
  let current = null, root = null;
  const parser = new SaxesParser({ xmlns: false });
  parser.on('doctype', () => { throw new Error('doctype_forbidden'); });
  parser.on('opentag', tag => {
    if (stack.length >= 64) throw new Error('xml_depth_exceeded');
    const parent = stack.at(-1);
    stack.push(tag.name);
    if (!root) { root = tag.name; if (!['testsuites','testsuite'].includes(root)) throw new Error('unsupported_xml_root'); }
    if (['testsuite','testsuites'].includes(tag.name)) {
      if (current || (parent && !['testsuites','testsuite'].includes(parent))) throw new Error('invalid_suite_parent');
      scopes.push({ start:{...totals}, declared:tag.attributes });
      if (tag.name === 'testsuite') suites.push({ name: tag.attributes.name ?? '' });
    } else if (tag.name === 'testcase') {
      const rootCase = parent === 'testsuites' && stack.length === 2;
      if (current || (parent !== 'testsuite' && !rootCase) || typeof tag.attributes.name !== 'string') throw new Error('invalid_testcase');
      const rawDuration = tag.attributes.time;
      const duration = rawDuration === undefined ? null : Number(rawDuration);
      if (duration !== null && (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(rawDuration.trim()) ||
          !Number.isFinite(duration * 1000))) throw new Error('invalid_duration');
      const state = tag.attributes.status;
      const status = state === 'notrun' || state === 'disabled' ? 'not_run' : state === undefined || state === 'run' ? 'passed' : 'unknown';
      const suite = suites.map(s => s.name);
      const classname = tag.attributes.classname ?? '';
      current = { id: `junit:${JSON.stringify([...suite, classname, tag.attributes.name])}`, suite, classname, name: tag.attributes.name, status, durationMs: duration === null ? null : duration * 1000 };
    } else if (['failure','error','skipped'].includes(tag.name)) {
      if (!current || parent !== 'testcase' || current.resultElement) throw new Error('ambiguous_case_result');
      if (current.status === 'not_run' || current.status === 'unknown') throw new Error('conflicting_case_status');
      current.status = { failure:'failed',error:'errored',skipped:'skipped' }[tag.name];
      current.resultElement = tag.name;
    }
  });
  parser.on('closetag', tag => {
    if (tag.name === 'testcase') {
      delete current.resultElement;
      appendCase(tests,current,budget);
      totals.tests++;
      const count = {failed:'failures',errored:'errors',skipped:'skipped',not_run:'disabled'}[current.status];
      if (count) totals[count]++;
      current = null;
    } else if (['testsuite','testsuites'].includes(tag.name)) {
      const scope = scopes.pop();
      for (const count of Object.keys(totals)) {
        const declared = scope.declared[count];
        if (declared !== undefined && (!/^\d+$/.test(declared) || !Number.isSafeInteger(Number(declared)) || Number(declared) !== totals[count] - scope.start[count])) {
          throw new Error(`declared_${count}_count_mismatch`);
        }
      }
      if (tag.name === 'testsuite') suites.pop();
    }
    stack.pop();
  });
  try { parser.write(xml).close(); }
  catch (e) { errors.push(/^[a-z_]+$/.test(e.message) ? e.message : 'malformed_xml'); }
  if (!root) errors.push('missing_xml_root');
  if (new Set(tests.map(t => t.id)).size !== tests.length) errors.push('duplicate_test_id');
  return { format:'junit', inputSha256:sha256(xml), ...summarize(tests, errors) };
}
export function parseTap(tap) {
  const invalid = input(tap, 'tap'); if (invalid) return invalid;
  const tests = [], errors = [], budget = { bytes:0 };
  let complete = null;
  const parser = new Parser({ strict:true });
  parser.on('result', r => {
    if (r.tapError) { errors.push('tap_parse_error'); return; }
    const name = r.fullname || r.name || String(r.id);
    appendCase(tests,{ id:`tap:${name}`, suite:[], classname:'', name, status:r.todo ? 'not_run' : r.skip ? 'skipped' : r.ok ? 'passed' : 'failed', durationMs:typeof r.time === 'number' && Number.isFinite(r.time) ? r.time : null },budget);
  });
  parser.on('bailout', () => errors.push('tap_bailout'));
  parser.on('complete', r => { complete = r; });
  try { parser.end(tap); }
  catch { errors.push('malformed_tap'); }
  if (!complete) errors.push('missing_tap_completion');
  else {
    if (complete.failures?.some(f => f.tapError)) errors.push('tap_parse_error');
    if (!complete.plan || complete.plan.start === null || complete.plan.end === null) errors.push('missing_tap_plan');
    if (!complete.ok && !tests.some(t => t.status === 'failed') && !errors.length) errors.push('tap_summary_failure');
  }
  if (new Set(tests.map(t => t.id)).size !== tests.length) errors.push('duplicate_test_id');
  return { format:'tap', inputSha256:sha256(tap), ...summarize(tests, [...new Set(errors)]) };
}
export function parseReport(value, format) {
  if (format === 'junit') return parseJUnit(value);
  if (format === 'tap') return parseTap(value);
  return { format, ...summarize([], ['unsupported_format']) };
}
