// Thin wrapper around the Ghostscript WASM build.
// Ghostscript can't run twice in one instance, so every job gets a fresh instance.
// The caller supplies `load()`, which returns a new Emscripten module (browser and Node load it differently).

export class GsError extends Error {
  constructor(message, log) {
    super(message);
    this.log = log;
  }
}

export function makeRunner(load) {
  return async function runGs(args, input, { outputs = [], outputPrefix } = {}) {
    const log = [];
    const M = await load({
      print: (s) => log.push(s),
      printErr: (s) => log.push(s),
    });
    M.FS.writeFile('/in.pdf', input);
    let code;
    try {
      code = M.callMain(args);
    } catch (e) {
      // Emscripten throws ExitStatus on exit(); anything else is a real crash (often out of memory)
      if (e && typeof e.status === 'number') code = e.status;
      else throw new GsError('Ghostscript crashed: ' + (e && e.message ? e.message : e), log);
    }
    const files = {};
    for (const name of outputs) {
      try { files[name] = M.FS.readFile(name); } catch { /* missing output */ }
    }
    if (outputPrefix) {
      for (const name of M.FS.readdir('/').sort()) {
        if (name.startsWith(outputPrefix)) files['/' + name] = M.FS.readFile('/' + name);
      }
    }
    return { code, log, files };
  };
}

export const BASE = ['-dNOPAUSE', '-dBATCH', '-dQUIET', '-dSAFER'];

export function passwordArgs(password) {
  return password ? [`-sPDFPassword=${password}`] : [];
}
