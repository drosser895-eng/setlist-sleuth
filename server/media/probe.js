import { run, BadFile } from './run.js';

/**
 * What an uploaded file may be. Only real containers: the playlist, concat and "read another file"
 * formats are left out, and only the file protocol is allowed, so an upload can't make ffmpeg open
 * other files on the server or call out to the network.
 */
const DEMUXERS = 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts';
const DECODERS = [
  'h264', 'hevc', 'vp8', 'vp9', 'libvpx', 'libvpx-vp9', 'av1', 'libdav1d', 'mpeg4', 'msmpeg4v2', 'msmpeg4', 'msmpeg4v3', 'mpeg1video', 'mpeg2video',
  'h263', 'mjpeg', 'prores', 'dnxhd', 'vc1', 'wmv3',
  'aac', 'aac_fixed', 'aac_latm', 'mp3', 'mp3float', 'mp2', 'mp2float', 'ac3', 'eac3', 'opus', 'libopus', 'vorbis', 'libvorbis', 'flac', 'alac',
  'pcm_s16le', 'pcm_s16be', 'pcm_s24le', 'pcm_s24be', 'pcm_s32le', 'pcm_f32le', 'pcm_f32be', 'pcm_u8',
];
const CODECS = new Set([...DECODERS, 'msmpeg4v1']);
const MAX_PIXELS = 4096 * 2304, LOOK_PIXELS = 8 * MAX_PIXELS;     // read the header of a bigger one, so we can say what is wrong
const MAX_LONG_SIDE = 4096, MIN_SHORT_SIDE = 100, MAX_ASPECT = 4, MAX_STREAMS = 32, MIN_MS = 1000;

/** Goes before every -i that opens something a stranger sent us. */
export const hostileInput = (file, maxPixels = MAX_PIXELS) => ['-protocol_whitelist', 'file', '-format_whitelist', DEMUXERS, '-codec_whitelist', DECODERS.join(','),
  '-max_streams', String(MAX_STREAMS * 2), '-max_pixels', String(maxPixels), '-i', `file:${file}`];

const UNREADABLE = "We couldn't read this file as a video. Export it again as an MP4 and upload that.";
const CUT_OFF = 'This file stops partway through, so part of the video is missing. Export it again, check that it plays to the end, and upload the new file.';
const minutes = (ms) => { const m = ms / 60_000; return m >= 10 ? Math.ceil(m) : Math.ceil(m * 10) / 10; };

const FRAME_RATES = [24000 / 1001, 24, 25, 30000 / 1001, 30];
const FRACTIONS = ['24000/1001', '24', '25', '30000/1001', '30'];
/** 60 fps becomes 30, 50 becomes 25; phone videos that wobble around 30 become exactly 30. */
export function pickFrameRate(fps) {
  while (fps > 31) fps /= 2;
  const i = FRAME_RATES.findIndex((r) => Math.abs(r - fps) < 0.012);
  const near = i >= 0 ? i : FRAME_RATES.findLastIndex((r) => Math.abs(r - fps) / r < 0.04);
  if (near >= 0) return { value: FRAME_RATES[near], text: FRACTIONS[near] };
  const whole = Math.max(10, Math.round(fps));
  return { value: whole, text: String(whole) };
}

