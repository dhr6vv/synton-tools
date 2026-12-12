import '@fontsource-variable/inter';
import '../base.css';
import './app.css';

const $ = (sel, el = document) => el.querySelector(sel);
const MB = 1_000_000;

const ROUTE_NAMES = {
  'scan-bw': 'black and white scan',
  scan: 'photos or colour scan',
  mixed: 'text with images',
  text: 'text and drawings',
};

const fmt = (b) => {
  if (b >= 10 * MB) return (b / MB).toFixed(1) + ' MB';
  if (b >= MB) return (b / MB).toFixed(2) + ' MB';
  return Math.max(1, Math.round(b / 1000)) + ' KB';
};
const fmtLimit = (b) => (b / MB).toString().replace(/\.0+$/, '') + ' MB';
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

/* ---------------- settings ---------------- */

const limitBox = $('#limit');
const customField = $('#customField');
const customMB = $('#customMB');
const routeSel = $('#route');
const flattenBox = $('#flatten');

function restoreSettings() {
  const saved = store.get('synton.pdf.limit');
  if (saved) {
    const radio = limitBox.querySelector(`input[value="${saved}"]`);
    if (radio) radio.checked = true;
    else {
      limitBox.querySelector('input[value="custom"]').checked = true;
      customMB.value = saved;
    }
  }
  customField.hidden = limitBox.querySelector('input:checked').value !== 'custom';
}
restoreSettings();

limitBox.addEventListener('change', () => {
  const v = limitBox.querySelector('input:checked').value;
  customField.hidden = v !== 'custom';
  if (v === 'custom') customMB.focus();
  else store.set('synton.pdf.limit', v);
});
customMB.addEventListener('change', () => store.set('synton.pdf.limit', customMB.value));

function currentLimit() {
  const v = limitBox.querySelector('input:checked').value;
  const mb = v === 'custom' ? parseFloat(customMB.value) : parseFloat(v);
  return Math.round((Number.isFinite(mb) && mb > 0.05 ? mb : 3) * MB);
}

/* ---------------- worker ---------------- */

const note = $('#engineNote');
let worker;
let restarts = 0;
const listeners = new Map(); // job id -> handler

function engineDown() {
  note.textContent = "The compressor couldn't load. Check your connection, then reload the page.";
  note.className = 'drop-note bad';
}

function startWorker() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'ready') {
      note.textContent = 'Ready. Nothing is uploaded: your PDF stays on this device.';
      note.className = 'drop-note ready';
      return;
    }
    if (data.type === 'warm-failed') return engineDown();
    listeners.get(data.id)?.(data);
  };
  worker.onerror = () => {
    // the worker died (usually out of memory); fail whatever was running and start a fresh one
    for (const fn of listeners.values()) fn({ type: 'failed', error: 'crash' });
    listeners.clear();
    worker.terminate();
    if (++restarts > 3) return engineDown();
    startWorker();
  };
  worker.postMessage({ type: 'warm' });
}
startWorker();

/* ---------------- jobs ---------------- */

const jobsEl = $('#jobs');
const queue = [];
let running = false;
let nextId = 1;

function addFiles(files) {
  const batch = document.createDocumentFragment();
  const added = [];
  for (const file of files) {
    const job = { id: nextId++, file, log: [], prev: {} };
    job.el = document.createElement('article');
    job.el.className = 'job';
    job.el.innerHTML = `
      <div class="job-head">
        <div><p class="job-name"></p><p class="job-meta"></p></div>
        <div class="job-actions"></div>
      </div>
      <div class="job-body"></div>`;
    $('.job-name', job.el).textContent = file.name;
    setMeta(job);
    batch.append(job.el);
    added.push(job);
  }
  // newest batch on top, files inside it in the order they were picked
  jobsEl.prepend(batch);
  for (const job of added) {
    if (!/\.pdf$/i.test(job.file.name) && job.file.type !== 'application/pdf') {
      fail(job, `<strong>This isn't a PDF.</strong> Choose a file that ends in .pdf.`);
      continue;
    }
    enqueue(job);
  }
}

function setMeta(job, extra) {
  const bits = [fmt(job.file.size)];
  if (job.pages) bits.push(job.pages + (job.pages === 1 ? ' page' : ' pages'));
  if (job.route) bits.push(ROUTE_NAMES[job.route]);
  $('.job-meta', job.el).textContent = bits.join(', ') + (extra ? ' ' + extra : '');
}

function enqueue(job) {
  job.limit = currentLimit();
  job.opts = { target: job.limit, route: routeSel.value, allowFlatten: flattenBox.checked, password: job.password };
  job.log = [];
  job.prev = {};
  job.el.className = 'job';
  $('.job-actions', job.el).innerHTML = '';
  $('.job-body', job.el).innerHTML = `<div class="working"><p class="working-text">Waiting for the file ahead of it</p></div>`;
  queue.push(job);
  pump();
}

