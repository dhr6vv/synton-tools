// One pipeline for every kind of PDF: analyse, pick a route, then search each route's
// quality ladder for the best quality that still fits under the target size.
import { analyze, pageCount } from './analyze.js';
import { losslessPass, imagePass, rasterPass, bwPass } from './passes.js';

// [dpi, JPEG QFactor] best quality first. Higher QFactor = stronger compression.
const IMAGE_LADDER = [
  [220, 0.3], [200, 0.35], [180, 0.4], [160, 0.45], [144, 0.5], [128, 0.55], [112, 0.62],
  [100, 0.7], [90, 0.76], [80, 0.85], [72, 0.95], [62, 1.05], [54, 1.15], [46, 1.3],
];
// [dpi, JPEG quality 0-100] for flattening whole pages
const RASTER_LADDER = [
  [200, 82], [170, 78], [150, 75], [130, 72], [115, 68], [100, 64], [90, 60],
  [80, 56], [72, 52], [62, 46], [54, 42], [46, 38],
];
// dpi for 1-bit black & white pages
const BW_LADDER = [[300], [250], [200], [170], [150], [125], [100]];

export const ROUTES = {
  'scan-bw': 'Black & white scan',
  scan: 'Photos / colour scan',
  mixed: 'Text with images',
  text: 'Text & drawings',
};

const startAt = (ladder, dpi) => Math.max(0, ladder.findIndex((s) => s[0] <= dpi));

// Find the best-quality rung whose output fits. Output size scales roughly with dpi²,
// so each miss predicts the next rung instead of stepping one at a time.
async function searchLadder({ ladder, start, run, target, maxRuns = 7, label, step }) {
  const seen = new Map();
  let runs = 0;
  const get = async (i) => {
    if (!seen.has(i)) {
      const [dpi, q] = ladder[i];
      step?.({ kind: 'try', text: `${label} at ${dpi} dpi` });
      const out = await run(ladder[i]);
      runs++;
      seen.set(i, out);
      step?.({ kind: 'result', text: `${label} at ${dpi} dpi`, size: out ? out.length : null, fits: !!out && out.length <= target, q });
    }
    return seen.get(i);
  };
  const fits = (o) => o && o.length <= target;

  let bad = start - 1, good = -1;
  let i = start, prev = null;
  for (;;) {
    const out = await get(i);
    if (fits(out)) { good = i; break; }
    if (!out) return { fail: 'error' };
    // size floor: dropping resolution no longer helps, so images aren't what's heavy
    if (prev && out.length > prev.out.length * 0.92 && ladder[i][0] < ladder[prev.i][0] * 0.85) {
      return { fail: 'floor', best: out };
    }
    bad = i;
    if (i === ladder.length - 1 || runs >= maxRuns) return { fail: 'limit', best: out };
    const wantDpi = ladder[i][0] * Math.sqrt((target * 0.93) / out.length);
    let next = ladder.findIndex((s) => s[0] <= wantDpi);
    if (next === -1) next = ladder.length - 1;
    prev = { i, out };
    i = Math.max(bad + 1, next);
  }
  // step back up towards better quality while we have runs left
  while (good - bad > 1 && runs < maxRuns) {
    const mid = (good + bad) >> 1;
    if (fits(await get(mid))) good = mid;
    else bad = mid;
  }
  return { out: seen.get(good), rung: ladder[good] };
}

/**
 * @param runGs   runner from makeRunner()
 * @param bytes   Uint8Array of the input PDF
 * @param opts    { target (bytes), route ('auto' | route key), allowFlatten, password, step(evt) }
 */
export async function compressPdf(runGs, bytes, opts) {
  const { target, allowFlatten = true, password, step } = opts;
  step?.({ kind: 'phase', text: 'Reading the PDF' });
  const info = await analyze(runGs, bytes, { password, onStep: (text) => step?.({ kind: 'info', text }) });
  if (info.error) return { error: info.error, info };

  const kind = opts.route && opts.route !== 'auto' ? opts.route : info.kind;
  step?.({ kind: 'route', text: ROUTES[kind], route: kind, info });

  const finish = async (out, how, extra = {}) => {
    // never hand back something bigger than what came in
    if (!out || out.length >= bytes.length) {
      return { out: bytes, how: 'original', unchanged: true, info, route: kind, fits: bytes.length <= target, ...extra };
    }
    const check = await pageCount(runGs, out);
    if (check.pages !== info.pages) return { error: 'verify', info };
    return { out, how, info, route: kind, fits: out.length <= target, ...extra };
  };

  // Already small enough: only do the lossless clean-up.
  if (bytes.length <= target) {
    step?.({ kind: 'phase', text: 'Already under target — tidying without losing quality' });
    const out = await losslessPass(runGs, bytes, { password });
    return finish(out, 'lossless', { already: true });
  }

  const tryLossless = async () => {
    step?.({ kind: 'try', text: 'Lossless clean-up' });
    const out = await losslessPass(runGs, bytes, { password });
    step?.({ kind: 'result', text: 'Lossless clean-up', size: out?.length ?? null, fits: !!out && out.length <= target });
    return out;
  };
  const tryImages = (dpi, maxRuns) => searchLadder({
    ladder: IMAGE_LADDER, start: startAt(IMAGE_LADDER, dpi), target, maxRuns, step, label: 'Images',
    run: ([d, q]) => imagePass(runGs, bytes, { dpi: d, q, password }),
  });
  const tryFlatten = (dpi) => searchLadder({
    ladder: RASTER_LADDER, start: startAt(RASTER_LADDER, dpi), target, step, label: 'Flattened pages',
    run: ([d, jpegq]) => rasterPass(runGs, bytes, { dpi: d, jpegq, password }),
  });
  const tryBW = () => searchLadder({
    ladder: BW_LADDER, start: 0, target, step, label: 'Black & white',
    run: ([d]) => bwPass(runGs, bytes, { dpi: d, pages: info.pages, password }),
  });

  let best = null; // smallest output seen, in case nothing fits
  const keep = (o) => { if (o && (!best || o.length < best.length)) best = o; };

  if (kind === 'scan-bw') {
    const r = await tryBW();
    if (r.out) return finish(r.out, 'bw', { dpi: r.rung[0] });
    keep(r.best);
  }

  if (kind === 'text') {
    const l = await tryLossless();
    if (l && l.length <= target) return finish(l, 'lossless');
    keep(l);
  }

  if (info.images.count > 0) {
    const startDpi = kind === 'scan' || kind === 'scan-bw' ? 220 : kind === 'mixed' ? 180 : 150;
    const r = await tryImages(startDpi);
    if (r.out) return finish(r.out, 'images', { dpi: r.rung[0] });
    keep(r.best);
  }

  if (allowFlatten) {
    step?.({ kind: 'phase', text: 'Still too big — flattening pages to pictures' });
    const r = await tryFlatten(kind === 'text' ? 200 : 150);
    if (r.out) return finish(r.out, 'flatten', { dpi: r.rung[0] });
    keep(r.best);
  }

  return finish(best, 'best-effort', { missed: true });
}
