import { mkdtempSync,mkdirSync,writeFileSync,rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

export function fixture(t,{ script,requirements=[] }={}) {
  const parent=mkdtempSync(path.join(os.tmpdir(),'test-evidence-test-'));
  const repo=path.join(parent,'repo'); mkdirSync(repo);
  t.after(()=>rmSync(parent,{recursive:true,force:true}));
  const git=args=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:true});
  git(['init','--initial-branch=main']);
  const content=script ?? "process.stdout.write('TAP version 13\\nok 1 - works\\n1..1\\n');\n";
  writeFileSync(path.join(repo,'check.cjs'),content);
  writeFileSync(path.join(repo,'.gitignore'),'ignored.txt\nnode_modules/\n');
  const config={ version:1,commands:{ unit:{executable:'node',args:['check.cjs'],format:'tap',timeoutMs:5000} },requirements };
  const configPath=path.join(repo,'evidence.config.json');
  writeFileSync(configPath,JSON.stringify(config,null,2));
  git(['add','.']);
  git(['-c','user.name=Synthetic Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-m','Synthetic baseline']);
  let n=0;
  return { parent,repo,git,config,configPath,out:()=>path.join(parent,`evidence-${++n}`),write:(name,body)=>writeFileSync(path.join(repo,name),body) };
}
