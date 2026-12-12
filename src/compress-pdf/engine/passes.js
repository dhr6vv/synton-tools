// The individual compression passes. Each returns the new PDF bytes (or null on failure).
import { PDFDocument, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } from 'pdf-lib';
import { BASE, passwordArgs } from './gs.js';

const OUT = '/out.pdf';

function distiller(q) {
  const dict = `<< /QFactor ${q} /Blend 1 /HSamples [2 1 1 2] /VSamples [2 1 1 2] >>`;
  return `<< /ColorImageDict ${dict} /GrayImageDict ${dict} >> setdistillerparams`;
}

const COMMON_PDFWRITE = [
  '-sDEVICE=pdfwrite',
  '-dCompatibilityLevel=1.5',
  '-dDetectDuplicateImages=true',
  '-dCompressFonts=true',
  '-dSubsetFonts=true',
  '-dPreserveAnnots=true',
];

// Rewrites the file without touching image quality: subsets fonts, dedupes, recompresses streams.
export async function losslessPass(runGs, bytes, { password } = {}) {
  const r = await runGs([...BASE, ...passwordArgs(password), `-sOutputFile=${OUT}`, ...COMMON_PDFWRITE,
    '-dDownsampleColorImages=false', '-dDownsampleGrayImages=false', '-dDownsampleMonoImages=false',
    '-dAutoFilterColorImages=false', '-dColorImageFilter=/FlateEncode',
    '-dAutoFilterGrayImages=false', '-dGrayImageFilter=/FlateEncode',
    '-dPassThroughJPEGImages=true', '-dPassThroughJPXImages=true',
    '/in.pdf'], bytes, { outputs: [OUT] });
  return r.code === 0 ? r.files[OUT] || null : null;
}

// Shrinks images to `dpi` and re-encodes them as JPEG; text and vector art are untouched.
export async function imagePass(runGs, bytes, { dpi, q, password }) {
  const mono = Math.max(dpi * 2, 200);
  const r = await runGs([...BASE, ...passwordArgs(password), `-sOutputFile=${OUT}`, ...COMMON_PDFWRITE,
    '-dDownsampleColorImages=true', '-dColorImageDownsampleType=/Bicubic', `-dColorImageResolution=${dpi}`, '-dColorImageDownsampleThreshold=1.0',
    '-dDownsampleGrayImages=true', '-dGrayImageDownsampleType=/Bicubic', `-dGrayImageResolution=${dpi}`, '-dGrayImageDownsampleThreshold=1.0',
    '-dDownsampleMonoImages=true', '-dMonoImageDownsampleType=/Subsample', `-dMonoImageResolution=${mono}`, '-dMonoImageDownsampleThreshold=1.0',
    '-dAutoFilterColorImages=false', '-dColorImageFilter=/DCTEncode',
    '-dAutoFilterGrayImages=false', '-dGrayImageFilter=/DCTEncode',
    '-dPassThroughJPEGImages=false',
    '-c', distiller(q), '-f', '/in.pdf'], bytes, { outputs: [OUT] });
  return r.code === 0 ? r.files[OUT] || null : null;
}

// Turns every page into one JPEG picture. Last resort: text stops being selectable.
export async function rasterPass(runGs, bytes, { dpi, jpegq, password }) {
  const r = await runGs([...BASE, ...passwordArgs(password), `-sOutputFile=${OUT}`,
    '-sDEVICE=pdfimage24', `-r${dpi}`, '-sCompression=JPEG', `-dJPEGQ=${jpegq}`,
    '/in.pdf'], bytes, { outputs: [OUT] });
  return r.code === 0 ? r.files[OUT] || null : null;
}

// ---- black & white route: render grey, threshold to 1-bit, deflate, rebuild with pdf-lib ----

function otsu(hist, total) {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

// 8-bit BMP (Ghostscript bmpgray, identity grey palette) -> packed 1-bit rows, 1 = white
export function bmpGrayTo1Bit(bmp) {
  const dv = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);
  const off = dv.getUint32(10, true);
  const w = dv.getInt32(18, true);
  const rawH = dv.getInt32(22, true);
  const h = Math.abs(rawH);
  const bottomUp = rawH > 0;
  const row = Math.floor((8 * w + 31) / 32) * 4;
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    const p = off + y * row;
    for (let x = 0; x < w; x++) hist[bmp[p + x]]++;
  }
  // keep faint strokes: never threshold above 200, never below 90
  const thr = Math.min(200, Math.max(90, otsu(hist, w * h)));
  const rowBytes = (w + 7) >> 3;
  const out = new Uint8Array(rowBytes * h);
  for (let y = 0; y < h; y++) {
    const src = off + (bottomUp ? h - 1 - y : y) * row;
    const dst = y * rowBytes;
    for (let x = 0; x < w; x++) {
      if (bmp[src + x] > thr) out[dst + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { w, h, data: out };
}

async function deflate(data) {
  const cs = new CompressionStream('deflate');
  const stream = new Blob([data]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function bwPass(runGs, bytes, { dpi, pages, password, onPage }) {
  const doc = await PDFDocument.create();
  const chunk = dpi >= 250 ? 6 : 10;
  for (let first = 1; first <= pages; first += chunk) {
    const last = Math.min(pages, first + chunk - 1);
    const r = await runGs([...BASE, ...passwordArgs(password), '-sDEVICE=bmpgray', `-r${dpi}`,
      `-dFirstPage=${first}`, `-dLastPage=${last}`, '-sOutputFile=/bw_%04d.bmp', '/in.pdf'], bytes, { outputPrefix: 'bw_' });
    const bmps = Object.keys(r.files).sort().map((k) => r.files[k]);
    if (r.code !== 0 || bmps.length !== last - first + 1) return null;
    for (const bmp of bmps) {
      const { w, h, data } = bmpGrayTo1Bit(bmp);
      const z = await deflate(data);
      const pw = (w / dpi) * 72, ph = (h / dpi) * 72;
      const page = doc.addPage([pw, ph]);
      const img = doc.context.stream(z, {
        Type: 'XObject', Subtype: 'Image', Width: w, Height: h,
        ColorSpace: 'DeviceGray', BitsPerComponent: 1, Filter: 'FlateDecode',
      });
      const name = page.node.newXObject('Im', doc.context.register(img));
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(pw, 0, 0, ph, 0, 0), drawObject(name), popGraphicsState());
      onPage?.();
    }
  }
  return await doc.save({ useObjectStreams: true });
}
