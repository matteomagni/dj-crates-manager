'use strict';
/* DJ Crates Manager – web app. Dati su Google Sheets tramite Apps Script. */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const LS_CFG = 'cd.cfg';
const LS_DATA = 'cd.data';
const EMPTY = { tunes: [], discs: [], crates: [], manual: [] };

const state = {
  cfg: JSON.parse(localStorage.getItem(LS_CFG) || '{}'),
  data: JSON.parse(localStorage.getItem(LS_DATA) || 'null') || EMPTY,
  flow: { step: 'search', mode: 'barcode' }, // procedura "Aggiungi disco"
  lists: {},                                 // ricerca e ordinamento per ogni lista
};

// ------------------------------------------------------------ backend

async function api(action, payload = {}) {
  if (!state.cfg.url) throw new Error('Prima collega il foglio Google in Impostazioni');
  let res;
  try {
    res = await fetch(state.cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // niente preflight CORS
      body: JSON.stringify({ key: state.cfg.key, action, ...payload }),
    });
  } catch (e) {
    throw new Error(navigator.onLine ? 'Server non raggiungibile' : 'Sei offline');
  }
  if (!res.ok) throw new Error('Errore del server (' + res.status + ')');
  let j;
  try { j = await res.json(); } catch (e) { throw new Error('Risposta non valida: controlla l\'URL dello script'); }
  if (!j.ok) throw new Error(j.error || 'Errore sconosciuto');
  return j.result;
}

function setData(d) {
  state.data = { ...EMPTY, ...d };
  localStorage.setItem(LS_DATA, JSON.stringify(state.data));
}

/** Scrittura: mostra l'attesa, salva i dati aggiornati restituiti dal server. */
async function write(action, payload, msg = 'Salvo…') {
  busy(msg);
  try {
    const d = await api(action, payload);
    setData(d);
    return d;
  } finally {
    busy(false);
  }
}

// ------------------------------------------------------------ interfaccia di base

function busy(msg) {
  $('#busy').hidden = !msg;
  $('#busy-msg').textContent = msg || '';
}

let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (err ? ' err' : '');
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, err ? 5000 : 2500);
}

async function safe(fn) {
  try { return await fn(); } catch (e) { busy(false); toast(e.message, true); }
}

