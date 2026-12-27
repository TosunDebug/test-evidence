import { readdirSync,readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root=process.cwd();
const files=[];
function walk(dir) { for(const e of readdirSync(dir,{withFileTypes:true})) { const p=path.join(dir,e.name); if(e.isDirectory())walk(p);else if(e.name.endsWith('.js'))files.push(p); } }
for(const dir of ['src','test','scripts','examples'])walk(path.join(root,dir));
for(const file of files) {
  const p=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
  if(p.status!==0){process.stderr.write(p.stderr);process.exit(1);}
}
const pkg=JSON.parse(readFileSync('package.json','utf8'));
const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
if (typeof pkg.version !== 'string' || pkg.version !== lock.version || pkg.version !== lock.packages[''].version ||
    pkg.bin['test-evidence'] !== 'src/cli.js') {
  throw new Error('Package metadata mismatch');
}
process.stdout.write(`Syntax and package contract checked: ${files.length} JavaScript files.\n`);
