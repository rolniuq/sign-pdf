'use strict';
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const FONT64 = '__FONT__';

// All positions are in "view units": PDF points, y down, as the page is displayed.
const state = { bytes: null, fileName: '', pages: [], lines: [], sigSource: null, sig: null, place: null, date: null };

const pad = n => String(n).padStart(2, '0');
const now = new Date();
$('date').value = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;

function say(text, kind = '') { $('msg').textContent = text; $('msg').className = kind; }

const ruler = document.createElement('canvas').getContext('2d');
function textWidth(text, size) { ruler.font = '100px Arimo'; return ruler.measureText(text).width * size / 100; }

// ---------- PDF ----------
async function loadPdf(file) {
  say('Opening PDF…');
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Same parser that will write the file, so problems show up now and not at save time.
    await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
    const doc = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    const pages = [], lines = [];
    for (let i = 0; i < doc.numPages; i++) {
      const page = await doc.getPage(i + 1);
      const view = page.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      const scale = Math.min(3, 2400 / view.width);
      const hi = page.getViewport({ scale });
      canvas.width = Math.floor(hi.width); canvas.height = Math.floor(hi.height);
      await page.render({ canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport: hi }).promise;
      pages.push({ view, canvas, scale });
      lines.push(...toLines((await page.getTextContent()).items, view, i));
    }
    Object.assign(state, { bytes, fileName: file.name, pages, lines, place: null, date: null });
    $('pdfName').textContent = file.name;
    $('find').value = '';
    $('who').hidden = false;
    buildPages(); listNames(); draw();
    const signed = new TextDecoder('latin1').decode(bytes).includes('/ByteRange');
    say(signed ? 'This PDF has a digital signature. Saving a new copy will make it invalid.' : '', signed ? 'err' : '');
  } catch (e) {
    console.error(e);
    say(/encrypt|password/i.test(e.name + e.message) ? 'This PDF is password-protected. Unlock it first, then try again.' : 'Could not open this PDF. The file may be damaged.', 'err');
  }
}

function toLines(items, view, page) {
  const parts = items.filter(t => t.str.trim()).map(t => {
    const m = pdfjsLib.Util.transform(view.transform, t.transform);
    return { text: t.str, x: m[4], base: m[5], w: t.width, size: Math.hypot(m[2], m[3]), upright: Math.abs(m[1]) < 0.01 && m[0] > 0 };
  }).filter(t => t.upright).sort((a, b) => Math.abs(a.base - b.base) > 2 ? a.base - b.base : a.x - b.x);
  const out = [];
  for (const p of parts) {
    const l = out.find(l => Math.abs(l.base - p.base) < 2 && p.x - (l.x + l.w) < p.size && p.x - (l.x + l.w) > -2);
    if (l) {
      if (p.x - (l.x + l.w) > p.size * 0.15 && !l.text.endsWith(' ')) l.text += ' ';
      l.text += p.text; l.w = p.x + p.w - l.x;
    } else out.push({ ...p, page });
  }
  for (const l of out) l.text = l.text.normalize('NFC');
  return out;
}