async function pump() {
  if (running || !queue.length) return;
  running = true;
  const job = queue.shift();
  await run(job);
  running = false;
  pump();
}

function run(job) {
  return new Promise(async (resolve) => {
    const body = $('.job-body', job.el);
    body.innerHTML = `<div class="working"><p class="working-text">Reading the PDF</p><div class="track-busy"></div></div>`;
    const text = $('.working-text', body);
    const started = Date.now();

    listeners.set(job.id, (msg) => {
      if (msg.type === 'step') {
        const e = msg.evt;
        if (e.kind === 'route') { job.route = e.route; job.pages = e.pages; setMeta(job); }
        if (e.kind === 'try') text.textContent = `Trying ${e.text.toLowerCase()}`;
        else if (e.kind === 'phase' || e.kind === 'info') text.textContent = e.text;
        if (e.kind === 'result') job.log.push(e);
        return;
      }
      listeners.delete(job.id);
      if (msg.type === 'done') {
        job.result = msg.result;
        job.secs = Math.round((Date.now() - started) / 1000);
        job.out = msg.out ? new Blob([msg.out], { type: 'application/pdf' }) : null;
        showResult(job);
      } else if (msg.type === 'failed') {
        showError(job, msg.error);
      }
      resolve();
    });

    let buf;
    try {
      buf = await job.file.arrayBuffer();
    } catch {
      listeners.delete(job.id);
      fail(job, `<strong>The file couldn't be opened.</strong> It may have been moved or deleted. Choose it again.`);
      return resolve();
    }
    worker.postMessage({ type: 'compress', id: job.id, buf, opts: job.opts }, [buf]);
  });
}

function positions(orig, out, limit) {
  const hi = Math.max(orig, limit * 1.25);
  const lo = Math.min(out, limit) * 0.35;
  const p = (v) => Math.max(0.015, Math.min(1, (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))));
  return { limit: p(limit), out: p(out), orig: p(orig) };
}

function describe(job) {
  const r = job.result;
  const lim = fmtLimit(job.limit);
  const saved = Math.min(99, Math.round((1 - r.size / job.file.size) * 100));
  if (r.already) {
    return r.unchanged
      ? `<strong>Already under ${lim}.</strong> It can't be made smaller without losing quality, so the download is your original file.`
      : `<strong>Already under ${lim}.</strong> Tidied up to ${fmt(r.size)} with no loss in quality.`;
  }
  if (r.unchanged) return `<strong>This file can't be made any smaller.</strong> The download is your original file.`;
  if (r.missed) {
    const tip = job.opts.allowFlatten
      ? 'Try a higher limit.'
      : 'Try a higher limit, or allow turning pages into pictures in Options.';
    return `<strong>Couldn't get under ${lim}.</strong> This is the smallest version possible: ${fmt(r.size)}, ${saved}% smaller. ${tip}`;
  }
  const lead = `<strong>${saved}% smaller.</strong>`;
  switch (r.how) {
    case 'images':
      return r.route === 'scan'
        ? `${lead} Pages resized to ${r.dpi} dpi.`
        : `${lead} Text and lines kept sharp. Images resized to ${r.dpi} dpi.`;
    case 'bw':
      return `${lead} Pages turned into crisp black and white at ${r.dpi} dpi.`;
    case 'flatten':
      return `${lead} Pages turned into pictures at ${r.dpi} dpi. Text can no longer be selected or searched.`;
    default:
      return `${lead} Cleaned up with no loss in quality.`;
  }
}

function outName(name) {
  return name.replace(/\.pdf$/i, '') + '-compressed.pdf';
}

function showResult(job) {
  const r = job.result;
  const fits = r.size <= job.limit;
  job.el.className = 'job ' + (fits ? 'fits' : 'missed');
  const pos = positions(job.file.size, r.size, job.limit);
  const body = $('.job-body', job.el);
  body.innerHTML = `
    <div class="size" style="--limit:${pos.limit * 100}%;--result:${pos.orig * 100}%">
      <span class="size-label limit">${fmtLimit(job.limit)} limit</span>
      <div class="size-track"><div class="size-result"></div><div class="size-limit"></div></div>
      <span class="size-label out">${fmt(r.size)}</span>
      ${r.already ? '' : `<span class="size-label orig">was ${fmt(job.file.size)}</span>`}
    </div>
    <p class="job-msg">${describe(job)}</p>
    <div class="job-foot"></div>`;
  // one deliberate motion: the result slides from the original size down to where it landed
  const bar = $('.size', body);
  requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty('--result', pos.out * 100 + '%')));

  const actions = $('.job-actions', job.el);
  const blob = job.out || job.file;
  const a = document.createElement('a');
  a.className = 'btn primary';
  a.textContent = 'Download';
  a.href = URL.createObjectURL(blob);
  a.download = job.out ? outName(job.file.name) : job.file.name;
  actions.append(a);

  const foot = $('.job-foot', body);
  const compare = button('Compare page 1', 'quiet', () => openCompare(job));
  foot.append(compare);
  if (!fits) foot.append(button('Try again with current settings', 'quiet', () => enqueue(job)));
  if (job.log.length) {
    const d = document.createElement('details');
    d.className = 'log';
    d.innerHTML = `<summary>What it tried</summary><ol>${job.log.map((e) => {
      const verdict = e.size == null ? 'failed' : e.fits ? `<span class="fit">${fmt(e.size)}, fits</span>` : `${fmt(e.size)}, too big`;
      return `<li>${esc(e.text)}: ${verdict}</li>`;
    }).join('')}<li>Took ${job.secs} s</li></ol>`;
    foot.append(d);
  }
}

