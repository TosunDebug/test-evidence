import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fixture } from './helpers.js';
import { decodeGitOutput, snapshot } from '../src/git.js';

test('Git output decoder preserves UTF-8 and rejects malformed bytes', () => {
  assert.equal(decodeGitOutput(Buffer.from('a/ö-file\0','utf8')), 'a/ö-file\0');
  assert.equal(decodeGitOutput(Buffer.from('\uFEFFfilename\0','utf8')), '\uFEFFfilename\0');
  assert.throws(() => decodeGitOutput(Buffer.from([0x61,0xff,0])), {code:'UNSUPPORTED_GIT_ENCODING'});
});
test('invalid Git filename bytes cannot become a falsely deleted path', { skip: process.platform === 'win32' }, t => {
  const f=fixture(t);
  const name=Buffer.concat([Buffer.from(f.repo+path.sep),Buffer.from([0x61,0xff,0x62])]);
  writeFileSync(name,'first');
  f.git(['add','--all']);
  assert.throws(()=>snapshot(f.repo),{code:'UNSUPPORTED_GIT_ENCODING'});
  writeFileSync(name,'second');
  assert.throws(()=>snapshot(f.repo),{code:'UNSUPPORTED_GIT_ENCODING'});
});