function listNames() {
  const plain = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  const q = plain($('find').value.trim());
  const found = [];
  for (const line of state.lines) {
    const m = line.text.match(/(?:họ\s*(?:và\s*)?tên|name)\s*:\s*(.*\p{L}.*)$/iu);
    if (q ? plain(line.text).includes(q) : m) found.push({ line, label: m ? m[1].trim() : line.text.trim() });
  }
  const shown = found.slice(0, 20).map(({ line, label }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${label} (page ${line.page + 1})`;
    b.onclick = () => {
      for (const o of $('names').children) o.setAttribute('aria-pressed', o === b);
      placeAt(line);
    };
    return b;
  });
  $('names').replaceChildren(...shown);
  if (!shown.length) {
    const p = document.createElement('p');
    p.className = 'mute';
    p.textContent = q ? 'That name is not in this PDF.' : 'No signature lines found.';
    $('names').append(p);
  }
}

// Put the signature in the gap above the name and the date on the date line near it.
function placeAt(line) {
  const same = state.lines.filter(l => l.page === line.page && l !== line && l.x < line.x + line.w && l.x + l.w > line.x);
  const top = line.base - line.size * 0.8;
  const above = same.map(l => l.base + l.size * 0.25).filter(y => y <= top && top - y < 120);
  const gap = above.length ? top - Math.max(...above) - 2 : 45;
  const h = Math.max(14, Math.min(45, gap));
  state.place = { page: line.page, cx: line.x + line.w / 2, bottom: top - 1, h, maxW: 140 };

  const dots = /[.…_][.…_\/\s]{4,}[.…_]/;
  const slot = same.filter(l => Math.abs(l.base - line.base) < 45 && /ngày|date/i.test(l.text) && dots.test(l.text))
    .sort((a, b) => Math.abs(a.base - line.base) - Math.abs(b.base - line.base))[0];
  if (slot) {
    const m = slot.text.match(dots);
    const k = slot.w / textWidth(slot.text, 1);
    const x = slot.x + textWidth(slot.text.slice(0, m.index), 1) * k;
    const w = textWidth(m[0], 1) * k;
    const box = { x: x - 0.3, y: slot.base - slot.size * 0.8, w: w + 0.8, h: slot.size * 1.05 };
    state.date = { page: line.page, x, slotW: w, base: slot.base, size: slot.size, cover: { ...box, color: colorAt(line.page, box) } };
  } else {
    state.date = { page: line.page, x: line.x, base: line.base + line.size * 1.4, size: line.size, cover: null };
  }
  $('size').value = state.date.size;
  draw();
  state.pages[line.page].svg.querySelector('.item')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// Left edge of the date: centred in the dotted slot when there is one and it fits.
function dateX() {
  const d = state.date;
  return d.x + Math.max(0, ((d.slotW || 0) - textWidth($('date').value, d.size)) / 2);
}

// Most common pixel in the area = its background colour.
function colorAt(page, b) {
  const { canvas, scale: s } = state.pages[page];
  const d = canvas.getContext('2d').getImageData(b.x * s, b.y * s, Math.max(1, b.w * s), Math.max(1, b.h * s)).data;
  const count = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const key = `${d[i]},${d[i + 1]},${d[i + 2]}`;
    count.set(key, (count.get(key) || 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
}

// ---------- Signature image ----------
async function loadSig(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    state.sigSource = { img: g.getImageData(0, 0, c.width, c.height) };
    state.sigSource.diff = inkMap(state.sigSource.img);
    $('sigName').textContent = file.name;
    $('sigOpts').hidden = false;
    say('');
    makeSig();
  } catch (e) {
    console.error(e);
    say('Could not read this image. Use a PNG or JPG.', 'err');
  }
}

// How much darker each pixel is than the paper around it. Paper brightness is
// estimated per block, so shadows and grey paper drop out.
function inkMap({ data, width: W, height: H }) {
  const B = 48, bw = Math.ceil(W / B), bh = Math.ceil(H / B), out = new Uint8Array(W * H);
  for (let ch = 0; ch < 3; ch++) {
    const paper = new Float32Array(bw * bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      const hist = new Uint32Array(256); let n = 0;
      for (let y = by * B; y < Math.min(H, by * B + B); y++) for (let x = bx * B; x < Math.min(W, bx * B + B); x++) { hist[data[(y * W + x) * 4 + ch]]++; n++; }
      let v = 255, acc = 0;
      while (v > 0 && (acc += hist[v]) < n * 0.25) v--;
      paper[by * bw + bx] = v;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(bw - 1, x / B - 0.5)), fy = Math.max(0, Math.min(bh - 1, y / B - 0.5));
      const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      const p = (paper[y0 * bw + x0] * (1 - tx) + paper[y0 * bw + x1] * tx) * (1 - ty) + (paper[y1 * bw + x0] * (1 - tx) + paper[y1 * bw + x1] * tx) * ty;
      const i = y * W + x, d = p - data[i * 4 + ch];
      if (d > out[i]) out[i] = d;
    }
  }
  return out;
}

// Keep the pen strokes; drop specks and dark things at the edge of the photo.
function strokes(diff, W, H, limit) {
  const label = new Int32Array(W * H), parts = [];
  for (let s = 0; s < diff.length; s++) {
    if (label[s] || diff[s] < limit) continue;
    const id = parts.length + 1, stack = [s], p = { id, n: 0, x0: W, y0: H, x1: 0, y1: 0 };
    label[s] = id;
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i / W) | 0;
      p.n++; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * W + nx;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && !label[j] && diff[j] >= limit) { label[j] = id; stack.push(j); }
      }
    }
    parts.push(p);
  }
  const inner = parts.filter(p => p.x0 > 1 && p.y0 > 1 && p.x1 < W - 2 && p.y1 < H - 2);
  const total = parts.reduce((a, p) => a + p.n, 0);
  const pool = inner.reduce((a, p) => a + p.n, 0) > total * 0.3 ? inner : parts;
  if (!pool.length) return null;
  const biggest = Math.max(...pool.map(p => p.n));
  const big = pool.filter(p => p.n >= biggest * 0.08);
  const b = { x0: Math.min(...big.map(p => p.x0)), y0: Math.min(...big.map(p => p.y0)), x1: Math.max(...big.map(p => p.x1)), y1: Math.max(...big.map(p => p.y1)) };
  const m = 0.1 * Math.max(b.x1 - b.x0, b.y1 - b.y0);
  const keep = pool.filter(p => p.n > 5 && p.x0 >= b.x0 - m && p.x1 <= b.x1 + m && p.y0 >= b.y0 - m && p.y1 <= b.y1 + m);
  return { label, ids: new Set(keep.map(p => p.id)), box: [Math.min(...keep.map(p => p.x0)), Math.min(...keep.map(p => p.y0)), Math.max(...keep.map(p => p.x1)), Math.max(...keep.map(p => p.y1))] };
}

function makeSig() {
  if (!state.sigSource) return;
  const { img, diff } = state.sigSource, W = img.width, H = img.height, low = +$('sens').value;
  const s = strokes(diff, W, H, low + 5);
  if (!s) { state.sig = null; $('preview').removeAttribute('src'); say('No pen strokes found. Try moving "Clean-up" to the left.', 'err'); draw(); return; }
  if ($('msg').textContent.startsWith('No pen strokes')) say('');

  let rgb;
  if ($('color').value) rgb = [1, 3, 5].map(i => parseInt($('color').value.slice(i, i + 2), 16));
  else {
    const ch = [[], [], []];
    for (let i = 0; i < diff.length; i++) if (s.ids.has(s.label[i]) && diff[i] > low + 40) for (let c = 0; c < 3; c++) ch[c].push(img.data[i * 4 + c]);
    rgb = ch.map(a => a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 0);
  }
  const [x0, y0, x1, y1] = s.box, w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = new ImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y + y0) * W + x + x0, o = (y * w + x) * 4;
    out.data.set(rgb, o);
    out.data[o + 3] = s.ids.has(s.label[i]) ? Math.max(0, Math.min(255, (diff[i] - low) * 255 / 60)) : 0;
  }
  const flat = document.createElement('canvas'); flat.width = w; flat.height = h;
  flat.getContext('2d').putImageData(out, 0, 0);

  const r = +$('bold').value * Math.max(w, h) / 500, m = Math.ceil(r) + 1;
  const c = document.createElement('canvas'); c.width = w + 2 * m; c.height = h + 2 * m;
  const g = c.getContext('2d');
  g.drawImage(flat, m, m);
  if (r) for (let a = 0; a < 16; a++) g.drawImage(flat, m + r * Math.cos(a * Math.PI / 8), m + r * Math.sin(a * Math.PI / 8));
  state.sig = { url: c.toDataURL('image/png'), aspect: c.width / c.height };
  $('preview').src = state.sig.url;
  draw();
}

// ---------- Page view ----------
function el(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.append(e);
  return e;
}

function buildPages() {
  $('pages').replaceChildren(...state.pages.map((p, i) => {
    const d = document.createElement('div');
    d.className = 'page';
    d.style.cssText = `width:min(100%,${p.view.width * 1.6}px);aspect-ratio:${p.view.width}/${p.view.height}`;
    p.svg = el('svg', { viewBox: `0 0 ${p.view.width} ${p.view.height}` });
    p.svg.addEventListener('click', e => {
      if (e.target !== p.svg) return;
      const pt = toView(p.svg, e);
      for (const o of $('names').children) o.setAttribute('aria-pressed', false);
      const h = state.place ? sigBox().h : 40;
      state.place = { page: i, cx: pt.x, bottom: pt.y + h / 2, h, maxW: 1e4 };
      if (!state.date || state.date.page !== i) {
        state.date = { page: i, x: pt.x - 25, base: pt.y + h / 2 + 14, size: 10, cover: null };
        $('size').value = 10;
      }
      draw();
    });
    d.append(p.canvas, p.svg);
    return d;
  }));
}

function toView(svg, e) { return new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); }

function sigBox() {
  const p = state.place, a = state.sig?.aspect ?? 2.5;
  const w = Math.min(p.maxW, p.h * a), h = w / a;
  return { x: p.cx - w / 2, y: p.bottom - (p.h + h) / 2, w, h };
}

function draw() {
  const active = document.activeElement?.dataset?.kind;
  for (const p of state.pages) p.svg.replaceChildren();
  const { place, date, sig } = state, text = $('date').value;
  if (date && $('useDate').checked && text) {
    const svg = state.pages[date.page].svg;
    if (date.cover && $('cover').checked) {
      const c = date.cover;
      el('rect', { x: c.x, y: c.y, width: c.w, height: c.h, fill: `rgb(${c.color})`, 'pointer-events': 'none' }, svg);
    }
    const g = el('g', { class: 'item', tabindex: 0, 'data-kind': 'date', role: 'img', 'aria-label': 'Date, use arrow keys to move' }, svg);
    el('text', { x: dateX(), y: date.base, 'font-size': date.size, 'font-family': 'Arimo' }, g).textContent = text;
    el('rect', { class: 'box', x: dateX() - 1, y: date.base - date.size, width: textWidth(text, date.size) + 2, height: date.size * 1.3 }, g);
    drag(g, svg, (dx, dy) => { date.x += dx; date.base += dy; });
  }
  if (place) {
    const svg = state.pages[place.page].svg, b = sigBox();
    const g = el('g', { class: 'item', tabindex: 0, 'data-kind': 'sig', role: 'img', 'aria-label': 'Signature, use arrow keys to move' }, svg);
    if (sig) el('image', { href: sig.url, x: b.x, y: b.y, width: b.w, height: b.h }, g);
    el('rect', { class: 'box', x: b.x, y: b.y, width: b.w, height: b.h }, g);
    drag(g, svg, (dx, dy) => { place.cx += dx; place.bottom += dy; });
    const grip = el('rect', { class: 'grip', x: b.x + b.w - 2, y: b.y + b.h - 2, width: 5, height: 5 }, g);
    drag(grip, svg, dx => {
      const now = sigBox(), w = Math.max(10, now.w + dx), h = w * now.h / now.w;
      Object.assign(place, { cx: now.x + w / 2, bottom: now.y + h, h, maxW: 1e4 });
    });
  }
  if (active) document.querySelector(`[data-kind=${active}]`)?.focus({ preventScroll: true });
  $('save').disabled = !(state.bytes && sig && place);
}

function drag(node, svg, move) {
  node.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    node.closest('.item').focus({ preventScroll: true });
    let last = toView(svg, e);
    const onMove = e => { const p = toView(svg, e); move(p.x - last.x, p.y - last.y); last = p; draw(); };
    const stop = () => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
    addEventListener('pointermove', onMove); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  });
  if (node.classList.contains('item')) node.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const k = e.shiftKey ? 5 : 0.5;
    move(d[0] * k, d[1] * k); draw();
  });
}

// ---------- Save ----------
async function save() {
  $('save').disabled = true;
  say('Saving…');
  try {
    const { PDFDocument, degrees, rgb } = PDFLib;
    const doc = await PDFDocument.load(state.bytes, { updateMetadata: false });
    const { place, date, sig } = state, text = $('date').value;
    // Bottom-left corner as displayed -> PDF space, turned to match page rotation.
    const at = (page, x, y) => {
      const v = state.pages[page].view, [px, py] = v.convertToPdfPoint(x, y);
      return { x: px, y: py, rotate: degrees(v.rotation) };
    };
    if (date && $('useDate').checked && text) {
      const page = doc.getPage(date.page), c = date.cover;
      if (c && $('cover').checked) page.drawRectangle({ ...at(date.page, c.x, c.y + c.h), width: c.w, height: c.h, color: rgb(...c.color.map(v => v / 255)) });
      doc.registerFontkit(fontkit);
      const font = await doc.embedFont(FONT64, { subset: false });
      page.drawText(text, { ...at(date.page, dateX(), date.base), size: date.size, font });
    }
    const b = sigBox(), image = await doc.embedPng(sig.url);
    doc.getPage(place.page).drawImage(image, { ...at(place.page, b.x, b.y + b.h), width: b.w, height: b.h });
    const url = URL.createObjectURL(new Blob([await doc.save()], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url; a.download = state.fileName.replace(/\.pdf$/i, '') + ' - signed.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    say('Signed PDF downloaded. The original is unchanged.', 'ok');
  } catch (e) {
    console.error(e);
    say('Could not save the PDF. Turn off "Add the date" and try again.', 'err');
  }
  $('save').disabled = false;
}

// ---------- Events ----------
const take = f => /pdf$/i.test(f.type || f.name) ? loadPdf(f) : loadSig(f);
for (const id of ['pdf', 'sig']) $(id).onchange = e => { if (e.target.files[0]) take(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
addEventListener('drop', async e => { e.preventDefault(); document.body.classList.remove('drag'); for (const f of [...e.dataTransfer.files]) await take(f); });
for (const id of ['bold', 'sens', 'color']) $(id).oninput = makeSig;
for (const id of ['date', 'useDate', 'cover']) $(id).oninput = draw;
$('size').oninput = () => { if (state.date) { state.date.size = +$('size').value; draw(); } };
$('find').oninput = listNames;
$('save').onclick = save;
document.fonts.load('10px Arimo').then(draw);