function button(label, kind, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn ' + kind;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function fail(job, html, extra) {
  job.el.className = 'job failed';
  $('.job-actions', job.el).innerHTML = '';
  const body = $('.job-body', job.el);
  body.innerHTML = `<p class="job-msg">${html}</p><div class="job-foot"></div>`;
  if (extra) $('.job-foot', body).append(extra);
}

function showError(job, code) {
  if (code === 'password') {
    const wrong = !!job.password;
    fail(job, wrong
      ? `<strong>That password didn't work.</strong> Check it and try again.`
      : `<strong>This PDF is locked with a password.</strong> Enter it to compress the file. The password stays on this device.`);
    const form = document.createElement('form');
    form.className = 'unlock';
    form.innerHTML = `<label class="sr-only" for="pw${job.id}">PDF password</label>
      <input type="password" id="pw${job.id}" autocomplete="off" placeholder="PDF password" required />
      <button class="btn primary" type="submit">Unlock and compress</button>`;
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      job.password = form.querySelector('input').value;
      enqueue(job);
    });
    $('.job-foot', job.el).replaceWith(form);
    form.querySelector('input').focus();
    return;
  }
  const retry = button('Try again', 'quiet', () => enqueue(job));
  const messages = {
    unreadable: `<strong>This file couldn't be read.</strong> It may be damaged, or it isn't really a PDF.`,
    verify: `<strong>The result failed its check, so it wasn't kept.</strong> Try again, or pick a different method in Options.`,
    crash: `<strong>The compressor ran out of memory.</strong> Very large files can do this, especially on phones. Try on a computer, or close other tabs and try again.`,
  };
  fail(job, messages[code] || messages.crash, retry);
}

/* ---------------- compare ---------------- */

const dialog = $('#compare');
const canvas = $('#compareCanvas');
const wait = $('#compareWait');
let comparing = null;

function drawPreview() {
  if (!comparing) return;
  const which = dialog.querySelector('input[name="which"]:checked').value;
  const img = comparing.prev[which];
  if (!img) {
    wait.hidden = false;
    wait.textContent = img === null ? "This page couldn't be shown." : 'Rendering page 1';
    canvas.hidden = true;
    return;
  }
  wait.hidden = true;
  canvas.hidden = false;
  canvas.width = img.w;
  canvas.height = img.h;
  canvas.style.width = img.w / Math.min(window.devicePixelRatio || 1, 1.5) + 'px';
  canvas.getContext('2d').putImageData(new ImageData(img.rgba, img.w, img.h), 0, 0);
}

async function requestPreview(job, which) {
  if (which in job.prev) return;
  job.prev[which] = undefined;
  const src = which === 'before' || !job.out ? job.file : job.out;
  const buf = await src.arrayBuffer();
  const pid = `${job.id}-${which}-${Date.now()}`;
  listeners.set(pid, (msg) => {
    listeners.delete(pid);
    job.prev[which] = msg.type === 'preview' ? msg.img : null;
    if (comparing === job) drawPreview();
  });
  worker.postMessage({ type: 'preview', id: pid, which, buf, dpi: 110, password: job.password }, [buf]);
}

function openCompare(job) {
  comparing = job;
  $('#compareTitle').textContent = `${job.file.name}, page 1`;
  dialog.querySelector('input[value="after"]').checked = true;
  canvas.classList.add('fit');
  dialog.showModal();
  drawPreview();
  requestPreview(job, 'after').then(() => requestPreview(job, 'before'));
}
dialog.addEventListener('change', drawPreview);
canvas.addEventListener('click', () => canvas.classList.toggle('fit'));
dialog.addEventListener('close', () => { comparing = null; });
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

/* ---------------- file input & drop ---------------- */

const input = $('#file');
const drop = $('#drop');
input.addEventListener('change', () => {
  addFiles([...input.files]);
  input.value = '';
});
let depth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { depth++; drop.classList.add('over'); } });
window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  depth = 0;
  drop.classList.remove('over');
  addFiles([...e.dataTransfer.files]);
});
