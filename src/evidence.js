import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { loadConfig, validateConfig } from './config.js';
import { snapshot, repositoryRoot } from './git.js';
import { execute, redactArgv } from './runner.js';
import { parseReport, summarize } from './parsers.js';
import { canonical, createOutput, fail, keys, readJson, record, redact, redactValue, regularFile, sha256, text, writeJson } from './util.js';
import { packageVersion } from './package-version.js';

const manifestSchema = JSON.parse(readFileSync(new URL('../schemas/evidence-v1.schema.json',import.meta.url),'utf8'));
const validateManifest = new Ajv2020({ strict:false,allErrors:false }).compile(manifestSchema);
function runtime() { return { node:process.version, platform:process.platform, arch:process.arch }; }
function artifact(out, name, content) {
  const data = Buffer.from(content);
  writeFileSync(path.join(out,name), data, { flag:'wx',mode:0o600 });
  return { path:name, sha256:sha256(data), bytes:data.length };
}
function storeEvidence(out, manifest, report, logs) {
  const cleaned = redactValue(report);
  if (new Set(cleaned.tests.map(t => t.id)).size !== cleaned.tests.length) {
    cleaned.errors.push('redacted_identity_collision');
    Object.assign(cleaned, summarize(cleaned.tests, cleaned.errors));
  }
  manifest.artifacts = [artifact(out,'results.json',`${JSON.stringify(cleaned,null,2)}\n`)];
  if (logs) {
    manifest.artifacts.push(artifact(out,'stdout.txt',redact(logs.stdout)));
    manifest.artifacts.push(artifact(out,'stderr.txt',redact(logs.stderr)));
  }
  writeJson(path.join(out,'evidence.json'), manifest);
  return { directory:out, manifest, report:cleaned };
}
export async function runEvidence({ repo='.', config:configPath, command:commandId, out, allowRun=false, base='HEAD', signal }) {
  if (allowRun !== true) fail('RUN_NOT_AUTHORIZED', 'Explicit --allow-run is required for this trusted command.');
  const root = repositoryRoot(repo);
  const loaded = loadConfig(configPath);
  if (!Object.hasOwn(loaded.config.commands, commandId)) fail('COMMAND_NOT_ALLOWED');
  const command = loaded.config.commands[commandId];
  const before = snapshot(root,base);
  const directory = createOutput(out,root);
  const result = await execute(command, root, signal);
  let after = null;
  const sourceErrors = [];
  try { after = snapshot(root,before.base); }
  catch { sourceErrors.push('source_postcheck_failed'); }
  const report = parseReport(result.stdout,command.format);
  const { stdout,stderr,...execution } = result;
  const manifest = {
    schemaVersion:1, tool:{ name:'@tosundebug/test-evidence',version:packageVersion }, origin:'executed',
    createdAt:result.endedAt, runtime:runtime(), source:{ before,after,errors:sourceErrors,binding:'observed_before_and_after_execution' },
    command:{ id:commandId, executable:command.executable === 'node' ? 'node' : path.basename(command.executable), args:redactArgv(command.args), cwd:'.', fingerprint:sha256(canonical(command)), configurationSha256:loaded.sha256 },
    requirements:redactValue(loaded.config.requirements.filter(r => r.command === commandId)),
    execution, report:{ format:command.format,inputSha256:sha256(stdout) }, artifacts:[],
    limitations:['Trusted commands only; environment filtering is not an OS sandbox.','Hashes detect changes relative to this editable manifest, not authenticity.','Ignored files, dependencies and unrecorded environment are outside source fingerprint.','Redaction is heuristic; inspect all artifacts before sharing.']
  };
  return storeEvidence(directory,manifest,report,{ stdout,stderr });
}
export function importEvidence({ repo='.', input:inputPath, format, out, base='HEAD' }) {
  if (!['junit','tap'].includes(format)) fail('INVALID_FORMAT');
  const root = repositoryRoot(repo), source = snapshot(root,base);
  const data = regularFile(inputPath);
  const report = parseReport(data.toString('utf8'),format);
  const directory = createOutput(out,root);
  const manifest = {
    schemaVersion:1,tool:{ name:'@tosundebug/test-evidence',version:packageVersion },origin:'imported',createdAt:new Date().toISOString(),runtime:runtime(),
    source:{ before:source,after:source,errors:[],binding:'observed_at_import_not_test_execution' },command:null,requirements:[],execution:null,
    report:{ format,inputSha256:sha256(data) },artifacts:[],limitations:['The original test was not executed or observed by this tool.','Repository state was observed at import time only; it does not bind the imported report to test execution.','Hashes are editable integrity records, not signatures.','Redaction is heuristic; inspect before sharing.']
  };
  return storeEvidence(directory,manifest,report);
}
function validateSnapshot(value) {
  if (!record(value) || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value.head) || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value.base) || !/^[a-f0-9]{64}$/.test(value.fingerprint) || typeof value.dirty !== 'boolean') fail('INVALID_SOURCE_BINDING');
}
function validateResults(report) {
  if (!record(report) || !['junit','tap'].includes(report.format) || !Array.isArray(report.tests) || report.tests.length > 10000 || !Array.isArray(report.errors) || report.errors.length > 1000 || report.errors.some(e => !text(e))) fail('INVALID_RESULTS');
  for (const test of report.tests) {
    if (!record(test) || !text(test.id) || !test.id || !text(test.name) || !['passed','failed','errored','skipped','not_run','unknown'].includes(test.status)) fail('INVALID_RESULTS');
  }
  if (new Set(report.tests.map(t => t.id)).size !== report.tests.length && !report.errors.includes('duplicate_test_id') && !report.errors.includes('redacted_identity_collision')) fail('DUPLICATE_RESULTS');
  const derived = summarize(report.tests,report.errors);
  if (canonical(derived.counts) !== canonical(report.counts) || derived.status !== report.status) fail('RESULT_SUMMARY_MISMATCH');
}
export function inspectEvidence(directory) {
  const out = path.resolve(directory);
  if (!lstatSync(out).isDirectory() || realpathSync(out) !== out) fail('INVALID_EVIDENCE_DIRECTORY');
  const manifest = readJson(path.join(out,'evidence.json'));
  if (!record(manifest) || manifest.schemaVersion !== 1 || !['executed','imported'].includes(manifest.origin) || !record(manifest.source) || !Array.isArray(manifest.artifacts) || !Array.isArray(manifest.requirements)) fail('INVALID_MANIFEST');
  if (!record(manifest.runtime) || !text(manifest.runtime.node) || !manifest.runtime.node || !text(manifest.runtime.platform) || !manifest.runtime.platform || !text(manifest.runtime.arch) || !manifest.runtime.arch) fail('INVALID_RUNTIME');
  const binding = manifest.origin === 'executed' ? 'observed_before_and_after_execution' : 'observed_at_import_not_test_execution';
  if (manifest.source.binding !== binding) fail('INVALID_SOURCE_BINDING');
  validateSnapshot(manifest.source.before);
  if (manifest.source.after !== null) validateSnapshot(manifest.source.after);
  if (!Array.isArray(manifest.source.errors) || manifest.source.errors.some(e => !text(e))) fail('INVALID_SOURCE_BINDING');
  if (manifest.origin === 'executed' && (!record(manifest.execution) || !record(manifest.command) || !text(manifest.command.id) || !/^[a-f0-9]{64}$/.test(manifest.command.fingerprint))) fail('INVALID_EXECUTION');
  if (manifest.origin === 'executed' && (!['completed','timed_out','interrupted','output_limit','spawn_error'].includes(manifest.execution.state) || (manifest.execution.exitCode !== null && !Number.isInteger(manifest.execution.exitCode)))) fail('INVALID_EXECUTION');
  if (manifest.origin === 'imported' && (manifest.execution !== null || manifest.command !== null)) fail('INVALID_IMPORT');
  const expected = manifest.origin === 'executed' ? ['results.json','stderr.txt','stdout.txt'] : ['results.json'];
  if (canonical(manifest.artifacts.map(a => a.path).sort()) !== canonical(expected)) fail('INVALID_ARTIFACT_SET');
  if (!validateManifest(manifest)) fail('INVALID_MANIFEST_SCHEMA');
  for (const item of manifest.artifacts) {
    keys(item,['path','sha256','bytes'],'INVALID_ARTIFACT');
    if (!/^[a-f0-9]{64}$/.test(item.sha256) || !Number.isInteger(item.bytes) || item.bytes < 0) fail('INVALID_ARTIFACT');
    const data = regularFile(path.join(out,item.path),4*1024*1024);
    if (data.length !== item.bytes || sha256(data) !== item.sha256) fail('ARTIFACT_CHANGED');
  }
  const report = readJson(path.join(out,'results.json'),4*1024*1024);
  validateResults(report);
  if (!record(manifest.report) || manifest.report.format !== report.format || manifest.report.inputSha256 !== report.inputSha256) fail('REPORT_BINDING_MISMATCH');
  return { manifest,report };
}
export function evaluateRequirements(requirements, tests, commandId) {
  const lookup = new Map(tests.map(t => [t.id,t]));
  return requirements.map(r => {
    if (!record(r) || !text(r.id) || !Array.isArray(r.tests) || !r.tests.length || r.tests.some(t => !text(t)) || (r.allowed !== undefined && (!Array.isArray(r.allowed) || r.allowed.some(s => !['passed','skipped'].includes(s))))) fail('INVALID_REQUIREMENTS');
    const results = r.tests.map(id => ({ id,status:r.command !== commandId ? 'not_run' : lookup.get(id)?.status ?? 'not_run' }));
    return { id:r.id,status:results.every(t => (r.allowed ?? ['passed']).includes(t.status)) ? 'passed' : 'incomplete',tests:results };
  });
}
export function verifyEvidence(directory,{ repo='.',head,allowImported=false,allowSkipped=false,config }={}) {
  const { manifest,report } = inspectEvidence(directory), issues = [];
  const before = manifest.source.before, after = manifest.source.after;
  if (manifest.origin === 'imported' && !allowImported) issues.push('IMPORTED_NOT_EXECUTED');
  if (manifest.source.errors.length || !after || before.fingerprint !== after.fingerprint || before.head !== after.head) issues.push('SOURCE_CHANGED_DURING_RUN');
  if (head && before.head !== head) issues.push('UNEXPECTED_HEAD');
  const current = snapshot(repo,before.base);
  if (current.head !== before.head) issues.push('STALE_HEAD');
  if (current.fingerprint !== before.fingerprint) issues.push('STALE_WORKTREE');
  if (manifest.origin === 'executed') {
    if (manifest.execution.state !== 'completed') issues.push(`EXECUTION_${String(manifest.execution.state).toUpperCase()}`);
    if (manifest.execution.exitCode !== 0) issues.push('COMMAND_NOT_SUCCESSFUL');
  }
  if (report.errors.length || report.counts.unknown) issues.push('UNKNOWN_RESULTS');
  if (report.counts.failed || report.counts.errored) issues.push('FAILED_TESTS');
  if (!report.tests.length) issues.push('NO_TESTS');
  if (report.counts.not_run) issues.push('NOT_RUN_TESTS');
  if (report.counts.skipped && !allowSkipped) issues.push('SKIPPED_TESTS');
  let required = manifest.requirements;
  if (config) required = validateConfig(config).requirements;
  const requirements = evaluateRequirements(required,report.tests,manifest.command?.id);
  if (requirements.some(r => r.status !== 'passed')) issues.push('UNMET_REQUIREMENTS');
  return { status:issues.length ? 'not_accepted' : 'accepted', origin:manifest.origin, sourceBinding:manifest.source.binding, issues, counts:report.counts, requirements, head:before.head,dirty:before.dirty,limitations:manifest.limitations };
}
export function compareEvidence(redDirectory,greenDirectory,{ testId,reason }={}) {
  if (!text(testId) || !testId || !text(reason) || !reason.trim()) fail('COMPARISON_REASON_REQUIRED');
  const red = inspectEvidence(redDirectory), green = inspectEvidence(greenDirectory), issues = [];
  for (const [label,item] of [['red',red],['green',green]]) {
    const m = item.manifest;
    if (m.origin !== 'executed' || m.execution?.state !== 'completed') issues.push(`${label}_not_completed_execution`);
    if (!m.source.after || m.source.before.fingerprint !== m.source.after.fingerprint || m.source.before.head !== m.source.after.head || m.source.errors.length) issues.push(`${label}_unstable_source`);
    if (item.report.errors.length) issues.push(`${label}_invalid_report`);
  }
  const r = red.report.tests.find(t => t.id === testId), g = green.report.tests.find(t => t.id === testId);
  if (r?.status !== 'failed' || red.report.status !== 'failed' || !Number.isInteger(red.manifest.execution?.exitCode) || red.manifest.execution.exitCode === 0) issues.push('red_not_expected_failure');
  if (g?.status !== 'passed' || green.manifest.execution?.exitCode !== 0 || green.report.status !== 'passed') issues.push('green_not_successful');
  if (red.manifest.command?.fingerprint !== green.manifest.command?.fingerprint) issues.push('different_command');
  if (canonical(red.manifest.runtime) !== canonical(green.manifest.runtime)) issues.push('different_runtime');
  if (red.manifest.source.before.head === green.manifest.source.before.head && red.manifest.source.before.fingerprint === green.manifest.source.before.fingerprint) issues.push('same_source_snapshot');
  return { status:issues.length ? 'not_supported' : 'supported',testId,reason:redact(reason),failureCause:'user_asserted_not_inferred',issues,redHead:red.manifest.source.before.head,greenHead:green.manifest.source.before.head,limitations:['A failing assertion and a supplied explanation do not automatically prove the root cause.','Evidence manifests are editable; this is not adversarial attestation.'] };
}
export function markdownReport(assessment) {
  const escape = v => String(v).replace(/[\r\n]/g, ' ').replace(/[\\\[\]()!*_~#+.\-]/g, '\\$&')
    .replace(/[&<>|`]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '|':'&#124;', '`':'&#96;'}[c]));
  const rows = Object.entries(assessment.counts).map(([s,n]) => `| ${s} | ${n} |`).join('\n');
  return `# Test evidence\n\nStatus: **${assessment.status}**\n\nOrigin: **${assessment.origin}**\n\nSource binding: ${escape(assessment.sourceBinding)}\n\nHead: ${escape(assessment.head)}${assessment.dirty ? ' (dirty working tree)' : ''}\n\n| Result | Count |\n| --- | ---: |\n${rows}\n\n## Findings\n\n${assessment.issues.length ? assessment.issues.map(i => `- ${escape(i)}`).join('\n') : '- No policy failures in the inspected evidence.'}\n\n## Requirements\n\n${assessment.requirements.length ? assessment.requirements.map(r => `- ${escape(r.id)}: ${r.status}` + (r.tests ?? []).map(t => `\n  - ${escape(t.id)}: ${escape(t.status)}`).join('')).join('\n') : '- No explicit requirements were configured.'}\n\n## Limits\n\n${(assessment.limitations ?? []).map(l => `- ${escape(l)}`).join('\n')}\n`;
}
