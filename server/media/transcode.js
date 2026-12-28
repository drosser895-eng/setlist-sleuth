import fs from 'node:fs/promises';
import path from 'node:path';
import { run, BadFile, TookTooLong } from './run.js';
import { hostileInput } from './probe.js';

/** Short side in pixels → highest video bit rate in kbit/s for a 16:9 picture. */
const LADDER = [[360, 800], [480, 1400], [720, 2800]];
const SEGMENT_SECONDS = 4;
/** ffmpeg's AAC encoder can turn drum hits into loud clicks unless its noise (pns) and shaping (tns) tricks are off. */
export const aac = (kbps) => ['-c:a', 'aac', '-b:a', `${kbps}k`, '-aac_pns', '0', '-aac_tns', '0', '-ac', '2'];
const even = (n) => Math.round(n / 2) * 2;

/** Never upscaled: a small video gets one quality at its own size. */
export function qualitiesFor({ width, height }) {
  const short = Math.min(width, height);
  const fit = LADDER.map(([q]) => q).filter((q) => q <= short);
  return fit.length ? fit : [Math.floor(short / 2) * 2];
}
export function sizeFor({ width, height }, quality) {
  const scale = quality / Math.min(width, height);
  return { width: even(width * scale), height: even(height * scale) };
}

// H.264 levels: [level, most 16x16 blocks in a frame, most blocks a second]
const LEVELS = [[30, 1620, 40_500], [31, 3600, 108_000], [32, 5120, 216_000], [40, 8192, 245_760]];
function levelFor({ width, height }, fps) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  return LEVELS.find(([, frame, second]) => blocks <= frame && blocks * fps <= second)[0];
}

/** Turns the picture the right way up, sizes it, and makes phone HDR look right on ordinary screens. */
function picture(info, size) {
  const scaled = `scale=${size.width}:${size.height}`;
  const deinterlace = info.interlaced ? 'yadif=deint=interlaced,' : '';
  if (info.hdr) {
    return `${deinterlace}${scaled},setsar=1,setparams=color_primaries=bt2020:color_trc=${info.hdr}:colorspace=bt2020nc,`
      + 'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=mobius:param=0.5:peak=5:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p';
  }
  return `${deinterlace}${scaled}:in_color_matrix=${info.matrix}:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p`;
}

/** The HLS files for one quality, written into outDir. */
function rendition(info, quality, outDir, threads) {
  const size = sizeFor(info, quality), fps = info.frameRate;
  const [, kbps] = LADDER.find(([q]) => q >= quality);
  const share = Math.max(0.5, (size.width * size.height) / (quality * quality * (16 / 9)));
  const maxrate = Math.round(kbps * share), gop = Math.round(fps.value * SEGMENT_SECONDS);
  const seconds = String(info.durationMs / 1000);
  return [
    '-map', `0:${info.videoIndex}`, ...(info.audioIndex === null ? [] : ['-map', `0:${info.audioIndex}`]),
    '-map_metadata', '-1', '-map_chapters', '-1', '-sn', '-dn',
    // A steady frame rate from 0 to the end, so every quality cuts its pieces at the same moments.
    '-vf', `fps=fps=${fps.text}:start_time=0,${picture(info, size)},tpad=stop=-1:stop_mode=clone`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-level:v', String(levelFor(size, fps.value) / 10),
    '-crf', '23', '-maxrate', `${maxrate}k`, '-bufsize', `${maxrate * 2}k`,
    '-g', String(gop), '-keyint_min', String(gop), '-sc_threshold', '0', '-threads', String(threads),
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    ...(info.audioIndex === null ? [] : ['-af', 'aresample=48000:async=1:first_pts=0,apad', ...aac(160)]),
    '-t', seconds,
    '-f', 'hls', '-hls_time', String(SEGMENT_SECONDS), '-hls_list_size', '0', '-hls_playlist_type', 'vod',
    '-hls_flags', 'independent_segments', '-hls_segment_filename', path.join(outDir, 'seg_%05d.ts'), path.join(outDir, 'index.m3u8'),
  ];
}

/**
 * Makes the given qualities in one read of the source. Each is built in a private folder and moved into
 * place whole, so nobody is ever served half a quality.
 */
export async function makeQualities({ source, dir, info, qualities, threads, signal, timeoutMs, nice }) {
  const work = await fs.mkdtemp(path.join(dir, 'work-'));
  try {
    const outputs = [];
    for (const q of qualities) {
      await fs.mkdir(path.join(work, String(q)));
      outputs.push(...rendition(info, q, path.join(work, String(q)), threads));
    }
    await convert(['-hide_banner', '-nostdin', '-v', 'error', '-filter_threads', String(threads), '-threads', String(threads),
      ...hostileInput(source), ...outputs], { signal, timeoutMs, nice });
    for (const q of qualities) {
      await fs.rm(path.join(dir, String(q)), { recursive: true, force: true });
      await fs.rename(path.join(work, String(q)), path.join(dir, String(q)));
    }
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}

/** ffprobe has already read the file, so if ffmpeg gives up without a system error, the file is broken. */
async function convert(args, options) {
  try {
    return await run('ffmpeg', args, options);
  } catch (e) {
    if (e instanceof TookTooLong || e.ourFault || !/^ffmpeg stopped/.test(e.message)) throw e;
    throw Object.assign(new BadFile('This video is damaged and we could not convert it. Export it again as an MP4 and upload the new file.'), { cause: e });
  }
}

async function readPlaylist(dir, quality) {
  const folder = path.join(dir, String(quality));
  const lines = (await fs.readFile(path.join(folder, 'index.m3u8'), 'utf8')).split('\n');
  let bytes = 0, seconds = 0, peak = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXTINF:')) continue;
    const length = parseFloat(lines[i].slice(8));
    const { size } = await fs.stat(path.join(folder, lines[i + 1]));
    bytes += size; seconds += length;
    if (length >= 1) peak = Math.max(peak, (size * 8) / length);   // a last sliver of a second says nothing about the stream
  }
  const average = (bytes * 8) / seconds;
  return { average: Math.ceil(average), peak: Math.ceil(Math.max(peak, average)) };
}