function modal(html, cls = '') {
  const el = document.createElement('div');
  el.className = 'modal ' + cls;
  el.innerHTML = `<div class="sheet">${html}</div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => { if (e.target === el && !cls.includes('full')) close(); });
  function close() { el.remove(); }
  return { el, close };
}

function setTitle(t) { $('#title').textContent = t; }

// ------------------------------------------------------------ generi e liste

/** Normalizza i generi per confrontarli: minuscolo, senza spazi. "Italo Disco" = "italodisco". */
const normG = (s) => String(s || '').toLowerCase().split(',').map((x) => x.replace(/\s+/g, '')).filter(Boolean);
/** Generi sempre in minuscolo, per mostrarli e per confrontarli. */
const splitG = (s) => String(s || '').split(',').map((x) => x.trim().replace(/\s+/g, ' ').toLowerCase()).filter(Boolean);
const cleanG = (s) => [...new Set(splitG(s))].join(', ');
const fmtBpm = (v) => (v === '' || v == null || isNaN(Number(v)) || Number(v) <= 0)
  ? '' : String(Math.round(Number(v) * 10) / 10);

function allGenres() {
  const m = new Map();
  state.data.tunes.forEach((t) => splitG(t.generi).forEach((g) => {
    const k = g.toLowerCase().replace(/\s+/g, '');
    if (!m.has(k)) m.set(k, g);
  }));
  return [...m.values()].sort((a, b) => a.localeCompare(b));
}

function crateTunes(c) {
  const tunes = state.data.tunes;
  if (c.tipo === 'dinamica') {
    const rule = normG(c.regola);
    return tunes.filter((t) => normG(t.generi).some((g) => rule.includes(g)));
  }
  const ids = new Set(state.data.manual.filter((m) => m.crate_id === c.crate_id).map((m) => m.track_id));
  return tunes.filter((t) => ids.has(t.track_id));
}

function filterSort(list, q, desc) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const out = list.filter((t) => {
    if (!words.length) return true;
    const hay = [t.titolo, t.artista, t.generi, t.disco, t.posizione, t.in, t.out].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const val = (t) => (fmtBpm(t.bpm) === '' ? null : Number(t.bpm));
  out.sort((a, b) => {
    const x = val(a), y = val(b);
    if (x === null && y === null) return String(a.titolo).localeCompare(String(b.titolo));
    if (x === null) return 1;   // pezzi senza BPM sempre in fondo
    if (y === null) return -1;
    return desc ? y - x : x - y;
  });
  return out;
}

function tags(generi) {
  return splitG(generi).map((g) => `<span class="tag">${esc(g)}</span>`).join('');
}

function tuneRow(t, extra = '') {
  const b = fmtBpm(t.bpm);
  return `<li class="tune" data-id="${esc(t.track_id)}">
    <div class="info">
      <div class="l1">${t.posizione ? `<span class="pos">${esc(t.posizione)}</span>` : ''}<span class="title">${esc(t.titolo)}</span><span class="artist">${esc(t.artista)}</span></div>
      <div class="l2">${tags(t.generi)}${esc(t.disco)}</div>
      ${t.in || t.out ? `<div class="inout">${t.in ? `<span><b>IN</b> ${esc(t.in)}</span>` : ''}${t.out ? `<span><b>OUT</b> ${esc(t.out)}</span>` : ''}</div>` : ''}
    </div>
    <div class="bpm ${b ? '' : 'none'}">${b || '–'}</div>${extra}</li>`;
}

/**
 * Lista di pezzi con ricerca testuale e ordinamento per BPM (crescente di default).
 * key: identifica la lista per ricordare ricerca e ordinamento.
 */
function mountList(root, key, getList, { extra, onRow, onExtra, emptyMsg } = {}) {
  const st = state.lists[key] || (state.lists[key] = { q: '', desc: false });
  root.innerHTML = `
    <div class="toolbar">
      <input type="search" placeholder="Cerca titolo, artista, genere…" value="${esc(st.q)}" aria-label="Cerca">
      <button class="btn sort" aria-label="Ordina per BPM">BPM ${st.desc ? '↓' : '↑'}</button>
    </div>
    <p class="count"></p>
    <ul class="tunes"></ul>`;
  const ul = $('.tunes', root);
  const draw = () => {
    const all = getList();
    const list = filterSort(all, st.q, st.desc);
    $('.count', root).textContent = st.q ? `${list.length} di ${all.length} pezzi` : `${all.length} pezzi`;
    ul.innerHTML = list.length
      ? list.map((t) => tuneRow(t, extra ? extra(t) : '')).join('')
      : `<li class="empty">${esc(st.q ? 'Nessun pezzo corrisponde alla ricerca' : (emptyMsg || 'Nessun pezzo'))}</li>`;
  };
  $('input', root).addEventListener('input', (e) => { st.q = e.target.value; draw(); });
  $('.sort', root).addEventListener('click', (e) => {
    st.desc = !st.desc;
    e.currentTarget.textContent = 'BPM ' + (st.desc ? '↓' : '↑');
    draw();
  });
  ul.addEventListener('click', (e) => {
    const li = e.target.closest('.tune');
    if (!li) return;
    const btn = e.target.closest('[data-act]');
    if (btn && onExtra) onExtra(li.dataset.id, btn.dataset.act, btn);
    else if (onRow) onRow(li.dataset.id);
  });
  draw();
  return draw;
}

/** Campi IN / OUT: come entra e come esce il pezzo (testo libero). */
function inOutFields(t) {
  return `<div class="inout-f">
    <div><label class="f">IN</label><input type="text" data-k="in" value="${esc(t.in)}" placeholder="es. 16 battute"></div>
    <div><label class="f">OUT</label><input type="text" data-k="out" value="${esc(t.out)}" placeholder="es. break, sfuma"></div>
  </div>`;
}

// ------------------------------------------------------------ tap tempo

function openTap(start) {
  return new Promise((resolve) => {
    const m = modal(`
      <div class="tap-wrap">
        <h2>Tap tempo</h2>
        <p class="hint">Fai partire il disco e tocca il cerchio a tempo, sulla cassa.</p>
        <div class="tap-bpm" id="tv">${esc(fmtBpm(start) || '–')}</div>
        <div class="tap-n" id="tn"></div>
        <button class="tap-btn" id="tb">TAP</button>
        <div class="row">
          <button class="btn small" data-k="half">÷2</button>
          <button class="btn small" data-k="dbl">×2</button>
          <button class="btn small" data-k="rst">Azzera</button>
        </div>
        <div class="actions">
          <button class="btn" data-k="cancel">Annulla</button>
          <button class="btn primary" data-k="use">Usa questo BPM</button>
        </div>
      </div>`);
    let times = [];
    let bpm = Number(start) > 0 ? Number(start) : null;
    const show = () => {
      $('#tv', m.el).textContent = bpm ? bpm.toFixed(1) : '–';
      $('#tn', m.el).textContent = times.length > 1 ? `${times.length} battute` : (times.length ? 'continua…' : '');
    };
    const tap = () => {
      const now = performance.now();
      if (times.length && now - times[times.length - 1] > 2000) times = []; // pausa lunga: ricomincia
      times.push(now);
      if (times.length > 16) times.shift();
      if (times.length >= 2) bpm = 60000 / ((times[times.length - 1] - times[0]) / (times.length - 1));
      if (navigator.vibrate) navigator.vibrate(8);
      show();
    };
    $('#tb', m.el).addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
    const key = (e) => { if (e.code === 'Space') { e.preventDefault(); tap(); } };
    document.addEventListener('keydown', key);
    const done = (v) => { document.removeEventListener('keydown', key); m.close(); resolve(v); };
    m.el.addEventListener('click', (e) => {
      const k = e.target.closest('[data-k]')?.dataset.k;
      if (!k) return;
      if (k === 'half' && bpm) bpm /= 2;
      if (k === 'dbl' && bpm) bpm *= 2;
      if (k === 'rst') { times = []; bpm = null; }
      if (k === 'cancel') return done(null);
      if (k === 'use') return done(bpm ? Math.round(bpm * 10) / 10 : null);
      times = k === 'rst' ? [] : times;
      show();
    });
    show();
  });
}

// ------------------------------------------------------------ scansione codice a barre

async function startScan() {
  if (!('BarcodeDetector' in window)) {
    toast('Questo browser non sa leggere i codici a barre: scrivi il codice a mano', true);
    return;
  }
  let detector;
  try {
    detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
  } catch (e) {
    toast('Lettura codici a barre non disponibile', true);
    return;
  }
  const m = modal(`
    <div class="scanner">
      <video playsinline muted></video>
      <div class="frame"></div>
      <div class="bar"><p>Inquadra il codice a barre del disco</p>
        <button class="btn" data-k="stop">Chiudi</button></div>
    </div>`, 'full');
  let stream, done = false;
  const stop = () => {
    done = true;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    m.close();
  };
  $('[data-k=stop]', m.el).addEventListener('click', stop);
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
  } catch (e) {
    stop();
    toast('Non riesco ad aprire la fotocamera: controlla i permessi', true);
    return;
  }
  const video = $('video', m.el);
  video.srcObject = stream;
  await video.play().catch(() => {});
  const tick = async () => {
    if (done) return;
    try {
      const codes = await detector.detect(video);
      if (codes.length) {
        const code = codes[0].rawValue;
        if (navigator.vibrate) navigator.vibrate(60);
        stop();
        safe(() => doSearch('barcode', code));
        return;
      }
    } catch (e) { /* frame non pronto */ }
    setTimeout(tick, 200);
  };
  tick();
}

// ------------------------------------------------------------ procedura "Aggiungi disco"

async function doSearch(mode, value) {
  value = String(value || '').trim();
  if (!value) return toast('Scrivi cosa cercare', true);
  busy('Cerco su Discogs…');
  const results = await api('search', { mode, value });
  busy(false);
  state.flow = { step: 'results', mode, value, scanned: mode === 'barcode' ? value.replace(/\D/g, '') : '', results };
  if (results.length === 1) return openRelease(results[0].id);
  renderScan();
}

async function openRelease(id) {
  busy('Carico la tracklist…');
  const rel = await api('release', { id });
  busy(false);
  state.flow = { ...state.flow, step: 'release', release: rel, selected: [] };
  renderScan();
}

/** Riapre un disco già in collezione, senza richiamare Discogs. */
function openStoredDisc(discId) {
  const d = state.data.discs.find((x) => x.disc_id === discId);
  if (!d) return toast('Disco non trovato', true);
  state.flow = {
    step: 'release', mode: 'barcode', scanned: '', results: null, selected: [],
    release: {
      discogs_id: d.discogs_id, artista: d.artista, titolo: d.titolo, etichetta: d.etichetta,
      catno: d.catno, anno: d.anno, copertina: d.copertina, stili: splitG(d.stili),
      barcode: d.barcode, formato: '', tracks: d.tracks || [],
    },
  };
  if (location.hash !== '#scan') location.hash = '#scan'; else renderScan();
}

function inCollection(rel, t) {
  const id = 'dg' + rel.discogs_id;
  return state.data.tunes.find((x) => x.disc_id === id && String(x.posizione) === String(t.posizione));
}

async function goReview() {
  const f = state.flow;
  const rel = f.release;
  const picked = f.selected.map((i) => rel.tracks[i]);
  if (!picked.length) return toast('Seleziona almeno un pezzo', true);
  f.review = picked.map((t) => ({
    posizione: t.posizione, titolo: t.titolo, artista: t.artista,
    generi: cleanG((rel.stili || []).join(',')), bpm: '', in: '', out: '', fonte: '',
  }));
  busy('Cerco i BPM…');
  try {
    const bpms = await api('bpm', { barcode: f.scanned || rel.barcode, tracks: f.review });
    bpms.forEach((b, i) => { if (b) { f.review[i].bpm = b.bpm; f.review[i].fonte = b.fonte; } });
  } catch (e) {
    toast('BPM automatici non disponibili: usa il tap tempo', true);
  }
  busy(false);
  f.step = 'review';
  renderScan();
}

function renderScan() {
  const f = state.flow;
  const v = $('#view');
  setTitle('Aggiungi disco');

  if (f.step === 'search' || (f.step === 'results' && !f.results)) {
    const ph = { barcode: 'Codice a barre (es. 5099749442726)', catno: 'N° di catalogo (es. PRL 12345)', text: 'Artista e titolo' };
    v.innerHTML = `
      <button class="btn primary big" id="scan">◉ Scansiona il codice a barre</button>
      <h3>Oppure cerca</h3>
      <div class="seg" id="mode">
        <button data-m="barcode">Codice</button><button data-m="catno">N° catalogo</button><button data-m="text">Testo</button>
      </div>
      <form id="sf" class="row" style="margin-top:10px">
        <input class="grow" type="text" id="sv" autocomplete="off" value="${esc(f.value || '')}">
        <button class="btn primary">Cerca</button>
      </form>
      <p class="hint">I vinili più vecchi spesso non hanno il codice a barre: cerca il numero di catalogo stampato sull'etichetta.</p>`;
    const setMode = (m) => {
      f.mode = m;
      $$('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
      $('#sv').placeholder = ph[m];
      $('#sv').inputMode = m === 'barcode' ? 'numeric' : 'text';
    };
    setMode(f.mode || 'barcode');
    $('#mode').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); });
    $('#scan').addEventListener('click', startScan);
    $('#sf').addEventListener('submit', (e) => { e.preventDefault(); safe(() => doSearch(f.mode, $('#sv').value)); });
    return;
  }

  if (f.step === 'results') {
    v.innerHTML = `
      <div class="row" style="margin-bottom:12px">
        <button class="btn small" id="back">← Nuova ricerca</button>
        <span class="hint grow">“${esc(f.value)}”</span>
      </div>
      ${f.results.length ? `<p class="hint">${f.results.length} stampe trovate: scegli la tua.</p>
      <ul class="results">${f.results.map((r) => `
        <li data-id="${r.id}">
          ${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy">` : '<div class="thumb-ph"></div>'}
          <div><div class="t">${esc(r.title)}</div>
          <div class="m">${esc([r.label, r.catno, r.year, r.country].filter(Boolean).join(' · '))}</div>
          <div class="m">${esc(r.format)}</div></div>
        </li>`).join('')}</ul>`
      : '<div class="empty">Nessun risultato su Discogs. Prova con il numero di catalogo o con artista e titolo.</div>'}`;
    $('#back').addEventListener('click', () => { state.flow = { step: 'search', mode: f.mode }; renderScan(); });
    $$('.results li').forEach((li) => li.addEventListener('click', () => safe(() => openRelease(li.dataset.id))));
    return;
  }

  if (f.step === 'release') {
    const rel = f.release;
    v.innerHTML = `
      <div class="row" style="margin-bottom:12px">
        <button class="btn small" id="back">← Indietro</button>
      </div>
      <div class="release-head">
        ${rel.copertina ? `<img src="${esc(rel.copertina)}" alt="">` : '<div class="thumb-ph" style="width:96px;height:96px"></div>'}
        <div><div class="t">${esc(rel.artista)} – ${esc(rel.titolo)}</div>
          <div class="m">${esc([rel.etichetta, rel.catno, rel.anno].filter(Boolean).join(' · '))}</div>
          <div class="m">${esc(rel.formato || '')}</div>
          <div class="chips">${splitG((rel.stili || []).join(',')).map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div></div>
      </div>
      <h3>Quali pezzi suonerai?</h3>
      <ul class="tracks">${rel.tracks.map((t, i) => {
        const has = inCollection(rel, t);
        const sel = f.selected.includes(i);
        return `<li class="${has ? 'has' : ''} ${sel ? 'sel' : ''}">
          <input type="checkbox" data-i="${i}" ${sel ? 'checked' : ''} ${has ? 'disabled' : ''} aria-label="Seleziona ${esc(t.titolo)}">
          <span class="pos">${esc(t.posizione)}</span>
          <span class="tt">${esc(t.titolo)}${t.artista !== rel.artista ? `<br><span class="dur">${esc(t.artista)}</span>` : ''}
            ${has ? '<br><span class="badge">✓ già in All Tunes</span>' : ''}</span>
          <span class="dur">${esc(t.durata)}</span></li>`;
      }).join('')}</ul>
      <button class="btn primary big" id="next" ${f.selected.length ? '' : 'disabled'}>Avanti (${f.selected.length})</button>`;
    $('#back').addEventListener('click', () => {
      state.flow = f.results && f.results.length > 1 ? { ...f, step: 'results' } : { step: 'search', mode: f.mode };
      renderScan();
    });
    $('.tracks').addEventListener('click', (e) => {
      const li = e.target.closest('li');
      if (!li) return;
      const cb = $('input', li);
      if (cb.disabled) return;
      if (e.target !== cb) cb.checked = !cb.checked;
      const i = Number(cb.dataset.i);
      f.selected = cb.checked ? [...new Set([...f.selected, i])] : f.selected.filter((x) => x !== i);
      li.classList.toggle('sel', cb.checked);
      $('#next').disabled = !f.selected.length;
      $('#next').textContent = `Avanti (${f.selected.length})`;
    });
    $('#next').addEventListener('click', () => safe(goReview));
    return;
  }

  if (f.step === 'review') {
    const genres = allGenres();
    v.innerHTML = `
      <div class="row" style="margin-bottom:12px">
        <button class="btn small" id="back">← Selezione</button>
        <span class="hint grow">${esc(f.release.artista)} – ${esc(f.release.titolo)}</span>
      </div>
      <datalist id="gl">${genres.map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
      <div class="review">${f.review.map((t, i) => `
        <div class="card" data-i="${i}">
          <div class="pos">${esc(t.posizione)}</div>
          <label class="f">Titolo</label><input type="text" data-k="titolo" value="${esc(t.titolo)}">
          <label class="f">Artista</label><input type="text" data-k="artista" value="${esc(t.artista)}">
          <label class="f">Generi (separati da virgola)</label><input type="text" data-k="generi" list="gl" autocapitalize="none" class="g-in" value="${esc(t.generi)}">
          <label class="f">BPM</label>
          <div class="bpm-in"><input type="text" inputmode="decimal" data-k="bpm" value="${esc(fmtBpm(t.bpm))}" placeholder="non trovato">
            <button class="btn" data-tap>Tap tempo</button></div>
          <div class="src">${t.fonte ? 'BPM da ' + esc(t.fonte) + ': verificalo sul tuo disco' : 'BPM non trovato online: usa il tap tempo'}</div>
          ${inOutFields(t)}
        </div>`).join('')}</div>
      <button class="btn primary big" id="save" style="margin-top:16px">Salva in All Tunes (${f.review.length})</button>`;
    const sync = () => $$('.review .card').forEach((card) => {
      const t = f.review[Number(card.dataset.i)];
      $$('[data-k]', card).forEach((inp) => { t[inp.dataset.k] = inp.value; });
    });
    $('#back').addEventListener('click', () => { sync(); f.step = 'release'; renderScan(); });
    $$('[data-tap]').forEach((b) => b.addEventListener('click', async () => {
      const card = b.closest('.card');
      const inp = $('[data-k=bpm]', card);
      const val = await openTap(inp.value);
      if (val) { inp.value = fmtBpm(val); $('.src', card).textContent = 'BPM dal tap tempo'; }
    }));
    $('#save').addEventListener('click', () => safe(async () => {
      sync();
      const rel = f.release;
      await write('saveDisc', {
        disc: { ...rel, barcode: f.scanned || rel.barcode },
        tracks: f.review.map((t) => ({ ...t, generi: cleanG(t.generi), bpm: String(t.bpm).replace(',', '.') })),
      });
      toast(`${f.review.length === 1 ? 'Pezzo salvato' : f.review.length + ' pezzi salvati'} in All Tunes`);
      state.flow = { step: 'search', mode: f.mode };
      location.hash = '#tunes';
    }));
  }
}

// ------------------------------------------------------------ modifica di un pezzo

function openTuneEditor(id) {
  const t = state.data.tunes.find((x) => x.track_id === id);
  if (!t) return;
  const manual = state.data.crates.filter((c) => c.tipo === 'manuale');
  const mine = new Set(state.data.manual.filter((m) => m.track_id === id).map((m) => m.crate_id));
  const m = modal(`
    <h2>Modifica pezzo</h2>
    <p class="hint">${esc(t.posizione)} · ${esc(t.disco)}</p>
    <datalist id="gl2">${allGenres().map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
    <label class="f">Titolo</label><input type="text" data-k="titolo" value="${esc(t.titolo)}">
    <label class="f">Artista</label><input type="text" data-k="artista" value="${esc(t.artista)}">
    <label class="f">Generi (separati da virgola)</label><input type="text" data-k="generi" list="gl2" autocapitalize="none" class="g-in" value="${esc(t.generi)}">
    <label class="f">BPM</label>
    <div class="bpm-in"><input type="text" inputmode="decimal" data-k="bpm" value="${esc(fmtBpm(t.bpm))}">
      <button class="btn" data-a="tap">Tap tempo</button></div>
    ${inOutFields(t)}
    ${manual.length ? `<label class="f">Crate manuali</label>
      <div class="chips">${manual.map((c) => `<label class="chip"><input type="checkbox" value="${esc(c.crate_id)}" ${mine.has(c.crate_id) ? 'checked' : ''}> ${esc(c.nome)}</label>`).join('')}</div>` : ''}
    <div class="actions">${t.spotify ? `<a class="btn small" href="${esc(t.spotify)}" target="_blank" rel="noopener">Spotify</a>` : ''}
      ${t.youtube ? `<a class="btn small" href="${esc(t.youtube)}" target="_blank" rel="noopener">YouTube</a>` : ''}
      <button class="btn small" data-a="disc">Apri disco</button></div>
    <div class="actions">
      <button class="btn danger" data-a="del">Elimina</button>
      <button class="btn" data-a="cancel">Annulla</button>
      <button class="btn primary" data-a="save">Salva</button>
    </div>`);
  m.el.addEventListener('click', (e) => safe(async () => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'cancel') return m.close();
    if (a === 'tap') {
      const inp = $('[data-k=bpm]', m.el);
      const val = await openTap(inp.value);
      if (val) inp.value = fmtBpm(val);
      return;
    }
    if (a === 'disc') { m.close(); return openStoredDisc(t.disc_id); }
    if (a === 'del') {
      if (!confirm(`Eliminare “${t.titolo}” da All Tunes e da tutte le crate?`)) return;
      await write('deleteTune', { track_id: id }, 'Elimino…');
      m.close(); toast('Pezzo eliminato'); route();
      return;
    }
    if (a === 'save') {
      const tune = { track_id: id };
      $$('[data-k]', m.el).forEach((inp) => { tune[inp.dataset.k] = inp.value; });
      tune.generi = cleanG(tune.generi);
      const crate_ids = $$('.chips input:checked', m.el).map((c) => c.value);
      await write('updateTune', { tune, crate_ids });
      m.close(); toast('Salvato'); route();
    }
  }));
}

// ------------------------------------------------------------ aggiungere pezzi alle crate

/** Crate manuali che contengono il pezzo. */
const tuneCrateIds = (id) => new Set(state.data.manual.filter((m) => m.track_id === id).map((m) => m.crate_id));

/** Bottone accanto a ogni pezzo: "+" o quante crate manuali lo contengono. */
function crateBtn(t) {
  const n = tuneCrateIds(t.track_id).size;
  return `<button class="btn small add-c ${n ? 'in' : ''}" data-act="crate" aria-label="Aggiungi a una crate">${n ? '✓' + n : '+'}</button>`;
}

/**
 * Mette uno o più pezzi in una o più crate manuali, o in una crate nuova.
 * Con un solo pezzo, togliere la spunta lo toglie dalla crate.
 */
function openAddToCrate(ids, after) {
  const single = ids.length === 1;
  const t = single ? state.data.tunes.find((x) => x.track_id === ids[0]) : null;
  if (single && !t) return;
  const manual = state.data.crates.filter((c) => c.tipo === 'manuale');
  const dyn = state.data.crates.filter((c) => c.tipo === 'dinamica');
  const inside = (c) => {
    const s = new Set(state.data.manual.filter((m) => m.crate_id === c.crate_id).map((m) => m.track_id));
    return ids.filter((id) => s.has(id)).length;
  };
  const had = new Map(manual.map((c) => [c.crate_id, inside(c)]));
  const m = modal(`
    <h2>Aggiungi a crate</h2>
    <p class="hint">${single ? `<b>${esc(t.titolo)}</b> – ${esc(t.artista)}` : `<b>${ids.length} pezzi</b> selezionati`}</p>
    ${manual.length ? `<ul class="pick-c">${manual.map((c) => {
      const n = had.get(c.crate_id);
      const all = n === ids.length;
      return `<li><label><input type="checkbox" value="${esc(c.crate_id)}" ${all ? 'checked' : ''} ${all && !single ? 'disabled' : ''}>
        <span class="grow">${esc(c.nome)}${!single && n ? `<br><span class="r">${all ? 'già tutti dentro' : n + ' già dentro'}</span>` : ''}</span>
        <span class="r">${crateTunes(c).length}</span></label></li>`;
    }).join('')}</ul>`
      : '<p class="hint">Non hai ancora crate manuali: creane una qui sotto.</p>'}
    <label class="f">Nuova crate</label>
    <input type="text" id="nc" placeholder="Nome, es. Warm up">
    ${dyn.length ? `<p class="hint">Le crate dinamiche (${dyn.map((c) => esc(c.nome)).join(', ')}) si riempiono da sole con i generi: per metterci un pezzo, aggiungi il genere nella sua scheda.</p>` : ''}
    <div class="actions"><button class="btn" data-a="cancel">Annulla</button>
      <button class="btn primary" data-a="ok">Salva</button></div>`);
  m.el.addEventListener('click', (e) => safe(async () => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') return m.close();
    if (a !== 'ok') return;
    const checked = new Set($$('.pick-c input:checked:not(:disabled)', m.el).map((c) => c.value));
    const add = manual.filter((c) => checked.has(c.crate_id) && had.get(c.crate_id) < ids.length);
    const rm = single ? manual.filter((c) => !checked.has(c.crate_id) && had.get(c.crate_id)) : [];
    const nome = $('#nc', m.el).value.trim();
    if (!add.length && !rm.length && !nome) return m.close();
    for (const c of add) await write('addToCrate', { crate_id: c.crate_id, track_ids: ids }, `Aggiungo a “${c.nome}”…`);
    for (const c of rm) await write('removeFromCrate', { crate_id: c.crate_id, track_id: ids[0] }, `Tolgo da “${c.nome}”…`);
    if (nome) await write('createCrate', { nome, tipo: 'manuale', track_ids: ids }, 'Creo la crate…');
    m.close();
    const names = [...add.map((c) => c.nome), ...(nome ? [nome] : [])];
    const what = single ? 'Aggiunto' : `${ids.length} pezzi aggiunti`;
    toast(names.length ? `${what} a ${names.join(', ')}` : 'Crate aggiornate');
    if (after) after();
  }));
  $('#nc', m.el).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('[data-a=ok]', m.el).click(); });
}

// ------------------------------------------------------------ playlist su Spotify e YouTube

/** Testo normalizzato per confrontare titoli: minuscolo, senza accenti, 12" → 12inch. */
function normT(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[“”″]|''/g, '"').replace(/(\d+)\s*(?:"|-?\s*inch(?:es)?\b)/g, '$1inch')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}
const words = (s) => normT(s).split(' ').filter((w) => w.length > 1);

/** Titolo senza le indicazioni di versione: "Love Train (Extended Mix)" → "Love Train". */
const baseTitle = (s) => String(s || '').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\s+-\s+.*$/, '').replace(/\s+/g, ' ').trim() || String(s || '');
/** Testo tra parentesi: "(Larry Levan Mix)" → "larry levan mix". */
const parenText = (s) => (String(s || '').match(/\((.*?)\)|\[(.*?)\]/g) || []).map((x) => normT(x)).join(' ');

/** Tipi di versione riconosciuti nei titoli. */
const VERSIONS = {
  long: /\b(extended|12inch|club (mix|version)|maxi|long (version|mix)|full (length|version)|disco (mix|version)|special (disco )?(mix|version)|original (mix|version)|album version|vocal mix)\b/,
  short: /\b(radio (edit|mix|version)|7inch|single (edit|version|mix)|short (edit|version)|(?<!re )edit)\b/,
  remix: /\b(remix|rmx|rework|re edit|reedit|bootleg|mashup)\b/,
  dub: /\bdub\b/,
  instr: /\b(instrumental|inst)\b/,
  acap: /\b(a ?cappella|acapella)\b/,
  live: /\b(live|concert|en vivo)\b/,
  medley: /\b(medley|megamix|full album|nonstop|non stop|dj mix|mixed by|continuous mix)\b/,
  bad: /\b(karaoke|cover|tribute|made famous|in the style of|8d|sped up|slowed|nightcore|reverb|lyrics?|tutorial|re recorded|rerecorded)\b/,
};
const versionsOf = (txt) => new Set(Object.keys(VERSIONS).filter((k) => VERSIONS[k].test(normT(txt))));

const secs = (d) => {
  const p = String(d || '').split(':').map(Number);
  if (p.length < 2 || p.some(isNaN)) return 0;
  return p.reduce((a, x) => a * 60 + x, 0);
};
const fmtDur = (s) => (s ? Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0') : '');

/** Durata del pezzo sul disco (dalla tracklist di Discogs), in secondi. */
function tuneDur(t) {
  const d = state.data.discs.find((x) => x.disc_id === t.disc_id);
  const tr = d && (d.tracks || []).find((x) => String(x.posizione) === String(t.posizione));
  return tr ? secs(tr.durata) : 0;
}
function tuneYear(t) {
  const d = state.data.discs.find((x) => x.disc_id === t.disc_id);
  return d ? Number(String(d.anno).slice(0, 4)) || 0 : 0;
}

/**
 * Quanto un risultato (Spotify o YouTube) somiglia al pezzo del disco.
 * Titolo e artista devono corrispondere; poi conta la versione: quella scritta sul disco
 * se c'è (Dub, Larry Levan Mix…), altrimenti preferisce quella lunga (extended, 12");
 * radio edit e 7" vanno bene, live, cover, karaoke e mix lunghi no. Se Discogs dà la durata, vince il risultato con la durata più vicina.
 */
const GOOD = 35; // sotto questo punteggio il pezzo non entra da solo nella playlist
function scoreCand(t, c) {
  const base = words(baseTitle(t.titolo));
  const cTitle = normT(c.title);
  const cAll = normT([c.title, c.artist, c.channel].join(' '));
  if (!base.length) return -100;
  const hit = base.filter((w) => cTitle.includes(w)).length / base.length;
  let s = hit === 1 ? 40 : 60 * hit - 30;
  const arts = words(String(t.artista).split(/,|&| feat\.? | ft\.? | and | vs\.? /i)[0]);
  const aHit = arts.length ? arts.filter((w) => cAll.includes(w)).length / arts.length : 1;
  s += aHit >= 0.5 ? 25 : -25;
  // la versione scritta sul disco
  const want = versionsOf(t.titolo);
  const have = versionsOf(c.title.replace(/\[?(official|audio|video|hq|hd|remaster(ed)?)[^\])]*\]?/gi, ' '));
  const pt = words(parenText(t.titolo)).filter((w) => !['mix', 'version', 'the', 'original'].includes(w));
  const ptHit = pt.length > 0 && pt.filter((w) => cTitle.includes(w)).length / pt.length >= 0.6;
  if (pt.length) s += ptHit ? 30 : -10; // es. "(Larry Levan Mix)": quel mix e non un altro
  // radio edit e 7" non sono scartati: valgono come una versione qualsiasi
  const pen = { long: 15, short: 0, remix: -20, dub: -15, instr: -15, acap: -30, live: -35, medley: -50, bad: -70 };
  Object.keys(pen).forEach((k) => {
    if (want.has(k)) s += have.has(k) ? 20 : (k === 'long' ? -10 : -15);
    else if (have.has(k) && !(ptHit && ['long', 'remix', 'dub'].includes(k))) s += pen[k];
  });
  // live, cover, karaoke e mix lunghi: scartati anche se la durata torna (si possono scegliere a mano)
  if (['live', 'bad', 'medley'].some((k) => have.has(k) && !want.has(k))) return Math.min(Math.round(s), GOOD - 50);
  // la durata del disco, se la conosciamo
  const target = tuneDur(t);
  if (c.dur) {
    if (target) {
      const d = Math.abs(c.dur - target);
      s += d <= 8 ? 30 : d <= 20 ? 20 : d <= 45 ? 8 : -Math.min(40, d / 8);
    } else if (!want.has('short')) {
      s += Math.max(-10, Math.min(12, (c.dur - 240) / 30)); // senza durata: meglio la più lunga
    }
    if (c.dur > 900 && (!target || target < 600)) s -= 50;   // album interi, mixati
  }
  const y = tuneYear(t);
  if (y && c.year) { const d = Math.abs(Number(c.year) - y); s += d === 0 ? 8 : d <= 2 ? 4 : 0; }
  if (c.channel && / - topic$/i.test(c.channel)) s += 10;  // audio ufficiale su YouTube
  if (/official (music )?video|videoclip/i.test(c.title)) s -= 5; // spesso montato più corto
  return Math.round(s);
}

// ---------- Spotify (accesso con PKCE: nessun segreto nella web app)

const LS_SP = 'cd.spotify';
const LS_SP_PKCE = 'cd.spotify.pkce';
const SP_SCOPES = 'playlist-modify-private playlist-modify-public';
const redirectUri = () => location.origin + location.pathname;
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const spIdOf = (url) => (String(url || '').match(/track[/:]([A-Za-z0-9]{22})/) || [])[1] || '';
const ytIdOf = (url) => (String(url || '').match(/(?:v=|youtu\.be\/)([\w-]{11})/) || [])[1] || '';

async function spLogin(resume) {
  const id = state.cfg.spotifyId;
  if (!id) throw new Error('Inserisci il Client ID di Spotify in Impostazioni');
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const st = b64url(crypto.getRandomValues(new Uint8Array(12)));
  localStorage.setItem(LS_SP_PKCE, JSON.stringify({ verifier, state: st, resume }));
  location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: id, response_type: 'code', redirect_uri: redirectUri(),
    code_challenge_method: 'S256', code_challenge: challenge, scope: SP_SCOPES, state: st,
  });
}

async function spToken(body) {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: state.cfg.spotifyId, ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Accesso a Spotify non riuscito: ' + (j.error_description || j.error || r.status));
  const old = JSON.parse(localStorage.getItem(LS_SP) || '{}');
  const tok = { access: j.access_token, refresh: j.refresh_token || old.refresh, exp: Date.now() + (j.expires_in - 60) * 1000 };
  localStorage.setItem(LS_SP, JSON.stringify(tok));
  return tok;
}

/** Di ritorno da Spotify con ?code=…: prende il token e riapre la crate da cui eri partito. */
async function spCallback() {
  const p = new URLSearchParams(location.search);
  if (!p.has('code') && !p.has('error')) return null;
  const pk = JSON.parse(localStorage.getItem(LS_SP_PKCE) || 'null');
  localStorage.removeItem(LS_SP_PKCE);
  history.replaceState(null, '', location.pathname + (pk && pk.resume ? '#crate/' + encodeURIComponent(pk.resume) : location.hash));
  if (!pk || p.get('state') !== pk.state) return null;
  if (p.has('error')) { toast('Accesso a Spotify annullato', true); return null; }
  busy('Collego Spotify…');
  try { await spToken({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: redirectUri(), code_verifier: pk.verifier }); }
  finally { busy(false); }
  return pk.resume;
}

async function spAccess() {
  let tok = JSON.parse(localStorage.getItem(LS_SP) || 'null');
  if (tok && tok.exp > Date.now()) return tok.access;
  if (tok && tok.refresh) {
    try { return (await spToken({ grant_type: 'refresh_token', refresh_token: tok.refresh })).access; } catch (e) { /* rifà l'accesso */ }
  }
  return null;
}

async function sp(path, opt = {}) {
  const access = await spAccess();
  if (!access) throw new Error('Spotify scollegato: riprova per accedere di nuovo');
  for (let tries = 0; ; tries++) {
    const r = await fetch('https://api.spotify.com/v1' + path, {
      ...opt, headers: { Authorization: 'Bearer ' + access, ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (r.status === 429 && tries < 3) { await new Promise((ok) => setTimeout(ok, 1000 * (Number(r.headers.get('Retry-After')) || 2))); continue; }
    if (r.status === 401) { localStorage.removeItem(LS_SP); throw new Error('Spotify scollegato: riprova per accedere di nuovo'); }
    if (r.status === 403) throw new Error('Spotify ha rifiutato la richiesta: serve un account Premium, aggiunto tra gli utenti dell\'app nella Dashboard di Spotify');
    if (!r.ok) throw new Error('Spotify ' + r.status);
    return r.status === 204 ? null : r.json();
  }
}

const spCand = (x) => ({
  id: x.id, uri: x.uri, url: (x.external_urls && x.external_urls.spotify) || 'https://open.spotify.com/track/' + x.id,
  title: x.name, artist: (x.artists || []).map((a) => a.name).join(', '),
  album: x.album ? x.album.name : '', year: x.album ? String(x.album.release_date || '').slice(0, 4) : '',
  dur: Math.round((x.duration_ms || 0) / 1000),
});

async function spSearch(t) {
  const clean = (s) => String(s).replace(/["':]/g, ' ').replace(/\s+/g, ' ').trim();
  const art = clean(String(t.artista).split(/,|&| feat\.? /i)[0]);
  const base = clean(baseTitle(t.titolo));
  const seen = new Map();
  // prima titolo e artista esatti, poi il titolo completo (con la versione), poi testo libero
  for (const q of [`track:${base} artist:${art}`, `${clean(t.titolo)} ${art}`, `${base} ${art}`]) {
    const j = await sp('/search?' + new URLSearchParams({ q, type: 'track', limit: 10 }));
    ((j.tracks && j.tracks.items) || []).forEach((x) => { if (x && !seen.has(x.id)) seen.set(x.id, spCand(x)); });
    if ([...seen.values()].some((c) => scoreCand(t, c) >= GOOD + 30)) break;
  }
  const saved = spIdOf(t.spotify);
  if (saved && !seen.has(saved)) {
    try { seen.set(saved, spCand(await sp('/tracks/' + saved))); } catch (e) { /* link non più valido */ }
  }
  return [...seen.values()];
}

// ---------- YouTube (tramite lo script, con l'account Google del foglio)

const ytQuery = (t) => `${String(t.artista).split(/,|&/)[0].trim()} ${t.titolo}`;

// ---------- scheda della playlist

/** Bottone "Playlist" di una crate: scegli il servizio, controlla le versioni trovate, crea. */
function openPlaylist(c, list, svc) {
  const m = modal(`
    <h2>Playlist da “${esc(c.nome)}”</h2>
    <div id="pl-body">
      <p class="hint">${list.length} pezzi, nell'ordine della crate. Per ogni pezzo cerco la versione del disco
        (extended, 12", dub…), poi puoi controllare le scelte prima di creare la playlist.</p>
      <div class="pl-svc">
        <button class="btn big sp" data-svc="spotify">Spotify</button>
        <button class="btn big yt" data-svc="youtube">YouTube</button>
      </div>
    </div>
    <div class="actions"><button class="btn" data-a="cancel">Chiudi</button></div>`, 'pl');
  m.el.addEventListener('click', (e) => {
    if (e.target.closest('[data-a=cancel]')) return m.close();
    const b = e.target.closest('[data-svc]');
    if (b) safe(() => plSearch(m, c, list, b.dataset.svc));
  });
  if (svc) safe(() => plSearch(m, c, list, svc));
}

async function plSearch(m, c, list, svc) {
  if (!list.length) throw new Error('La crate è vuota');
  if (svc === 'spotify' && !(await spAccess())) return spLogin(c.crate_id);
  const rows = list.map((t) => ({ t, cands: [], pick: -1, err: '' }));
  const pickBest = (r) => {
    r.cands.forEach((x) => { x.score = scoreCand(r.t, x); });
    const saved = svc === 'spotify' ? spIdOf(r.t.spotify) : ytIdOf(r.t.youtube);
    r.cands.sort((a, b) => (b.id === saved) - (a.id === saved) || b.score - a.score);
    r.saved = !!saved && r.cands[0] && r.cands[0].id === saved;
    r.pick = r.cands.length && (r.saved || r.cands[0].score >= GOOD) ? 0 : -1;
  };
  if (svc === 'spotify') {
    let n = 0;
    const queue = [...rows];
    const worker = async () => {
      for (let r; (r = queue.shift());) {
        busy(`Cerco su Spotify… ${++n}/${rows.length}`);
        r.cands = await spSearch(r.t);
        pickBest(r);
      }
    };
    try { await Promise.all([worker(), worker(), worker()]); } finally { busy(false); }
  } else {
    // i video scelti in passato non si cercano di nuovo: le ricerche su YouTube sono 100 al giorno
    const saved = rows.filter((r) => ytIdOf(r.t.youtube));
    const todo = rows.filter((r) => !ytIdOf(r.t.youtube));
    try {
      if (saved.length) {
        busy('Recupero i video già scelti…');
        const info = await api('ytVideos', { ids: saved.map((r) => ytIdOf(r.t.youtube)) });
        saved.forEach((r, i) => { if (info[i]) r.cands = [info[i]]; else todo.push(r); });
      }
      for (let i = 0; i < todo.length; i += 10) {
        busy(`Cerco su YouTube… ${Math.min(i + 10, todo.length)}/${todo.length}`);
        const chunk = todo.slice(i, i + 10);
        const res = await api('ytSearch', { queries: chunk.map((r) => ytQuery(r.t)) });
        chunk.forEach((r, j) => { r.cands = res[j].cands || []; r.err = res[j].error || ''; });
        if (res.some((x) => x.error)) { toast(res.find((x) => x.error).error, true); todo.slice(i + 10).forEach((r) => { r.err = 'non cercato'; }); break; }
      }
    } finally { busy(false); }
    rows.forEach(pickBest);
  }
  plReview(m, c, rows, svc);
}

function plReview(m, c, rows, svc) {
  const name = svc === 'spotify' ? 'Spotify' : 'YouTube';
  const opt = (x, i, r) => `<option value="${i}" ${r.pick === i ? 'selected' : ''}>${esc(
    [x.title, svc === 'spotify' ? x.artist : x.channel, svc === 'spotify' ? [x.album, x.year].filter(Boolean).join(' ') : '', fmtDur(x.dur)]
      .filter(Boolean).join(' · '))}${x.score >= GOOD + 30 ? ' ★' : ''}</option>`;
  const body = $('#pl-body', m.el);
  const draw = () => {
    const n = rows.filter((r) => r.pick >= 0).length;
    body.innerHTML = `
      <p class="hint">★ = versione molto probabile. Controlla le righe gialle: lì non ho trovato una versione sicura.
        Tocca ▶ per ascoltare.</p>
      <ul class="pl-rows">${rows.map((r, i) => {
        const x = r.cands[r.pick];
        const warn = r.pick < 0 || (!r.saved && x.score < GOOD + 30);
        const d = tuneDur(r.t);
        return `<li class="${warn ? 'warn' : ''}" data-i="${i}">
          <div class="l1">${r.t.posizione ? `<span class="pos">${esc(r.t.posizione)}</span>` : ''}<span class="title">${esc(r.t.titolo)}</span>
            <span class="artist">${esc(r.t.artista)}${d ? ' · ' + fmtDur(d) : ''}</span></div>
          <div class="row">
            <select class="grow" aria-label="Versione per ${esc(r.t.titolo)}">${r.cands.map((x, k) => opt(x, k, r)).join('')}
              <option value="-1" ${r.pick < 0 ? 'selected' : ''}>${r.cands.length ? '— non mettere —' : (r.err ? '— ' + esc(r.err) + ' —' : '— non trovato —')}</option></select>
            ${x ? `<a class="btn small" href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="Ascolta">▶</a>` : ''}
          </div>${r.saved && r.pick === 0 ? '<div class="r">scelta salvata l\'ultima volta</div>' : ''}</li>`;
      }).join('')}</ul>
      <label class="f">Nome della playlist</label>
      <input type="text" id="pl-name" value="${esc(state.plName || c.nome)}">
      <button class="btn primary big" id="pl-go" ${n ? '' : 'disabled'} style="margin-top:12px">Crea playlist su ${name} (${n})</button>
      <p class="hint">La playlist è privata. Le versioni scelte restano salvate nel foglio (colonna ${svc}) per la prossima volta.</p>`;
  };
  draw();
  body.onchange = (e) => {
    const li = e.target.closest('li[data-i]');
    if (!li || e.target.tagName !== 'SELECT') return;
    rows[Number(li.dataset.i)].pick = Number(e.target.value);
    state.plName = $('#pl-name', m.el).value;
    draw();
  };
  body.onclick = (e) => {
    if (e.target.id === 'pl-go') safe(() => plCreate(m, c, rows, svc, $('#pl-name', m.el).value.trim() || c.nome));
  };
}

async function plCreate(m, c, rows, svc, title) {
  const chosen = rows.filter((r) => r.pick >= 0).map((r) => ({ t: r.t, x: r.cands[r.pick] }));
  const description = `Dalla crate “${c.nome}” di DJ Crates Manager`;
  let url, note = '';
  busy(`Creo la playlist su ${svc === 'spotify' ? 'Spotify' : 'YouTube'}…`);
  try {
    if (svc === 'spotify') {
      const pl = await sp('/me/playlists', { method: 'POST', body: JSON.stringify({ name: title, description, public: false }) });
      const uris = chosen.map((r) => r.x.uri);
      for (let i = 0; i < uris.length; i += 100) {
        await sp(`/playlists/${pl.id}/items`, { method: 'POST', body: JSON.stringify({ uris: uris.slice(i, i + 100) }) });
      }
      url = (pl.external_urls && pl.external_urls.spotify) || 'https://open.spotify.com/playlist/' + pl.id;
    } else {
      const r = await api('ytPlaylist', { title, description, ids: chosen.map((r) => r.x.id) });
      url = r.url;
      if (r.added < r.total) note = `Aggiunti ${r.added} video su ${r.total}. ${r.error}`;
    }
  } finally { busy(false); }
  state.plName = '';
  // ricorda le versioni scelte (se non riesce, pazienza: la playlist c'è già)
  const links = chosen.filter((r) => r.x.url !== r.t[svc]).map((r) => ({ track_id: r.t.track_id, [svc]: r.x.url }));
  if (links.length) api('saveLinks', { links }).then(setData).catch(() => {});
  $('#pl-body', m.el).innerHTML = `
    <p><b>Playlist “${esc(title)}” creata</b> con ${chosen.length} pezzi.</p>
    ${note ? `<p class="hint">${esc(note)}</p>` : ''}
    <a class="btn primary big" id="pl-open" href="${esc(url)}" target="_blank" rel="noopener">Apri su ${svc === 'spotify' ? 'Spotify' : 'YouTube'}</a>`;
}

// ------------------------------------------------------------ viste

function renderTunes() {
  setTitle('All Tunes');
  const v = $('#view');
  const sel = state.tunesSel; // null = selezione multipla spenta, altrimenti Set di track_id
  v.innerHTML = `
    <div class="row sel-head">
      ${sel ? `<button class="btn small" id="sel-all">Tutti</button>
        <span class="hint grow" id="sel-n"></span>
        <button class="btn small" id="sel-off">Fine</button>`
      : `<span class="grow"></span><button class="btn small" id="sel-on">☑ Seleziona</button>`}
    </div>
    <div id="list"></div>
    ${sel ? '<div class="sel-bar"><button class="btn primary big" id="sel-add" disabled>Aggiungi a crate</button></div>' : ''}`;
  const done = () => { state.tunesSel = null; renderTunes(); };
  if (!sel) {
    $('#sel-on').addEventListener('click', () => { state.tunesSel = new Set(); renderTunes(); });
    const redraw = mountList($('#list'), 'all', () => state.data.tunes, {
      extra: crateBtn,
      onExtra: (tid) => openAddToCrate([tid], redraw),
      onRow: openTuneEditor,
      emptyMsg: 'Ancora nessun pezzo: aggiungi il primo disco dalla scheda Aggiungi',
    });
    return;
  }
  const upd = () => {
    $('#sel-n').textContent = sel.size ? `${sel.size} selezionati` : 'Tocca i pezzi da scegliere';
    $('#sel-add').disabled = !sel.size;
    $('#sel-add').textContent = `Aggiungi a crate (${sel.size})`;
  };
  const toggle = (tid, on) => { if (on) sel.add(tid); else sel.delete(tid); upd(); };
  const redraw = mountList($('#list'), 'all', () => state.data.tunes, {
    extra: (t) => `<input type="checkbox" data-act="pick" ${sel.has(t.track_id) ? 'checked' : ''} aria-label="Scegli">`,
    onRow: (tid) => {
      const cb = $(`.tune[data-id="${CSS.escape(tid)}"] input`, v);
      cb.checked = !cb.checked;
      toggle(tid, cb.checked);
    },
    onExtra: (tid, act, cb) => toggle(tid, cb.checked),
    emptyMsg: 'Ancora nessun pezzo: aggiungi il primo disco dalla scheda Aggiungi',
  });
  $('#sel-all').addEventListener('click', () => {
    const st = state.lists.all;
    const shown = filterSort(state.data.tunes, st.q, st.desc).map((t) => t.track_id);
    const allOn = shown.length && shown.every((id) => sel.has(id));
    shown.forEach((id) => (allOn ? sel.delete(id) : sel.add(id)));
    redraw(); upd();
  });
  $('#sel-off').addEventListener('click', done);
  $('#sel-add').addEventListener('click', () => openAddToCrate([...sel], done));
  upd();
}

function renderCrates() {
  setTitle('Crates');
  const v = $('#view');
  const cs = state.data.crates;
  v.innerHTML = `
    <button class="btn primary big" id="new">+ Nuova crate</button>
    <h3>Le tue crate</h3>
    ${cs.length ? `<ul class="crates">${cs.map((c) => `
      <li data-id="${esc(c.crate_id)}">
        <div class="n">${esc(c.nome)}<br><span class="r">${c.tipo === 'dinamica' ? 'Dinamica: ' + esc(c.regola) : 'Manuale'}</span></div>
        <div class="c">${crateTunes(c).length}</div></li>`).join('')}</ul>`
      : '<div class="empty">Nessuna crate. Creane una dinamica (per genere) o manuale.</div>'}`;
  $('#new').addEventListener('click', openNewCrate);
  $$('.crates li').forEach((li) => li.addEventListener('click', () => { location.hash = '#crate/' + li.dataset.id; }));
}

function openNewCrate() {
  const genres = allGenres();
  let tipo = 'dinamica';
  const m = modal(`
    <h2>Nuova crate</h2>
    <label class="f">Nome</label><input type="text" id="cn" placeholder="es. Sabato Disco Club">
    <label class="f">Tipo</label>
    <div class="seg two" id="ct"><button data-t="dinamica" class="on">Dinamica</button><button data-t="manuale">Manuale</button></div>
    <div id="dyn">
      <p class="hint">Contiene tutti i pezzi con almeno uno di questi generi, anche quelli che aggiungerai in futuro.</p>
      <label class="f">Generi</label><input type="text" id="cg" class="g-in" autocapitalize="none" placeholder="es. disco, italo-disco">
      ${genres.length ? `<div class="chips">${genres.map((g) => `<button class="chip" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : ''}
    </div>
    <p class="hint" id="man" hidden>Dopo averla creata aggiungi i pezzi uno a uno.</p>
    <div class="actions"><button class="btn" data-a="cancel">Annulla</button><button class="btn primary" data-a="ok">Crea</button></div>`);
  $('#ct', m.el).addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    tipo = b.dataset.t;
    $$('#ct button', m.el).forEach((x) => x.classList.toggle('on', x === b));
    $('#dyn', m.el).hidden = tipo !== 'dinamica';
    $('#man', m.el).hidden = tipo === 'dinamica';
  });
  m.el.addEventListener('click', (e) => safe(async () => {
    const g = e.target.closest('[data-g]');
    if (g) {
      const inp = $('#cg', m.el);
      const cur = splitG(inp.value);
      if (!cur.some((x) => x.toLowerCase() === g.dataset.g.toLowerCase())) cur.push(g.dataset.g);
      inp.value = cur.join(', ');
      return;
    }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') return m.close();
    if (a === 'ok') {
      const d = await write('createCrate', { nome: $('#cn', m.el).value, tipo, regola: cleanG($('#cg', m.el).value) }, 'Creo la crate…');
      m.close();
      location.hash = '#crate/' + d.created;
    }
  }));
  setTimeout(() => $('#cn', m.el).focus(), 50);
}

function renderCrate(id) {
  const c = state.data.crates.find((x) => x.crate_id === id);
  if (!c) { location.hash = '#crates'; return; }
  setTitle(c.nome);
  const v = $('#view');
  const manual = c.tipo === 'manuale';
  v.innerHTML = `
    <div class="row" style="margin-bottom:8px">
      <button class="btn small" id="back">← Crates</button>
      <span class="hint grow">${manual ? 'Manuale' : 'Dinamica: ' + esc(c.regola)}</span>
      ${manual ? '<button class="btn small primary" id="add">+ Pezzi</button>' : ''}
      <button class="btn small danger" id="del" aria-label="Elimina crate">Elimina</button>
    </div>
    <button class="btn pl-btn" id="pl">♫ Crea playlist su Spotify o YouTube</button>
    <div id="list"></div>`;
  $('#back').addEventListener('click', () => { location.hash = '#crates'; });
  $('#del').addEventListener('click', () => safe(async () => {
    if (!confirm(`Eliminare la crate “${c.nome}”? I pezzi restano in All Tunes.`)) return;
    await write('deleteCrate', { crate_id: id }, 'Elimino…');
    toast('Crate eliminata');
    location.hash = '#crates';
  }));
  if (manual) $('#add').addEventListener('click', () => openPicker(c));
  const plList = () => filterSort(crateTunes(c), '', (state.lists['crate:' + id] || {}).desc);
  $('#pl').addEventListener('click', () => openPlaylist(c, plList()));
  if (state.autoPlaylist) { const svc = state.autoPlaylist; state.autoPlaylist = null; openPlaylist(c, plList(), svc); }
  mountList($('#list'), 'crate:' + id, () => crateTunes(c), {
    onRow: openTuneEditor,
    extra: (t) => crateBtn(t) + (manual ? '<button class="btn small x" data-act="rm" aria-label="Togli dalla crate">✕</button>' : ''),
    onExtra: (tid, act) => {
      if (act === 'crate') return openAddToCrate([tid], () => renderCrate(id));
      safe(async () => {
        await write('removeFromCrate', { crate_id: id, track_id: tid }, 'Tolgo…');
        renderCrate(id);
      });
    },
    emptyMsg: manual ? 'Crate vuota: tocca “+ Pezzi” per aggiungerne' : 'Nessun pezzo con questi generi',
  });
}

/** Scelta manuale dei pezzi da aggiungere a una crate. */
function openPicker(c) {
  const inCrate = new Set(crateTunes(c).map((t) => t.track_id));
  const picked = new Set();
  const m = modal(`
    <h2>Aggiungi a “${esc(c.nome)}”</h2>
    <div id="pl"></div>
    <div class="actions"><button class="btn" data-a="cancel">Annulla</button>
      <button class="btn primary" data-a="ok">Aggiungi (0)</button></div>`);
  const ok = $('[data-a=ok]', m.el);
  mountList($('#pl', m.el), 'picker', () => state.data.tunes.filter((t) => !inCrate.has(t.track_id)), {
    extra: (t) => `<input type="checkbox" data-act="pick" ${picked.has(t.track_id) ? 'checked' : ''} aria-label="Scegli">`,
    onRow: (tid) => {
      const cb = $(`.tune[data-id="${CSS.escape(tid)}"] input`, m.el);
      cb.checked = !cb.checked;
      toggle(tid, cb.checked);
    },
    onExtra: (tid, act, cb) => toggle(tid, cb.checked),
    emptyMsg: 'Tutti i pezzi sono già in questa crate',
  });
  function toggle(tid, on) {
    if (on) picked.add(tid); else picked.delete(tid);
    ok.textContent = `Aggiungi (${picked.size})`;
  }
  m.el.addEventListener('click', (e) => safe(async () => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') return m.close();
    if (a === 'ok') {
      if (!picked.size) return toast('Seleziona almeno un pezzo', true);
      await write('addToCrate', { crate_id: c.crate_id, track_ids: [...picked] });
      m.close();
      toast(`${picked.size} ${picked.size === 1 ? 'pezzo aggiunto' : 'pezzi aggiunti'}`);
      renderCrate(c.crate_id);
    }
  }));
}

function renderSettings() {
  setTitle('Impostazioni');
  const v = $('#view');
  const d = state.data;
  v.innerHTML = `
    <div class="stack">
      <div>
        <label class="f">URL della web app di Apps Script</label>
        <input type="url" id="u" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(state.cfg.url || '')}">
      </div>
      <div>
        <label class="f">APP_KEY</label>
        <input type="text" id="k" value="${esc(state.cfg.key || '')}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="20 caratteri, da Proprietà script">
      </div>
      <div>
        <label class="f">Spotify Client ID (per le playlist, facoltativo)</label>
        <input type="text" id="sid" value="${esc(state.cfg.spotifyId || '')}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="32 caratteri, dalla Dashboard di Spotify">
        <p class="hint">Redirect URI da inserire nell'app Spotify: <code>${esc(redirectUri())}</code>
          ${localStorage.getItem(LS_SP) ? ' · <button class="btn small" id="sp-out">Scollega Spotify</button>' : ''}</p>
      </div>
      <button class="btn primary big" id="save">Salva e collega</button>
      <button class="btn" id="reload" style="width:100%">Ricarica i dati dal foglio</button>
      <p class="hint">In archivio: ${d.discs.length} dischi, ${d.tunes.length} pezzi, ${d.crates.length} crate.
        I dati restano anche sul telefono, così le crate si consultano senza rete.</p>
    </div>`;
  $('#save').addEventListener('click', () => safe(async () => {
    state.cfg = { url: $('#u').value.trim(), key: $('#k').value.trim(), spotifyId: $('#sid').value.trim() };
    localStorage.setItem(LS_CFG, JSON.stringify(state.cfg));
    busy('Collego…');
    setData(await api('all'));
    busy(false);
    toast('Collegato al foglio');
    renderSettings();
  }));
  if ($('#sp-out')) $('#sp-out').addEventListener('click', () => { localStorage.removeItem(LS_SP); toast('Spotify scollegato'); renderSettings(); });
  $('#reload').addEventListener('click', () => safe(async () => {
    busy('Carico…');
    setData(await api('all'));
    busy(false);
    toast('Dati aggiornati');
    renderSettings();
  }));
}

// ------------------------------------------------------------ router

function route() {
  const [view, arg] = (location.hash.slice(1) || (state.cfg.url ? 'scan' : 'settings')).split('/');
  const tab = view === 'crate' ? 'crates' : view;
  $$('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  window.scrollTo(0, 0);
  if (view !== 'tunes') state.tunesSel = null; // uscendo da All Tunes la selezione multipla si spegne
  if (view === 'tunes') renderTunes();
  else if (view === 'crates') renderCrates();
  else if (view === 'crate') renderCrate(decodeURIComponent(arg || ''));
  else if (view === 'settings') renderSettings();
  else renderScan();
}

function updateNet() { $('#net').hidden = navigator.onLine; }

window.addEventListener('hashchange', route);
// i campi dei generi passano in minuscolo appena lasci il campo
document.addEventListener('change', (e) => {
  if (e.target.classList && e.target.classList.contains('g-in')) e.target.value = cleanG(e.target.value);
});
window.addEventListener('online', updateNet);
window.addEventListener('offline', updateNet);

updateNet();
if (/[?&](code|error)=/.test(location.search)) {
  // di ritorno dall'accesso a Spotify: riapre la crate e la sua playlist
  spCallback().then((resume) => { if (resume) state.autoPlaylist = 'spotify'; route(); })
    .catch((e) => { toast(e.message, true); route(); });
} else route();

// aggiorna i dati in background all'avvio (le viste mostrano subito la copia locale)
if (state.cfg.url && navigator.onLine) {
  api('all').then((d) => {
    setData(d);
    const v = location.hash.slice(1).split('/')[0];
    if (['tunes', 'crates', 'crate'].includes(v) && !document.querySelector('.modal')) route();
  }).catch(() => {});
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
