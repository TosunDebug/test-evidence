import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fail, redact } from './util.js';

export function safeEnvironment() {
  const result = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(PATH|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|PATHEXT|LANG|LC_ALL|TZ)$/i.test(key)) result[key] = value;
  }
  result.CI = 'true'; result.NO_COLOR = '1';
  return result;
}
export function redactArgv(args) {
  let sensitive = false;
  return args.map(arg => {
    const value = sensitive ? '[REDACTED]' : redact(arg);
    sensitive = /^--?(?:password|passwd|secret|token|api[-_]?key|authorization)$/i.test(arg);
    return value;
  });
}
export async function execute(command, repo, signal) {
  const executable = command.executable === 'node' ? process.execPath : command.executable;
  if (process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(executable)) fail('BATCH_EXECUTABLE_UNSUPPORTED', 'Use a native executable or node with the script path.');
  if (!existsSync(executable)) fail('EXECUTABLE_NOT_FOUND');
  const startedAt = new Date().toISOString();
  const started = performance.now();
  const limit = command.maxOutputBytes ?? 1024*1024;
  return await new Promise(resolve => {
    const streams = { stdout:[], stderr:[] };
    let total = 0, state = 'completed', settled = false, cleanup = 'not_needed', safetyTimer;
    const child = spawn(executable, command.args, { cwd:repo, env:safeEnvironment(), shell:false, detached:process.platform !== 'win32', windowsHide:true, stdio:['ignore','pipe','pipe'] });
    function terminate(reason) {
      if (settled || state !== 'completed') return;
      state = reason; cleanup = 'requested';
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        try {
          if (process.platform === 'win32') {
            const system = process.env.SystemRoot || process.env.SYSTEMROOT;
            const result = spawnSync(path.join(system || 'C:\\Windows','System32','taskkill.exe'), ['/PID',String(child.pid),'/T','/F'], { windowsHide:true, stdio:'ignore', timeout:5000 });
            if (result.status !== 0) child.kill('SIGKILL');
          } else process.kill(-child.pid, 'SIGKILL');
        } catch { try { child.kill('SIGKILL'); } catch { /* The child may already have exited. */ } }
      }
      safetyTimer = setTimeout(() => {
        child.stdout?.destroy(); child.stderr?.destroy();
        finish(null, null, 'close_not_observed');
      }, 5500);
    }
    const timer = setTimeout(() => terminate('timed_out'), command.timeoutMs ?? 60000);
    const abort = () => terminate('interrupted');
    signal?.addEventListener('abort', abort, { once:true });
    function finish(exitCode, exitSignal, observed = 'child_close_observed') {
      if (settled) return;
      settled = true; clearTimeout(timer); clearTimeout(safetyTimer); signal?.removeEventListener('abort', abort);
      if (cleanup !== 'not_needed') cleanup = observed;
      resolve({ startedAt, endedAt:new Date().toISOString(), durationMs:Math.round(performance.now()-started), state, exitCode, signal:exitSignal, cleanup, capturedBytes:total,
        stdout:Buffer.concat(streams.stdout).toString('utf8'), stderr:Buffer.concat(streams.stderr).toString('utf8') });
    }
    for (const key of ['stdout','stderr']) child[key].on('data', chunk => {
      const available = Math.max(0, limit-total);
      const part = chunk.subarray(0, available);
      streams[key].push(part); total += part.length;
      if (chunk.length > available) terminate('output_limit');
    });
    child.on('error', () => { state = 'spawn_error'; finish(null,null); });
    child.on('close', (code, sig) => finish(code,sig));
    if (signal?.aborted) abort();
  });
}