/** Lists the qualities that are finished. Replaced in one step, so it is valid at every moment. */
export async function writeMaster(dir, info, qualities) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:6', '#EXT-X-INDEPENDENT-SEGMENTS'];
  for (const q of qualities) {
    const size = sizeFor(info, q), { average, peak } = await readPlaylist(dir, q);
    const codecs = `avc1.6400${levelFor(size, info.frameRate.value).toString(16).padStart(2, '0')}${info.audioIndex === null ? '' : ',mp4a.40.2'}`;
    lines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${peak},AVERAGE-BANDWIDTH=${average},RESOLUTION=${size.width}x${size.height},FRAME-RATE=${info.frameRate.value.toFixed(3)},CODECS="${codecs}"`,
      `${q}/index.m3u8`);
  }
  const tmp = path.join(dir, 'master.tmp');
  await fs.writeFile(tmp, `${lines.join('\n')}\n`);
  await fs.rename(tmp, path.join(dir, 'master.m3u8'));
}

/** The qualities a finished master playlist lists, or none if there isn't one yet. */
export async function listedQualities(dir) {
  const text = await fs.readFile(path.join(dir, 'master.m3u8'), 'utf8').catch((e) => { if (e.code === 'ENOENT') return ''; throw e; });
  return [...text.matchAll(/^(\d+)\/index\.m3u8$/gm)].map((m) => Number(m[1]));
}

const W = 64, H = 64, SAMPLES = 24;
/** 0 for black, white or flat frames; higher for a bright enough picture with contrast and detail. */
function looks(frame) {
  let sum = 0, square = 0, edges = 0;
  for (let i = 0; i < frame.length; i++) {
    sum += frame[i]; square += frame[i] * frame[i];
    if (i % W) edges += Math.abs(frame[i] - frame[i - 1]);
    if (i >= W) edges += Math.abs(frame[i] - frame[i - W]);
  }
  const mean = sum / frame.length, contrast = Math.sqrt(Math.max(0, square / frame.length - mean * mean));
  const exposure = Math.max(0, 1 - Math.abs(mean - 118) / 105);
  return exposure * (contrast + Math.min(40, edges / frame.length));
}

/** Looks at frames spread through the video and saves the best one as poster.jpg. */
export async function makePoster({ source, dir, info, playlist, signal }) {
  const seconds = info.durationMs / 1000, every = seconds / SAMPLES;
  const chunks = [];
  await run('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-threads', '2', '-protocol_whitelist', 'file',
    ...(seconds > 100 ? ['-skip_frame', 'nokey'] : []), '-i', playlist, '-an',
    '-vf', `fps=1/${every.toFixed(4)}:start_time=0,scale=${W}:${H}:flags=area,format=gray`, '-frames:v', String(SAMPLES), '-f', 'rawvideo', 'pipe:1'],
  { signal, timeoutMs: 120_000, onData: (c) => chunks.push(c) });
  const pixels = Buffer.concat(chunks);
  let best = 0, bestScore = -1;
  for (let i = 0; (i + 1) * W * H <= pixels.length; i++) {
    const score = looks(pixels.subarray(i * W * H, (i + 1) * W * H));
    if (score > bestScore) { bestScore = score; best = i; }
  }
  const size = sizeFor(info, Math.min(720, Math.floor(Math.min(info.width, info.height) / 2) * 2));
  // A JPEG has its own colour rules (BT.601, full range), unlike the video.
  const shoot = (at) => convert(['-hide_banner', '-nostdin', '-v', 'error', '-y', '-threads', '2', '-ss', at.toFixed(3), ...hostileInput(source),
    '-map', `0:${info.videoIndex}`, '-map_metadata', '-1', '-vf', `${picture(info, size)},scale=in_color_matrix=bt709:in_range=tv:out_color_matrix=bt601:out_range=pc,format=yuv420p`,
    '-color_range', 'pc', '-frames:v', '1', '-q:v', '3', '-f', 'mjpeg', path.join(dir, 'poster.tmp')],
  { signal, timeoutMs: 120_000 });
  // Sound can run on long after the last frame, as in a song over one still picture. Looking past that frame finds nothing.
  const tmp = path.join(dir, 'poster.tmp'), at = Math.min(best * every, info.lastFrameMs / 1000);
  // A frame that can't be read ends in an error or an empty file, depending on ffmpeg's version. Then the start will do.
  const got = await shoot(at).then(async () => (await fs.stat(tmp)).size > 0, (e) => { if (e instanceof BadFile) return false; throw e; });
  if (!got) await shoot(0);
  await fs.rename(tmp, path.join(dir, 'poster.jpg'));
}
