# Synton Tools

Free tools from Synton that run in the browser. Live at **https://tools.synton.in**.

## Compress PDF

`/compress-pdf/` shrinks a PDF to fit a size limit (3 MB by default). Everything runs on the
user's device in a Web Worker. Files are never uploaded, and the site's Content-Security-Policy
(`connect-src 'self'`) stops the page from sending data anywhere else.

### How it picks a method

First it looks inside the file (`src/compress-pdf/engine/analyze.js`):

- **Image share:** every image stream is totalled from the raw file bytes.
- **Text:** Ghostscript `txtwrite` runs on up to 8 sample pages.
- **Colour and tone:** Ghostscript renders 30 dpi thumbnails of the same pages.

Then it chooses one of these routes (`src/compress-pdf/engine/pipeline.js`):

| Detected | First choice | If that can't fit |
| --- | --- | --- |
| Black and white scan | 1-bit pages at 300 → 100 dpi (thresholded, Flate) | shrink images, then flatten |
| Photos or colour scan | Images resampled and saved as JPEG at 220 → 46 dpi | flatten |
| Text with images (incl. OCR'd scans) | Same image resampling; text and vectors untouched | flatten |
| Text and drawings | Lossless rewrite (font subsetting, dedupe) | shrink images, then flatten |

Each route walks a quality ladder. Output size grows roughly with dpi², so each miss predicts
the next step. After the first fit, it steps back up to find the best quality that still fits,
in about 2–5 Ghostscript runs. "Flatten" turns each page into a single JPEG
(`pdfimage24`); you can switch it off in Options. The result is never bigger than the input,
and its page count is checked before it's offered for download.

## Headshot sens finder

`/headshot-sens/` is a small 3D aim range for Valorant players. It tests five sensitivities
around the current one (×0.64 to ×1.56) in a shuffled, hidden order, fits a curve to the time
per headshot, and recommends a change only when the gain is larger than the run-to-run noise.
Turn speed uses Valorant's 0.07° per count.
The page is the game screen: `scene.js` draws the range with three.js, and `main.js` owns aim, timing
and scoring. Runs are kept in the browser's localStorage.

## Develop

```sh
npm install
npm run dev                                   # http://localhost:5173/compress-pdf/
node scripts/test-engine.mjs file.pdf 3       # run the pipeline in Node: file, limit in MB, [password]
npm run build                                 # static site in dist/
```

Hosting is Vercel (static, `vercel.json` sets caching and the CSP).

## License

AGPL-3.0-or-later. This project bundles [Ghostscript](https://www.ghostscript.com/) through the
[`@okathira/ghostpdl-wasm`](https://www.npmjs.com/package/@okathira/ghostpdl-wasm) WebAssembly
build, which is AGPL-licensed, so the source of this site stays public.
