// Look inside a PDF before compressing it: how much of it is images, is there real text,
// is it colour or black-and-white. The answer decides which route the pipeline takes.
import { BASE, passwordArgs } from './gs.js';

const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const STREAM = enc('stream');
const ENDSTREAM = enc('endstream');
const ENCRYPT = enc('/Encrypt');

function indexOfBytes(hay, needle, from = 0) {
  const first = needle[0];
  for (let i = hay.indexOf(first, from); i !== -1; i = hay.indexOf(first, i + 1)) {
    let ok = true;
    for (let j = 1; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) { ok = false; break; }
    }
    if (ok) return i;
  }
  return -1;
}

function latin1(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return s;
}

// Walk every stream in the file and total up the image streams. Image XObjects are always
// streams and streams can't live inside object streams, so this sees all of them.
export function scanImages(bytes) {
  const stats = { count: 0, bytes: 0, large: 0, jpeg: 0, lossless: 0, mono: 0, maxPixels: 0 };
  let i = indexOfBytes(bytes, STREAM, 0);
  while (i !== -1) {
    const isEnd = i >= 3 && bytes[i - 3] === 0x65 && bytes[i - 2] === 0x6e && bytes[i - 1] === 0x64;
    const nx = bytes[i + 6];
    if (isEnd || (nx !== 0x0a && nx !== 0x0d)) {
      i = indexOfBytes(bytes, STREAM, i + 6);
      continue;
    }
    const head = latin1(bytes.subarray(Math.max(0, i - 2048), i));
    const objAt = head.lastIndexOf('obj');
    const dict = objAt >= 0 ? head.slice(objAt) : head;
    const end = indexOfBytes(bytes, ENDSTREAM, i + 6);
    const len = end > 0 ? end - i - 7 : 0;
    if (/\/Subtype\s*\/Image\b/.test(dict)) {
      const w = +(dict.match(/\/Width\s+(\d+)/) || [])[1] || 0;
      const h = +(dict.match(/\/Height\s+(\d+)/) || [])[1] || 0;
      const bpc = +(dict.match(/\/BitsPerComponent\s+(\d+)/) || [])[1] || 8;
      const filter = (dict.match(/\/Filter\s*\[?\s*\/(\w+)/) || [])[1] || '';
      stats.count++;
      stats.bytes += len;
      if (w * h >= 1_000_000) stats.large++;
      stats.maxPixels = Math.max(stats.maxPixels, w * h);
      if (bpc === 1 || /ImageMask\s+true/.test(dict) || filter === 'CCITTFaxDecode' || filter === 'JBIG2Decode') stats.mono++;
      else if (filter === 'DCTDecode' || filter === 'JPXDecode') stats.jpeg++;
      else stats.lossless++;
    }
    if (end === -1) break;
    i = indexOfBytes(bytes, STREAM, end + 9);
  }
  return stats;
}

// 24-bit BMP from Ghostscript's bmp16m device -> colour / tone statistics for one page.
export function bmpStats(bmp) {
  const dv = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);
  const off = dv.getUint32(10, true);
  const w = dv.getInt32(18, true);
  const h = Math.abs(dv.getInt32(22, true));
  const row = Math.floor((24 * w + 31) / 32) * 4;
  let n = 0, colour = 0, dark = 0, mid = 0, light = 0;
  for (let y = 0; y < h; y++) {
    let p = off + y * row;
    for (let x = 0; x < w; x++, p += 3) {
      const b = bmp[p], g = bmp[p + 1], r = bmp[p + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const lum = (r * 299 + g * 587 + b * 114) / 1000;
      n++;
      if (mx - mn > 40) colour++;
      if (lum < 110) dark++;
      else if (lum < 200) mid++;
      else light++;
    }
  }
  return { w, h, colour: colour / n, dark: dark / n, mid: mid / n, light: light / n };
}

export function samplePages(pages, max = 8) {
  if (pages <= max) return Array.from({ length: pages }, (_, k) => k + 1);
  const set = new Set();
  for (let k = 0; k < max; k++) set.add(Math.round((k * (pages - 1)) / (max - 1)) + 1);
  return [...set];
}

export async function pageCount(runGs, bytes, password) {
  const r = await runGs([...BASE, '-dNODISPLAY', '-dNOSAFER', ...passwordArgs(password), '-c',
    '(/in.pdf) (r) file runpdfbegin pdfpagecount = quit'], bytes);
  const num = r.log.map((s) => s.trim()).filter((s) => /^\d+$/.test(s)).pop();
  const text = r.log.join('\n');
  if (/password/i.test(text) && !num) return { error: 'password', log: r.log };
  if (!num || +num === 0) return { error: 'unreadable', log: r.log };
  return { pages: +num };
}

export async function analyze(runGs, bytes, { password, onStep } = {}) {
  const size = bytes.length;
  const encrypted = indexOfBytes(bytes, ENCRYPT, 0) !== -1;
  const pc = await pageCount(runGs, bytes, password);
  if (pc.error) return { size, encrypted, error: encrypted ? 'password' : pc.error };
  const pages = pc.pages;
  onStep?.('Counted ' + pages + (pages === 1 ? ' page' : ' pages'));

  const images = scanImages(bytes);
  const sample = samplePages(pages);
  const list = `-sPageList=${sample.join(',')}`;

  const t = await runGs([...BASE, ...passwordArgs(password), '-sDEVICE=txtwrite', '-dFILTERIMAGE', '-dFILTERVECTOR',
    list, '-sOutputFile=/tx_%03d.txt', '/in.pdf'], bytes, { outputPrefix: 'tx_' });
  const textChars = Object.values(t.files).map((f) => latin1(f).replace(/\s/g, '').length);

  const th = await runGs([...BASE, ...passwordArgs(password), '-sDEVICE=bmp16m', '-r30', list,
    '-sOutputFile=/th_%03d.bmp', '/in.pdf'], bytes, { outputPrefix: 'th_' });
  const tones = Object.values(th.files).map(bmpStats);

  const textPages = textChars.filter((c) => c >= 40).length;
  const info = {
    size,
    encrypted,
    pages,
    images,
    imageShare: size ? images.bytes / size : 0,
    largePerPage: images.large / pages,
    textFrac: textChars.length ? textPages / textChars.length : 0,
    colourPages: tones.filter((s) => s.colour > 0.02).length,
    // a page that's white paper with dark marks and few mid-tones can go to crisp 1-bit
    bwPages: tones.filter((s) => s.colour <= 0.02 && s.light > 0.55 && s.mid < 0.25).length,
    sampled: tones.length,
  };
  info.kind = classify(info);
  return info;
}

// scan-bw    pages are pictures of black & white documents, no real text layer
// scan       pages are photos or colour scans (no real text layer)
// mixed      real text plus a lot of image data (brochures, catalogues, OCR'd scans)
// text       mostly text and drawings
export function classify(info) {
  const imageHeavy = info.imageShare >= 0.6 && info.largePerPage >= 0.7;
  if (imageHeavy && info.textFrac < 0.34) {
    if (info.sampled && info.bwPages === info.sampled) return 'scan-bw';
    return 'scan';
  }
  if (info.imageShare >= 0.25) return 'mixed';
  return 'text';
}
