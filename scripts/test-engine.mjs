// Run the real pipeline in Node against sample PDFs:  node scripts/test-engine.mjs file.pdf [targetMB] [password]
import fs from 'node:fs';
import path from 'node:path';
import loadWASM from '@okathira/ghostpdl-wasm';
import { makeRunner } from '../src/compress-pdf/engine/gs.js';
import { compressPdf } from '../src/compress-pdf/engine/pipeline.js';

const [, , file, targetMB = '3', password] = process.argv;
const wasmBinary = fs.readFileSync(new URL('../node_modules/@okathira/ghostpdl-wasm/dist/gs.wasm', import.meta.url));
const runGs = makeRunner((hooks) => loadWASM({ wasmBinary, ...hooks }));

const bytes = new Uint8Array(fs.readFileSync(file));
const t0 = Date.now();
const res = await compressPdf(runGs, bytes, {
  target: Number(targetMB) * 1_000_000,
  password,
  step: (e) => {
    const s = e.size != null ? ` -> ${(e.size / 1e6).toFixed(2)} MB${e.fits ? ' ✓' : ''}` : '';
    if (e.kind !== 'try') console.log(`  [${((Date.now() - t0) / 1000).toFixed(1)}s] ${e.kind}: ${e.text}${s}`);
  },
});
const { info } = res;
console.log(JSON.stringify({
  file: path.basename(file), error: res.error, route: res.route, how: res.how, dpi: res.dpi, fits: res.fits,
  inMB: +(bytes.length / 1e6).toFixed(2), outMB: res.out ? +(res.out.length / 1e6).toFixed(2) : null,
  secs: +((Date.now() - t0) / 1000).toFixed(1),
  info: info && { pages: info.pages, imageShare: +info.imageShare?.toFixed(2), largePerPage: info.largePerPage, textFrac: info.textFrac, colourPages: info.colourPages, bwPages: info.bwPages, sampled: info.sampled, images: info.images },
}));
if (res.out) fs.writeFileSync(`/home/claude/testpdfs/result_${path.basename(file)}`, res.out);
