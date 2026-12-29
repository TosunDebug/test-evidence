import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync,readFileSync,writeFileSync,mkdirSync,symlinkSync,existsSync,realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.js';
import { createOutput } from '../src/util.js';
import { runEvidence,importEvidence,verifyEvidence,inspectEvidence,snapshot,compareEvidence,validateConfig,redact,markdownReport } from '../src/index.js';

const { version: packageVersion } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const run=(f,more={})=>runEvidence({repo:f.repo,config:f.configPath,command:'unit',out:f.out(),allowRun:true,...more});
test('completed command is bound to the actual source and exact requirement', async t=>{
  const f=fixture(t,{requirements:[{id:'REQ-1',command:'unit',tests:['tap:works']}]});
  const r=await run(f), v=verifyEvidence(r.directory,{repo:f.repo});
  assert.equal(v.status,'accepted'); assert.equal(v.origin,'executed'); assert.equal(v.requirements[0].status,'passed'); assert.equal(v.dirty,false);
  const manifest = inspectEvidence(r.directory).manifest;
  assert.equal(manifest.execution.exitCode, 0);
  assert.equal(manifest.tool.version, packageVersion);
});
test('running requires explicit permission and a configured command', async t=>{
  const f=fixture(t); await assert.rejects(run(f,{allowRun:false}),{code:'RUN_NOT_AUTHORIZED'}); await assert.rejects(run(f,{command:'missing'}),{code:'COMMAND_NOT_ALLOWED'});
});
test('no output evidence may be created inside the repository', async t=>{ const f=fixture(t); await assert.rejects(run(f,{out:path.join(f.repo,'evidence')}),{code:'OUTPUT_INSIDE_REPOSITORY'}); });
test('native directory aliases are rejected before any output parent is created', t=>{
  const f=fixture(t), alias=path.join(f.parent,'alternate-repository-name');
  mkdirSync(alias);
  const native=realpathSync.native;
  // Replay native Windows short-name expansion without requiring a volume setting.
  t.mock.method(realpathSync,'native',(value,...args)=>path.resolve(String(value))===alias ? native(f.repo) : native(value,...args));
  for(const out of [alias,path.join(alias,'evidence'),path.join(alias,'new','nested','evidence')]) {
    assert.throws(()=>createOutput(out,f.repo),{code:'OUTPUT_INSIDE_REPOSITORY'});
  }
  assert.equal(existsSync(path.join(alias,'evidence')),false);
  assert.equal(existsSync(path.join(alias,'new')),false);
});
test('native repository paths reject output before creating missing ancestors', t=>{
  const f=fixture(t), repoAlias=process.platform==='win32' ? path.toNamespacedPath(f.repo) : f.repo;
  const out=path.join(repoAlias,'new','nested','evidence');
  assert.throws(()=>createOutput(out,f.repo),{code:'OUTPUT_INSIDE_REPOSITORY'});
  assert.equal(existsSync(path.join(f.repo,'new')),false);
});
test('a same-prefix sibling remains a valid external output location', t=>{
  const f=fixture(t), out=path.join(f.repo+'-evidence','new','evidence');
  assert.equal(createOutput(out,f.repo),path.resolve(out));
  assert.equal(existsSync(out),true);
});
test('existing evidence directories are preserved', async t=>{ const f=fixture(t); const out=f.out(); mkdirSync(out); writeFileSync(path.join(out,'keep'),'fixture'); await assert.rejects(run(f,{out}),{code:'EEXIST'}); assert.equal(readFileSync(path.join(out,'keep'),'utf8'),'fixture'); });
test('nonzero exit cannot become successful evidence', async t=>{ const f=fixture(t,{script:"process.stdout.write('TAP version 13\\nok 1 - works\\n1..1\\n'); process.exitCode=7;"}); const r=await run(f); assert.ok(verifyEvidence(r.directory,{repo:f.repo}).issues.includes('COMMAND_NOT_SUCCESSFUL')); });
test('no tests is rejected even after exit zero', async t=>{ const f=fixture(t,{script:"process.stdout.write('TAP version 13\\n1..0\\n');"}); const r=await run(f); assert.ok(verifyEvidence(r.directory,{repo:f.repo}).issues.includes('NO_TESTS')); });
test('missing expected identity is not_run', async t=>{ const f=fixture(t,{requirements:[{id:'REQ-1',command:'unit',tests:['tap:absent']}]}); const r=await run(f); const v=verifyEvidence(r.directory,{repo:f.repo}); assert.equal(v.requirements[0].tests[0].status,'not_run'); assert.ok(v.issues.includes('UNMET_REQUIREMENTS')); });
test('a skipped assertion needs explicit skip acceptance', async t=>{ const f=fixture(t,{script:"process.stdout.write('TAP version 13\\nok 1 - works # SKIP disabled\\n1..1\\n');"}); const r=await run(f); assert.equal(verifyEvidence(r.directory,{repo:f.repo}).status,'not_accepted'); assert.equal(verifyEvidence(r.directory,{repo:f.repo,allowSkipped:true}).status,'accepted'); });
test('dirty evidence binds the actual uncommitted content', async t=>{ const f=fixture(t); f.write('pending.txt','first'); const r=await run(f); assert.equal(verifyEvidence(r.directory,{repo:f.repo}).dirty,true); f.write('pending.txt','second'); assert.ok(verifyEvidence(r.directory,{repo:f.repo}).issues.includes('STALE_WORKTREE')); });
test('an added untracked file invalidates old evidence', async t=>{ const f=fixture(t); const r=await run(f); f.write('extra.txt','new'); assert.ok(verifyEvidence(r.directory,{repo:f.repo}).issues.includes('STALE_WORKTREE')); });
test('commit changes and explicit expected SHA are independently checked', async t=>{ const f=fixture(t); const r=await run(f); f.git(['-c','user.name=Synthetic Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','--allow-empty','-m','Next fixture commit']); const v=verifyEvidence(r.directory,{repo:f.repo,head:'a'.repeat(40)}); assert.ok(v.issues.includes('STALE_HEAD')); assert.ok(v.issues.includes('UNEXPECTED_HEAD')); });
test('source mutation during execution cannot pass', async t=>{ const f=fixture(t,{script:"require('node:fs').writeFileSync('new.txt','changed'); process.stdout.write('TAP version 13\\nok 1 - works\\n1..1\\n');"}); const r=await run(f); assert.ok(verifyEvidence(r.directory,{repo:f.repo}).issues.includes('SOURCE_CHANGED_DURING_RUN')); });
test('ignored content is outside the declared fingerprint', t=>{ const f=fixture(t); const a=snapshot(f.repo); f.write('ignored.txt','outside scope'); const b=snapshot(f.repo); assert.equal(a.fingerprint,b.fingerprint); assert.match(a.scope,/ignored/); });
test('timeout records real failure and observes direct child close', async t=>{ const f=fixture(t,{script:'setInterval(()=>{},1000);'}); f.config.commands.unit.timeoutMs=100; f.write('evidence.config.json',JSON.stringify(f.config)); const r=await run(f); assert.equal(r.manifest.execution.state,'timed_out'); assert.equal(r.manifest.execution.cleanup,'child_close_observed'); assert.equal(verifyEvidence(r.directory,{repo:f.repo}).status,'not_accepted'); });
test('pre-aborted signal is not successful execution', async t=>{ const f=fixture(t,{script:'setInterval(()=>{},1000);'}); const c=new AbortController(); c.abort(); const r=await run(f,{signal:c.signal}); assert.equal(r.manifest.execution.state,'interrupted'); assert.equal(verifyEvidence(r.directory,{repo:f.repo}).status,'not_accepted'); });
test('output limit is enforced before storing raw oversized logs', async t=>{ const f=fixture(t,{script:"process.stdout.write('x'.repeat(100000)); setInterval(()=>{},1000);"}); f.config.commands.unit.maxOutputBytes=1024; f.write('evidence.config.json',JSON.stringify(f.config)); const r=await run(f); assert.equal(r.manifest.execution.state,'output_limit'); assert.ok(r.manifest.execution.capturedBytes<=1024); assert.equal(verifyEvidence(r.directory,{repo:f.repo}).status,'not_accepted'); });
test('parent secrets are excluded and known log secrets are redacted', async t=>{ process.env.TEST_EVIDENCE_SYNTHETIC_SECRET='parent-only'; t.after(()=>delete process.env.TEST_EVIDENCE_SYNTHETIC_SECRET); const f=fixture(t,{script:"if(process.env.TEST_EVIDENCE_SYNTHETIC_SECRET) process.exitCode=2; process.stdout.write('TAP version 13\\n# token=synthetic-secret\\nok 1 - works\\n1..1\\n');"}); const r=await run(f); assert.equal(r.manifest.execution.exitCode,0); const log=readFileSync(path.join(r.directory,'stdout.txt'),'utf8'); assert.ok(!log.includes('synthetic-secret')); assert.match(log,/REDACTED/); });
test('shell metacharacters stay literal argv', async t=>{ const f=fixture(t,{script:"const assert=require('node:assert/strict'); assert.equal(process.argv[2],'$(echo untouched); echo unchanged'); process.stdout.write('TAP version 13\\nok 1 - literal\\n1..1\\n');"}); f.config.commands.unit.args.push('$(echo untouched); echo unchanged'); f.write('evidence.config.json',JSON.stringify(f.config)); const r=await run(f); assert.equal(verifyEvidence(r.directory,{repo:f.repo}).status,'accepted'); });
test('imported reports remain imported and fail execution-required default', t=>{ const f=fixture(t); const file=path.join(f.parent,'input.xml'); writeFileSync(file,'<testsuite><testcase name="works"/></testsuite>'); const r=importEvidence({repo:f.repo,input:file,format:'junit',out:f.out()}); assert.equal(r.manifest.tool.version,packageVersion); const v=verifyEvidence(r.directory,{repo:f.repo}); assert.equal(v.origin,'imported'); assert.ok(v.issues.includes('IMPORTED_NOT_EXECUTED')); const permissive=verifyEvidence(r.directory,{repo:f.repo,allowImported:true}); assert.equal(permissive.status,'accepted'); assert.equal(permissive.sourceBinding,'observed_at_import_not_test_execution'); });
test('artifact byte modification is detected', async t=>{ const f=fixture(t); const r=await run(f); appendFileSync(path.join(r.directory,'stdout.txt'),'changed'); assert.throws(()=>inspectEvidence(r.directory),{code:'ARTIFACT_CHANGED'}); });
test('artifact traversal is rejected before any file read', async t=>{ const f=fixture(t); const r=await run(f); const m=JSON.parse(readFileSync(path.join(r.directory,'evidence.json'),'utf8')); m.artifacts[0].path='../outside'; writeFileSync(path.join(r.directory,'evidence.json'),JSON.stringify(m)); assert.throws(()=>inspectEvidence(r.directory),{code:'INVALID_ARTIFACT_SET'}); });
test('missing runtime metadata is invalid evidence', async t=>{ const f=fixture(t);const r=await run(f);const m=JSON.parse(readFileSync(path.join(r.directory,'evidence.json'),'utf8'));delete m.runtime;writeFileSync(path.join(r.directory,'evidence.json'),JSON.stringify(m));assert.throws(()=>inspectEvidence(r.directory),{code:'INVALID_RUNTIME'}); });
test('execution origin must retain the correct binding label', async t=>{ const f=fixture(t);const r=await run(f);const m=JSON.parse(readFileSync(path.join(r.directory,'evidence.json'),'utf8'));m.source.binding='observed_at_import_not_test_execution';writeFileSync(path.join(r.directory,'evidence.json'),JSON.stringify(m));assert.throws(()=>inspectEvidence(r.directory),{code:'INVALID_SOURCE_BINDING'}); });
test('versioned manifest schema rejects invalid metadata', async t=>{const f=fixture(t);const r=await run(f);const m=JSON.parse(readFileSync(path.join(r.directory,'evidence.json'),'utf8'));m.execution.durationMs=-1;writeFileSync(path.join(r.directory,'evidence.json'),JSON.stringify(m));assert.throws(()=>inspectEvidence(r.directory),{code:'INVALID_MANIFEST_SCHEMA'});});
test('symlinked output parent is rejected', async t=>{ const f=fixture(t); const target=path.join(f.parent,'target');mkdirSync(target); const link=path.join(f.parent,'link');symlinkSync(target,link,process.platform==='win32'?'junction':'dir'); await assert.rejects(run(f,{out:path.join(link,'evidence')}),{code:'SYMLINK_OUTPUT'}); });
test('red-green compares the same real test and command across changed source', async t=>{ const f=fixture(t,{script:"const answer=require('./answer.cjs'); process.stdout.write('TAP version 13\\n'+(answer===1?'ok':'not ok')+' 1 - invariant\\n1..1\\n'); process.exitCode=answer===1?0:1;"}); f.write('answer.cjs','module.exports=0;'); const red=await run(f); f.write('answer.cjs','module.exports=1;'); const green=await run(f); const c=compareEvidence(red.directory,green.directory,{testId:'tap:invariant',reason:'Synthetic expected value changed from 0 to 1.'}); assert.equal(c.status,'supported'); assert.equal(c.failureCause,'user_asserted_not_inferred'); assert.equal(compareEvidence(green.directory,green.directory,{testId:'tap:invariant',reason:'No source change'}).status,'not_supported'); });
test('malformed and permissive configs are rejected', ()=>{ for(const config of [{version:1,commands:{x:{executable:'sh',args:['echo ok'],format:'tap'}}},{version:1,commands:{x:{executable:'node',args:'--test',format:'tap'}}},{version:1,commands:{},unknown:true},{version:1,commands:{x:{executable:'node',args:[],format:'tap',timeoutMs:0}}}]) assert.throws(()=>validateConfig(config)); });
test('default redaction covers paired values and authorization', ()=>{ const r=redact('password="synthetic pass"\nAuthorization: Bearer fixture-token\nhttps://u:p@example.invalid/x'); assert.ok(!r.includes('synthetic pass'));assert.ok(!r.includes('fixture-token'));assert.ok(!r.includes('u:p@')); });
test('Markdown keeps untrusted text from becoming table or HTML markup', ()=>{ const r=markdownReport({status:'accepted',origin:'imported',sourceBinding:'x',head:'f'.repeat(40),dirty:false,counts:{passed:1},issues:['<script>|x'],requirements:[{id:'<img>|x',status:'passed'}],limitations:[]}); assert.ok(!r.includes('<script>'));assert.ok(!r.includes('<img>')); });
test('Markdown shows exact requirement tests and their observed statuses', () => {
  const report = markdownReport({status:'not_accepted',origin:'executed',sourceBinding:'x',head:'f'.repeat(40),dirty:false,counts:{passed:1,not_run:1},issues:['UNMET_REQUIREMENTS'],requirements:[{id:'REQ-1',status:'incomplete',tests:[{id:'tap:save',status:'passed'},{id:'tap:reload',status:'not_run'}]}],limitations:[]});
  assert.match(report, /tap:save.*passed/);
  assert.ok(report.includes('tap:reload: not\\_run'));
});
test('Markdown requirement test identity cannot create an active link', () => {
  const report = markdownReport({status:'not_accepted',origin:'executed',sourceBinding:'x',head:'f'.repeat(40),dirty:false,counts:{not_run:1},issues:[],requirements:[{id:'REQ-1',status:'incomplete',tests:[{id:'[name](https://example.invalid)',status:'not_run'}]}],limitations:[]});
  assert.ok(!report.includes('[name](https://example.invalid)'));
});
test('Markdown preserves distinct test identities without rendering HTML or links', () => {
  const names = ['tap:x<y', 'tap:x>y', 'tap:x|y', 'tap:x`y', 'tap:x&y', 'tap:&lt;img&gt;', 'tap:_important_', 'tap:[label](https://example.invalid)'];
  const report = markdownReport({status:'not_accepted',origin:'executed',sourceBinding:'x',head:'f'.repeat(40),dirty:false,counts:{not_run:1},issues:[],requirements:[{id:'REQ',status:'incomplete',tests:names.map(id=>({id,status:'not_run'}))}],limitations:[]});
  for (const expected of ['tap:x&lt;y', 'tap:x&gt;y', 'tap:x&#124;y', 'tap:x&#96;y', 'tap:x&amp;y', 'tap:&amp;lt;img&amp;gt;', 'tap:\\_important\\_', 'tap:\\[label\\]\\(https://example\\.invalid\\)']) assert.ok(report.includes(expected), expected);
  assert.ok(!report.includes('<img>'));
  assert.ok(!report.includes('[label](https://example.invalid)'));
});
test('CLI exposes proper failure exit codes', t=>{ const f=fixture(t); const cli=fileURLToPath(new URL('../src/cli.js',import.meta.url)); for(const args of [['unknown'],['run','unit','--config',f.configPath,'--out',f.out()],['verify','--wat']]){ const p=spawnSync(process.execPath,[cli,...args],{cwd:f.repo,encoding:'utf8'});assert.equal(p.status,2);assert.match(p.stderr,/error/); } const help=spawnSync(process.execPath,[cli,'--help'],{encoding:'utf8'});assert.equal(help.status,0);assert.match(help.stdout,/trusted/); });
