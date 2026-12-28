import { spawn } from 'node:child_process';
import os from 'node:os';

/** The file itself is the problem. The message is shown to the artist, so it says what to do. Never retried. */
export class BadFile extends Error {}
/** The program hit our time limit. */
export class TookTooLong extends Error {}

const OUR_FAULT = /No space left on device|Cannot allocate memory|Permission denied|Read-only file system|Input\/output error|Too many open files|Resource temporarily unavailable|No such filter|Unknown encoder|Option not found/i;
/** The program tripped over the file. Unlike being killed from outside, that may well happen every time. */
const CRASHES = new Set(['SIGSEGV', 'SIGABRT', 'SIGBUS', 'SIGFPE', 'SIGILL']);
const CANNOT_START = new Set([126, 127]);
const KEEP = 32 * 1024;

/** A full disk, no memory, a program that isn't there: it passes, or we fix it, and has nothing to do with the file. */
export const systemTrouble = (e) => !e.crashed && Boolean(e.ourFault || e.syscall);

/**
 * Runs ffmpeg or ffprobe. The child gets no secrets from our environment, a lower CPU priority than the
 * web server, and is killed when the signal fires or the time is up.
 * onData(chunk) receives stdout; without it stdout is returned as text, refused past 1 MB.
 */
export function run(bin, args, { signal, timeoutMs, nice = 10, onData } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, LANG: 'C', AV_LOG_FORCE_NOCOLOR: '1' } });
    let out = '', err = '', stopWith = null;
    const stop = (why) => { stopWith ??= why; child.kill('SIGKILL'); };
    const onAbort = () => stop(signal.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => stop(new TookTooLong(`${bin} took longer than ${Math.round(timeoutMs / 1000)} s`)), timeoutMs);
    child.on('spawn', () => { try { os.setPriority(child.pid, nice); } catch { /* it has already ended */ } });
    child.stdout.on('data', (chunk) => {
      if (stopWith) return;
      try {
        if (onData) onData(chunk);
        else if ((out += chunk).length > 1024 * 1024) throw new BadFile("This file is put together in a way we can't read. Export it again as an MP4 and upload that.");
      } catch (e) { stop(e); }
    });
    child.stderr.on('data', (chunk) => { err = (err + chunk).slice(-KEEP); });
    child.on('error', (e) => { stopWith ??= e; if (!child.pid) finish(null, null); });
    child.on('close', finish);
    function finish(code, killedBy) {
      clearTimeout(timer); signal?.removeEventListener('abort', onAbort);
      if (stopWith) return reject(stopWith);
      if (code === 0) return resolve({ out, err });
      const e = new Error(`${bin} stopped (${killedBy || `code ${code}`}): ${err.slice(-600)}`);
      e.crashed = CRASHES.has(killedBy);
      e.ourFault = Boolean(killedBy) || CANNOT_START.has(code) || OUR_FAULT.test(err);
      reject(e);
    }
  });
}
