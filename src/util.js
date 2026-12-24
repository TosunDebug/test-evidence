import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const MAX_BYTES = 2 * 1024 * 1024;
export class EvidenceError extends Error {
  constructor(code, message = code) { super(message); this.name = 'EvidenceError'; this.code = code; }
}
export function fail(code, message) { throw new EvidenceError(code, message); }
export function sha256(data) { return createHash('sha256').update(data).digest('hex'); }
export function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}
export function inside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}
export function regularFile(file, limit = MAX_BYTES) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink()) fail('NOT_REGULAR_FILE');
  if (stat.size > limit) fail('FILE_TOO_LARGE');
  const data = readFileSync(file);
  if (data.length > limit) fail('FILE_TOO_LARGE');
  return data;
}
export function readJson(file, limit = MAX_BYTES) {
  try { return JSON.parse(regularFile(file, limit).toString('utf8')); }
  catch (e) { if (e instanceof EvidenceError) throw e; fail('INVALID_JSON'); }
}
export function record(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
export function keys(value, allowed, code = 'INVALID_CONFIG') {
  if (!record(value) || Object.keys(value).some(k => !allowed.includes(k))) fail(code);
}
export function text(value, max = 4096) { return typeof value === 'string' && value.length <= max && !value.includes('\0'); }
export function redact(value) {
  return String(value)
    .replace(/(-----BEGIN [A-Z ]*PRIVATE KEY-----)[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----)/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|npm_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_-]{16,})\b/g, '[REDACTED_TOKEN]')
    .replace(/\b(Bearer\s+)[^\s"'<>]+/gi, '$1[REDACTED]')
    .replace(/((?:password|passwd|secret|token|api[-_]?key|authorization)\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1[REDACTED]')
    .replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1[REDACTED]@');
}
export function redactValue(value) {
  if (typeof value === 'string') return redact(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (record(value)) return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, redactValue(v)]));
  return value;
}
export function createOutput(out, repo) {
  const absolute = path.resolve(out);
  if (inside(repo, absolute)) fail('OUTPUT_INSIDE_REPOSITORY', 'Store evidence outside the source repository.');
  let cursor = path.parse(absolute).root, existing = cursor;
  for (const part of absolute.slice(cursor.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    try {
      if (lstatSync(cursor).isSymbolicLink()) fail('SYMLINK_OUTPUT');
      existing = cursor;
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  // Git can expand Windows short names that lexical paths retain. Resolve the
  // existing ancestor before projecting missing directories, without creating them.
  const physicalOutput = path.join(realpathSync.native(existing), path.relative(existing, absolute));
  if (inside(realpathSync.native(repo), physicalOutput)) fail('OUTPUT_INSIDE_REPOSITORY', 'Store evidence outside the source repository.');
  mkdirSync(path.dirname(absolute), { recursive: true });
  if (realpathSync(path.dirname(absolute)) !== path.dirname(absolute)) fail('SYMLINK_OUTPUT');
  mkdirSync(absolute); // No overwrite or reuse of an existing evidence directory.
  return absolute;
}
export function writeJson(file, value) { writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 }); }