/** Reads the header, then walks every packet, because headers can lie about length and frame rate. */
export async function inspect(file, { maxDurationMs, signal }) {
  const ffprobe = async (args, onData) => {
    try {
      return (await run('ffprobe', ['-v', 'error', '-threads', '1', ...args, ...hostileInput(file, LOOK_PIXELS)], { signal, timeoutMs: 120_000, onData })).out;
    } catch (e) {
      if (e.ourFault || e instanceof BadFile || !/^ffprobe stopped/.test(e.message)) throw e;
      throw new BadFile(/moov atom not found|partial file|EBML header parsing failed/i.test(e.message) ? CUT_OFF : UNREADABLE);
    }
  };

  const head = JSON.parse(await ffprobe(['-of', 'json', '-show_entries',
    'format=duration,start_time:stream=index,codec_type,codec_name,width,height,sample_aspect_ratio,pix_fmt,field_order,color_space,color_primaries,color_transfer,channels:stream_disposition=attached_pic:stream_side_data=rotation']));
  const streams = head.streams ?? [];
  if (streams.length > MAX_STREAMS) throw new BadFile('This file has too many tracks in it. Export it as one video track and one sound track, then upload it again.');
  const videos = streams.filter((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const video = videos.find((s) => CODECS.has(s.codec_name)) ?? videos[0];
  const audio = streams.find((s) => s.codec_type === 'audio' && CODECS.has(s.codec_name) && s.channels > 0);
  if (!video) {
    throw new BadFile(streams.some((s) => s.codec_type === 'audio')
      ? 'This file has sound but no picture. Upload a video file, for example an MP4.' : UNREADABLE);
  }
  if (!CODECS.has(video.codec_name)) throw new BadFile("We can't play this kind of video file. Export it as an MP4 (H.264) and upload that.");
  if (!video.width || !video.height) throw new BadFile(UNREADABLE);

  const [sarW, sarH] = (video.sample_aspect_ratio ?? '1:1').split(':').map(Number);
  let width = Math.round(video.width * (sarW > 0 && sarH > 0 ? sarW / sarH : 1)), height = video.height;
  const rotation = Number(video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0);
  if (Math.abs(Math.round(rotation / 90)) % 2 === 1) [width, height] = [height, width];
  const long = Math.max(width, height), short = Math.min(width, height);
  if (video.width * video.height > MAX_PIXELS || long > MAX_LONG_SIDE) throw new BadFile('This video is bigger than 4K. Export it at 4K or 1080p and upload it again.');
  if (short < MIN_SHORT_SIDE) throw new BadFile('This video is too small to watch. Export it at 720p or 1080p and upload it again.');
  if (long / short > MAX_ASPECT) throw new BadFile('This video is too long and thin to show. Export it as a normal wide, square or upright video and upload it again.');

  const startMs = Number(head.format?.start_time || 0) * 1000;
  const maxFrames = Math.ceil((maxDurationMs / 1000) * 60);
  let frames = 0, first = Infinity, lastFrame = 0, videoEnd = 0, end = 0, rest = '';
  await ffprobe(['-of', 'csv=p=0', '-show_entries', 'packet=stream_index,pts_time,dts_time,duration_time'], (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    if (rest.length > 1000) throw new BadFile(UNREADABLE);
    for (const line of lines) {
      const [index, pts, dts, duration] = line.split(',');
      const mine = Number(index) === video.index;
      if (!mine && Number(index) !== audio?.index) continue;
      if (mine && ++frames > maxFrames) throw new BadFile(`This video has too many frames. Export it at 30 or 60 frames a second, up to ${minutes(maxDurationMs)} minutes long, and upload it again.`);
      const at = parseFloat(Number.isNaN(parseFloat(pts)) ? dts : pts) * 1000 - startMs;
      if (Number.isNaN(at)) continue;
      const until = at + (parseFloat(duration) * 1000 || 0);
      if (mine) { first = Math.min(first, at); lastFrame = Math.max(lastFrame, at); videoEnd = Math.max(videoEnd, until); }
      end = Math.max(end, until);
    }
  });
  if (!frames) throw new BadFile(UNREADABLE);

  const claimedMs = Number(head.format?.duration || 0) * 1000;
  const longest = Math.max(end, claimedMs);
  if (longest > maxDurationMs + 1000) throw new BadFile(`Videos can be up to ${minutes(maxDurationMs)} minutes long. This one is ${minutes(longest)} minutes. Trim it and upload it again.`);
  if (end < MIN_MS) throw new BadFile('This video is less than a second long. Upload one that lasts at least a second.');
  if (end < claimedMs * 0.95 - 1000) throw new BadFile(CUT_OFF);

  const transfer = video.color_transfer;
  return {
    durationMs: Math.round(end), lastFrameMs: Math.floor(lastFrame), width, height, codec: video.codec_name,
    videoIndex: video.index, audioIndex: audio?.index ?? null,
    frameRate: pickFrameRate(frames > 1 && videoEnd > first ? (frames * 1000) / (videoEnd - first) : 10),
    interlaced: ['tt', 'bb', 'tb', 'bt'].includes(video.field_order),
    hdr: ['smpte2084', 'arib-std-b67'].includes(transfer) ? transfer : null,
    // Untagged video follows the usual rule: HD is BT.709, smaller is BT.601.
    matrix: { bt709: 'bt709', smpte170m: 'bt601', bt470bg: 'bt601', bt2020nc: 'bt2020', bt2020c: 'bt2020', fcc: 'fcc', smpte240m: 'smpte240m' }[video.color_space]
      ?? (Math.min(video.width, video.height) >= 720 ? 'bt709' : 'bt601'),
  };
}
