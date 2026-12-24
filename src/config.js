import path from 'node:path';
import { fail, keys, readJson, record, text, regularFile, sha256 } from './util.js';

export function validateConfig(config) {
  keys(config, ['version','commands','requirements']);
  if (config.version !== 1 || !record(config.commands) || Object.keys(config.commands).length > 32) fail('INVALID_CONFIG');
  for (const [id, command] of Object.entries(config.commands)) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(id)) fail('INVALID_COMMAND_ID');
    keys(command, ['executable','args','format','timeoutMs','maxOutputBytes']);
    if (!text(command.executable) || (command.executable !== 'node' && !path.isAbsolute(command.executable))) fail('INVALID_EXECUTABLE', 'Use node or an absolute executable path; no shell command strings.');
    if (!Array.isArray(command.args) || command.args.length > 128 || command.args.some(a => !text(a))) fail('INVALID_ARGV');
    if (!['junit','tap'].includes(command.format)) fail('INVALID_FORMAT');
    if (command.timeoutMs !== undefined && (!Number.isInteger(command.timeoutMs) || command.timeoutMs < 100 || command.timeoutMs > 300000)) fail('INVALID_TIMEOUT');
    if (command.maxOutputBytes !== undefined && (!Number.isInteger(command.maxOutputBytes) || command.maxOutputBytes < 1024 || command.maxOutputBytes > 2*1024*1024)) fail('INVALID_OUTPUT_LIMIT');
  }
  const requirements = config.requirements ?? [];
  if (!Array.isArray(requirements) || requirements.length > 10000) fail('INVALID_REQUIREMENTS');
  const ids = new Set();
  for (const requirement of requirements) {
    keys(requirement, ['id','command','tests','allowed']);
    if (!text(requirement.id,128) || !requirement.id || ids.has(requirement.id)) fail('INVALID_REQUIREMENT_ID');
    ids.add(requirement.id);
    if (!Object.hasOwn(config.commands, requirement.command)) fail('UNKNOWN_REQUIREMENT_COMMAND');
    if (!Array.isArray(requirement.tests) || !requirement.tests.length || requirement.tests.length > 10000 || requirement.tests.some(id => !text(id) || !id) || new Set(requirement.tests).size !== requirement.tests.length) fail('INVALID_REQUIREMENT_TESTS');
    if (requirement.allowed !== undefined && (!Array.isArray(requirement.allowed) || !requirement.allowed.length || requirement.allowed.some(s => !['passed','skipped'].includes(s)))) fail('INVALID_ALLOWED_STATES');
  }
  return { ...config, requirements };
}
export function loadConfig(file) {
  const config = validateConfig(readJson(file));
  return { config, sha256:sha256(regularFile(file)) };
}
