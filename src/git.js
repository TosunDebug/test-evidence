import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { canonical, fail, sha256, inside } from './util.js';

export function decodeGitOutput(bytes) {
  try { return new TextDecoder('utf-8', { fatal:true, ignoreBOM:true }).decode(bytes); }
  catch { fail('UNSUPPORTED_GIT_ENCODING', 'Git output is not valid UTF-8; this source cannot be bound reliably.'); }
}
function git(repo, args) {
  let output;
  try { output = execFileSync('git', ['-C', repo, ...args], { timeout:30000, maxBuffer:16*1024*1024, windowsHide:true, stdio:['ignore','pipe','pipe'] }); }
  catch { fail('GIT_COMMAND_FAILED', 'Git metadata could not be read; use a repository with an initial commit.'); }
  return decodeGitOutput(output);
}
export function repositoryRoot(repo) { return realpathSync(git(path.resolve(repo), ['rev-parse','--show-toplevel']).trim()); }
export function snapshot(repo, base = 'HEAD') {
  repo = repositoryRoot(repo);
  const head = git(repo, ['rev-parse','--verify','HEAD^{commit}']).trim();
  const baseSha = git(repo, ['rev-parse','--verify','--end-of-options',`${base}^{commit}`]).trim();
  const tree = git(repo, ['rev-parse','HEAD^{tree}']).trim();
  const tracked = git(repo, ['ls-files','--cached','-z']).split('\0').filter(Boolean);
  const untracked = git(repo, ['ls-files','--others','--exclude-standard','-z']).split('\0').filter(Boolean);
  const files = [...new Set([...tracked, ...untracked])].sort();
  if (files.length > 50000) fail('SOURCE_FILE_LIMIT');
  let bytes = 0;
  const rows = [];
  for (const name of files) {
    const absolute = path.resolve(repo, name);
    if (!inside(repo, absolute)) fail('SOURCE_PATH_ESCAPE');
    let stat;
    try { stat = lstatSync(absolute); }
    catch (e) { if (e.code === 'ENOENT') { rows.push([name, 'deleted']); continue; } throw e; }
    if (!stat.isFile() || stat.isSymbolicLink()) fail('UNSUPPORTED_SOURCE_ENTRY', 'Symlinks and submodules need an explicit future binding strategy.');
    if (realpathSync(absolute) !== absolute) fail('SOURCE_PATH_ESCAPE');
    bytes += stat.size;
    if (bytes > 128*1024*1024 || stat.size > 32*1024*1024) fail('SOURCE_BYTE_LIMIT');
    const data = readFileSync(absolute);
    rows.push([name, stat.mode & 0o111, sha256(data)]);
  }
  const status = git(repo, ['status','--porcelain=v1','-z','--untracked-files=all']);
  const changedFiles = git(repo, ['diff','--name-only','-z',baseSha,head,'--']).split('\0').filter(Boolean).sort();
  return { head, base:baseSha, tree, dirty:status.length > 0, fingerprint:sha256(canonical(rows)), fileCount:rows.length, bytes, changedFiles, scope:'tracked and non-ignored untracked regular files; ignored files and dependency contents excluded' };
}
