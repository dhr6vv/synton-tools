// Runs Ghostscript off the main thread so the page stays responsive on big files.
import loadWASM from '@okathira/ghostpdl-wasm';
import wasmUrl from '@okathira/ghostpdl-wasm/gs.wasm?url';
import { makeRunner, BASE, passwordArgs } from './engine/gs.js';
import { compressPdf } from './engine/pipeline.js';

let compiled;
function compile() {
  compiled ??= (async () => {
    const res = await fetch(wasmUrl);
    if (!res.ok) throw new Error('Could not download the compressor (' + res.status + ')');
    try {
      return await WebAssembly.compileStreaming(res.clone());
    } catch {
      return await WebAssembly.compile(await res.arrayBuffer());
    }
  })();
  compiled.catch(() => { compiled = undefined; });
  return compiled;
}

const load = async (hooks) => {
  const mod = await compile();
  return loadWASM({
    ...hooks,
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(mod, imports).then((inst) => done(inst, mod));
      return {};
    },
  });
};
const runGs = makeRunner(load);

// Page 1 as RGBA pixels for the before/after preview.
async function renderFirstPage(bytes, dpi, password) {
  const r = await runGs([...BASE, ...passwordArgs(password), '-sDEVICE=bmp16m', `-r${dpi}`, '-dFirstPage=1', '-dLastPage=1',
    '-sOutputFile=/pv.bmp', '/in.pdf'], bytes, { outputs: ['/pv.bmp'] });
  const bmp = r.files['/pv.bmp'];
  if (!bmp) return null;
  const dv = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);
  const off = dv.getUint32(10, true), w = dv.getInt32(18, true), rawH = dv.getInt32(22, true);
  const h = Math.abs(rawH), row = Math.floor((24 * w + 31) / 32) * 4;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    let s = off + (rawH > 0 ? h - 1 - y : y) * row, d = y * w * 4;
    for (let x = 0; x < w; x++, s += 3, d += 4) {
      rgba[d] = bmp[s + 2]; rgba[d + 1] = bmp[s + 1]; rgba[d + 2] = bmp[s]; rgba[d + 3] = 255;
    }
  }
  return { w, h, rgba };
}

self.onmessage = async ({ data: msg }) => {
  const { id } = msg;
  try {
    if (msg.type === 'warm') {
      try {
        await compile();
        self.postMessage({ type: 'ready' });
      } catch {
        self.postMessage({ type: 'warm-failed' });
      }
      return;
    }
    if (msg.type === 'compress') {
      const bytes = new Uint8Array(msg.buf);
      const res = await compressPdf(runGs, bytes, {
        ...msg.opts,
        step: (evt) => {
          const { info, ...rest } = evt;
          self.postMessage({ type: 'step', id, evt: info ? { ...rest, pages: info.pages } : rest });
        },
      });
      if (res.error) {
        self.postMessage({ type: 'failed', id, error: res.error });
        return;
      }
      const out = res.out === bytes ? null : res.out; // null = keep the original file
      const { info } = res;
      self.postMessage({
        type: 'done', id,
        result: {
          how: res.how, route: res.route, dpi: res.dpi, fits: res.fits, already: !!res.already,
          missed: !!res.missed, unchanged: !!res.unchanged, pages: info.pages,
          size: out ? out.length : bytes.length,
        },
        out: out ? out.buffer : null,
      }, out ? [out.buffer] : []);
      return;
    }
    if (msg.type === 'preview') {
      const img = await renderFirstPage(new Uint8Array(msg.buf), msg.dpi, msg.password);
      self.postMessage({ type: 'preview', id, which: msg.which, img }, img ? [img.rgba.buffer] : []);
    }
  } catch (e) {
    self.postMessage({ type: 'failed', id, error: 'crash', detail: String(e && e.message ? e.message : e) });
  }
};
