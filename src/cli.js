#!/usr/bin/env node
import { runEvidence,importEvidence,verifyEvidence,compareEvidence,markdownReport,loadConfig } from './index.js';
import { packageVersion } from './package-version.js';
import { fail,EvidenceError } from './util.js';

const usage = `test-evidence ${packageVersion}\n\nrun COMMAND --config FILE --out DIR --allow-run [--repo DIR] [--base REF]\nimport --input FILE --format tap|junit --out DIR [--repo DIR] [--base REF]\nverify DIR [--repo DIR] [--head SHA] [--config FILE] [--allow-imported] [--allow-skipped]\nreport DIR [the same verification options] [--format json|markdown]\ncompare RED_DIR GREEN_DIR --test TEST_ID --reason TEXT\n\nEvidence output must be outside the source repository. Commands must be trusted.\n`;
function parse(args) {
  const options = {}, positional = [];
  const booleans = new Set(['allow-run','allow-imported','allow-skipped']);
  const names = new Set(['config','out','repo','base','input','format','head','test','reason',...booleans]);
  for (let i=0;i<args.length;i++) {
    const arg = args[i];
    if (!arg.startsWith('--')) { positional.push(arg); continue; }
    const key = arg.slice(2);
    if (!names.has(key) || Object.hasOwn(options,key)) fail('INVALID_OPTION');
    if (booleans.has(key)) options[key] = true;
    else { const value = args[++i]; if (value === undefined || value.startsWith('--')) fail('MISSING_OPTION_VALUE'); options[key] = value; }
  }
  return { options,positional };
}
function shape(options,allowed,positional,count) {
  if (Object.keys(options).some(k => !allowed.includes(k)) || positional.length !== count) fail('INVALID_ARGUMENTS');
}
async function main(argv) {
  if (!argv.length || argv[0] === '--help' || argv[0] === 'help') { process.stdout.write(usage); return 0; }
  if (argv[0] === '--version') { process.stdout.write(`${packageVersion}\n`); return 0; }
  const command = argv[0], { options:o,positional:p } = parse(argv.slice(1));
  const common = { repo:o.repo ?? '.',base:o.base ?? 'HEAD' };
  let result;
  if (command === 'run') {
    shape(o,['repo','base','config','out','allow-run'],p,1);
    if (!o.config || !o.out) fail('MISSING_REQUIRED_OPTION');
    const controller = new AbortController();
    const interrupt = () => controller.abort();
    process.once('SIGINT',interrupt); process.once('SIGTERM',interrupt);
    try { result = await runEvidence({ ...common,config:o.config,command:p[0],out:o.out,allowRun:o['allow-run'] === true,signal:controller.signal }); }
    finally { process.removeListener('SIGINT',interrupt); process.removeListener('SIGTERM',interrupt); }
    const assessment = verifyEvidence(result.directory,{ repo:common.repo });
    process.stdout.write(`${JSON.stringify(assessment,null,2)}\n`);
    return result.manifest.execution.state === 'interrupted' ? 130 : assessment.status === 'accepted' ? 0 : 1;
  }
  if (command === 'import') {
    shape(o,['repo','base','input','format','out'],p,0);
    if (!o.input || !o.format || !o.out) fail('MISSING_REQUIRED_OPTION');
    result = importEvidence({ ...common,input:o.input,format:o.format,out:o.out });
    process.stdout.write(`${JSON.stringify({ origin:'imported',reportStatus:result.report.status,counts:result.report.counts,executionObserved:false },null,2)}\n`);
    return ['unknown','failed','not_run'].includes(result.report.status) ? 1 : 0;
  }
  if (command === 'verify' || command === 'report') {
    shape(o,['repo','head','config','allow-imported','allow-skipped',...(command === 'report' ? ['format'] : [])],p,1);
    if (command === 'report' && o.format && !['json','markdown'].includes(o.format)) fail('INVALID_FORMAT');
    result = verifyEvidence(p[0],{ repo:common.repo,head:o.head,allowImported:o['allow-imported'] === true,allowSkipped:o['allow-skipped'] === true,config:o.config ? loadConfig(o.config).config : undefined });
    process.stdout.write(command === 'report' && o.format === 'markdown' ? markdownReport(result) : `${JSON.stringify(result,null,2)}\n`);
    return result.status === 'accepted' ? 0 : 1;
  }
  if (command === 'compare') {
    shape(o,['test','reason'],p,2);
    result = compareEvidence(p[0],p[1],{ testId:o.test,reason:o.reason });
    process.stdout.write(`${JSON.stringify(result,null,2)}\n`);
    return result.status === 'supported' ? 0 : 1;
  }
  fail('UNKNOWN_COMMAND');
}
try { process.exitCode = await main(process.argv.slice(2)); }
catch (e) {
  const code = typeof e?.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(e.code) ? e.code : 'OPERATION_FAILED';
  const message = e instanceof EvidenceError ? e.message : 'The operation could not be completed. No success is claimed.';
  process.stderr.write(`${JSON.stringify({ error:code,message })}\n`); process.exitCode = 2;
}
