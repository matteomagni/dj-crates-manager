'use strict';
/* DJ Crates Manager – web app. Dati su Google Sheets tramite Apps Script. */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Icone flat, tutte dello stesso disegno (tratto 2px su griglia 24, angoli arrotondati) e del colore del testo.
 * Al posto delle emoji e dei simboli unicode, che su ogni telefono escono diversi (🗑 a colori, ✎ in un altro font…).
 */
const ICONS = {
  back: '<path d="m15 18-6-6 6-6"/>',
  left: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g>',
  play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" fill="currentColor"/>',
  disc: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><path d="M12 12h.01"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10.5 8v8M14 8v8M17 8v8"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  crates: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>',
  prev: '<path d="M18 5.5v13a.8.8 0 0 1-1.2.7L8 13a1.2 1.2 0 0 1 0-2l8.8-6.2a.8.8 0 0 1 1.2.7Z" fill="currentColor"/><path d="M6 5v14"/>',
  next: '<path d="M6 5.5v13a.8.8 0 0 0 1.2.7L16 13a1.2 1.2 0 0 0 0-2L7.2 4.8a.8.8 0 0 0-1.2.7Z" fill="currentColor"/><path d="M18 5v14"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  warn: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
};
const ic = (name) => `<svg class="ic ic-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const LS_CFG = 'cd.cfg';
const LS_DATA = 'cd.data';
const EMPTY = { tunes: [], discs: [], crates: [], manual: [], words: [] };

const state = {
  cfg: JSON.parse(localStorage.getItem(LS_CFG) || '{}'),
  data: JSON.parse(localStorage.getItem(LS_DATA) || 'null') || EMPTY,
  flow: { step: 'search', mode: 'barcode' }, // procedura "Aggiungi disco" (crate: id della crate da cui è partita)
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
    await orderSaving; // prima gli ordini ancora in coda, o la risposta riporterebbe quello vecchio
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

/**
 * Testata: titolo, sottotitolo (es. "12 · Manuale"), freccia indietro (back: hash) e bottoni a destra (acts: html).
 * Ogni vista la richiama, così quello che non passa sparisce.
 */
function setTitle(t, { sub = '', back = '', acts = '' } = {}) {
  $('#title').textContent = t;
  $('#sub').textContent = sub;
  $('#sub').hidden = !sub;
  $('#hback').hidden = !back;
  $('#hback').setAttribute('href', back || '#');
  $('#hacts').innerHTML = acts;
}
const setSub = (sub) => { $('#sub').textContent = sub; $('#sub').hidden = !sub; };
const nPezzi = (n) => `${n} ${n === 1 ? 'pezzo' : 'pezzi'}`;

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

/** Regola di una crate dinamica: "soul, !funk" → [{ g: 'soul', not: false }, { g: 'funk', not: true }]. */
function parseRule(regola) {
  return splitG(regola).map((x) => ({ g: x.replace(/^[!\s]+/, ''), not: x.startsWith('!') })).filter((x) => x.g);
}

/** Regola leggibile: "soul AND funk", "(soul OR disco) AND NOT funk". */
function ruleText(c) {
  const r = parseRule(c.regola);
  const yes = r.filter((x) => !x.not).map((x) => x.g), no = r.filter((x) => x.not).map((x) => 'NOT ' + x.g);
  const and = c.operatore === 'and';
  const y = yes.join(and ? ' AND ' : ' OR ');
  return [yes.length > 1 && !and && no.length ? `(${y})` : y, ...no].filter(Boolean).join(' AND ');
}

/**
 * Il pezzo rispetta la regola? Generi inclusi: ne basta uno (OR) o servono tutti (AND).
 * I generi esclusi (NOT) lasciano fuori il pezzo in entrambi i casi.
 */
function ruleMatch(c) {
  const r = parseRule(c.regola).map((x) => ({ k: normG(x.g)[0], not: x.not }));
  const yes = r.filter((x) => !x.not).map((x) => x.k), no = r.filter((x) => x.not).map((x) => x.k);
  return (generi) => {
    const has = normG(generi);
    if (!r.length || no.some((k) => has.includes(k))) return false;
    return !yes.length || (c.operatore === 'and' ? yes.every((k) => has.includes(k)) : yes.some((k) => has.includes(k)));
  };
}

function crateTunes(c) {
  const tunes = state.data.tunes;
  if (c.tipo === 'dinamica') {
    const ok = ruleMatch(c);
    return tunes.filter((t) => ok(t.generi + ',' + (t.tags || '')));
  }
  const ids = new Set(state.data.manual.filter((m) => m.crate_id === c.crate_id).map((m) => m.track_id));
  return tunes.filter((t) => ids.has(t.track_id));
}

/** La crate segue l'ordine scelto a mano invece dei BPM. */
const byHand = (c) => !!c && c.ordinamento === 'mano';

/**
 * Pezzi della crate nell'ordine in cui vanno mostrati: quello a mano con Manuale
 * (i pezzi entrati dopo vanno in fondo, per BPM), altrimenti per BPM crescente.
 * seq: una sequenza di track_id da usare al posto di quella attuale (es. l'ordine salvato).
 */
function crateOrdered(c, seq) {
  const bpm = filterSort(crateTunes(c), '', false);
  if (!byHand(c) && seq == null) return bpm;
  const pos = new Map(String(seq == null ? c.ordine || '' : seq).split(',').filter(Boolean).map((id, i) => [id, i]));
  const known = bpm.filter((t) => pos.has(t.track_id)).sort((a, b) => pos.get(a.track_id) - pos.get(b.track_id));
  return [...known, ...bpm.filter((t) => !pos.has(t.track_id))];
}

/** Ricerca testuale e ordinamento per BPM. keep: lascia l'ordine della lista (ordine a mano). */
function filterSort(list, q, desc, keep = false) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const out = list.filter((t) => {
    if (!words.length) return true;
    const hay = [t.titolo, t.artista, t.generi, t.disco, t.posizione, t.in, t.out, t.avvisi, t.tags].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  if (keep) return out;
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

/**
 * Chips dei generi sopra una lista: toccandoli restano i pezzi con almeno uno dei generi scelti.
 * Restituisce la funzione che dà la lista filtrata; onChange ridisegna la lista.
 */
function genreFilter(root, key, getList, onChange) {
  const sets = state.genreSel || (state.genreSel = {});
  const gsel = sets[key] || (sets[key] = new Set());
  const gt = (t) => [...splitG(t.generi), ...splitG(t.tags)];
  const genres = () => [...new Set(getList().flatMap(gt))].sort((a, b) => a.localeCompare(b));
  [...gsel].forEach((g) => { if (!genres().includes(g)) gsel.delete(g); });
  const draw = () => {
    root.innerHTML = (gsel.size ? `<button class="chip gf clear" data-g="">${ic('x')}tutti</button>` : '')
      + genres().map((g) => `<button class="chip gf ${gsel.has(g) ? 'on' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('');
  };
  draw();
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    const g = b.dataset.g;
    if (!g) gsel.clear(); else if (gsel.has(g)) gsel.delete(g); else gsel.add(g);
    draw();
    onChange();
  });
  return () => (gsel.size ? getList().filter((t) => gt(t).some((g) => gsel.has(g))) : getList());
}

function tags(generi) {
  return splitG(generi).map((g) => `<span class="tag">${esc(g)}</span>`).join('');
}

// ------------------------------------------------------------ tags (sotto i generi)

/** Tag già pronti; "conscious" lo mette anche l'analisi del testo. I colori sono in styles.css ([data-tag]). */
const DEFAULT_TAGS = ['conscious', 'uplifting', 'ganja tune'];

/** Tutti i tag da proporre: quelli già pronti, poi quelli usati nei pezzi. */
function allTags(extra = '') {
  const used = state.data.tunes.flatMap((t) => splitG(t.tags));
  return [...new Set([...DEFAULT_TAGS, ...used.sort((a, b) => a.localeCompare(b)), ...splitG(extra)])];
}

/** Tag nella riga di un pezzo. */
function tagChips(tg) {
  return splitG(tg).map((g) => `<span class="tag t-tag" data-tag="${esc(g)}">${esc(g)}</span>`).join('');
}

/** Campo Tags: si toccano per accenderli o spegnerli; "+" ne aggiunge uno nuovo. */
function tagsField(value) {
  const on = new Set(splitG(value));
  return `<label class="f">Tags</label>
    <div class="tag-pick">
      <input type="hidden" data-k="tags" value="${esc(cleanG(value))}">
      ${allTags(value).map((g) => `<button type="button" class="chip tp ${on.has(g) ? 'on' : ''}" data-tag="${esc(g)}">${esc(g)}</button>`).join('')}
      <input type="text" class="tag-new" autocapitalize="none" placeholder="+ tag" aria-label="Nuovo tag">
    </div>`;
}

/** Accende/spegne un tag in un campo Tags (anche da codice, es. "conscious" dall'analisi del testo). */
function setTag(pick, tag, on = true) {
  const inp = $('[data-k=tags]', pick);
  const cur = splitG(inp.value).filter((g) => g !== tag);
  inp.value = cleanG([...cur, ...(on ? [tag] : [])].join(','));
  let b = $(`[data-tag="${CSS.escape(tag)}"]`, pick);
  if (!b && on) {
    $('.tag-new', pick).insertAdjacentHTML('beforebegin', `<button type="button" class="chip tp" data-tag="${esc(tag)}">${esc(tag)}</button>`);
    b = $(`[data-tag="${CSS.escape(tag)}"]`, pick);
  }
  if (b) b.classList.toggle('on', on);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('.tag-pick [data-tag]');
  if (b) setTag(b.closest('.tag-pick'), b.dataset.tag, !b.classList.contains('on'));
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.classList?.contains('tag-new')) return;
  e.preventDefault();
  const pick = e.target.closest('.tag-pick');
  splitG(e.target.value).forEach((g) => setTag(pick, g, true));
  e.target.value = '';
});
document.addEventListener('change', (e) => {
  if (!e.target.classList?.contains('tag-new') || !e.target.value.trim()) return;
  const pick = e.target.closest('.tag-pick');
  splitG(e.target.value).forEach((g) => setTag(pick, g, true));
  e.target.value = '';
});

/** Avvisi sul testo (violenza, omofobia, volgare): etichette rosse nella riga del pezzo. */
function warnTags(avvisi) {
  return splitG(avvisi).map((a) => `<span class="tag warn">${ic('warn')}${esc(a)}</span>`).join('');
}

// ------------------------------------------------------------ testi: elenco di parole

/** Categorie dell'elenco (tab "Parole" del foglio) e quante parole servono per segnalare. */
const WORD_CATS = [
  { k: 'omofobia', label: 'Omofobia', min: 1, rule: 'basta 1 parola' },
  { k: 'violenza', label: 'Violenza', min: 4, rule: 'almeno 4 parole, anche ripetute' },
  { k: 'volgare', label: 'Volgare', min: 2, rule: 'almeno 2 parole, anche ripetute' },
  { k: 'conscious', label: 'Conscious', min: 3, rule: 'almeno 3 parole diverse' },
];
const WARN_CATS = ['omofobia', 'violenza', 'volgare'];

/** "kill*" → kill, killer, killing; spazi e trattini intercambiabili ("chi chi man" = "chi-chi man"). */
function wordRe(w) {
  const p = String(w).toLowerCase().trim().replace(/[\s-]+/g, ' ').split('').map((ch) =>
    ch === '*' ? "[\\p{L}\\p{N}']*" : ch === ' ' ? '[\\s\\-]*' : ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('');
  return new RegExp(`(?<![\\p{L}\\p{N}])${p}(?![\\p{L}\\p{N}])`, 'giu');
}

/** Le parole dell'elenco trovate nel testo, senza sovrapposizioni (vince la più lunga). */
function lyricMatches(text, words) {
  const s = String(text || '').replace(/[’`]/g, "'");
  const all = [];
  (words || []).forEach(({ categoria, parola }) => {
    if (!String(parola || '').replace(/[\s*-]/g, '')) return;
    let re;
    try { re = wordRe(parola); } catch (e) { return; }
    for (const m of s.matchAll(re)) if (m[0]) all.push({ start: m.index, end: m.index + m[0].length, cat: categoria, text: m[0] });
  });
  all.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const out = [];
  let last = -1;
  all.forEach((m) => { if (m.start >= last) { out.push(m); last = m.end; } });
  return out;
}

/** Suggerimento dall'elenco di parole: { avvisi, conscious, by: {cat: {n, words}}, matches, motivo }. */
function judgeLyrics(text, words = state.data.words) {
  const matches = lyricMatches(text, words);
  const by = {};
  WORD_CATS.forEach((c) => { by[c.k] = { n: 0, words: [] }; });
  matches.forEach((m) => {
    const b = by[m.cat];
    if (!b) return;
    b.n++;
    const w = m.text.toLowerCase();
    if (!b.words.includes(w)) b.words.push(w);
  });
  const min = (k) => WORD_CATS.find((c) => c.k === k).min;
  const avvisi = WARN_CATS.filter((k) => by[k].n >= min(k));
  const conscious = !by.omofobia.n && by.conscious.words.length >= min('conscious') && by.conscious.n > by.violenza.n;
  const q = (ws) => ws.slice(0, 3).map((w) => `“${w}”`).join(', ') + (ws.length > 3 ? '…' : '');
  const motivo = [...avvisi, ...(conscious ? ['conscious'] : [])]
    .map((k) => `${k}: ${q(by[k].words)}${by[k].n > by[k].words.length ? ` (${by[k].n} volte)` : ''}`).join('; ');
  return { avvisi, conscious, by, matches, motivo, metodo: 'parole' };
}

/** Il testo con le parole trovate evidenziate, colorate per categoria. */
function highlightLyrics(text, matches) {
  const s = String(text || '').replace(/[’`]/g, "'");
  let html = '', i = 0;
  matches.forEach((m) => {
    html += esc(s.slice(i, m.start)) + `<mark class="m-${esc(m.cat)}">${esc(s.slice(m.start, m.end))}</mark>`;
    i = m.end;
  });
  return html + esc(s.slice(i));
}

/** Solo le righe con parole segnalate (al massimo 8), evidenziate; "…" dove ci sono righe saltate. */
function lyricExcerpt(text, matches) {
  const s = String(text || '').replace(/[’`]/g, "'");
  const lines = [];
  let pos = 0;
  s.split('\n').forEach((l) => { lines.push({ start: pos, end: pos + l.length }); pos += l.length + 1; });
  const hit = lines.filter((l) => matches.some((m) => m.start >= l.start && m.start < l.end)).slice(0, 8);
  let prev = -1;
  return hit.map((l) => {
    const i = lines.indexOf(l);
    const gap = prev >= 0 && i > prev + 1 ? '<span class="gap">…</span>\n' : '';
    prev = i;
    const ms = matches.filter((m) => m.start >= l.start && m.end <= l.end).map((m) => ({ ...m, start: m.start - l.start, end: m.end - l.start }));
    return gap + highlightLyrics(s.slice(l.start, l.end), ms);
  }).join('\n');
}

/** Esito del testo per la revisione: il ⚠ è un suggerimento e apre il testo completo. */
function lyricBox(t) {
  const r = t.lyr;
  if (!r) return '';
  const paste = '<button class="btn small" data-lyr-paste>Incolla il testo</button>';
  if (r.stato === 'non trovato') return `<div class="lyr none row"><span class="grow">Testo non trovato online</span>${paste}</div>`;
  if (r.stato === 'strumentale') return `<div class="lyr none row"><span class="grow">Strumentale${r.fonte ? ' (' + esc(r.fonte) + ')' : ''}</span>${paste}</div>`;
  const warn = splitG(t.avvisi);
  if (warn.length) {
    return `<div class="lyr warn"><button class="flag" data-lyr-open>
        <b>${ic('warn')}Possibile: ${esc(warn.join(', '))}</b><span>Leggi il testo</span></button>
      <button class="btn small" data-lyr-x>Ignora</button></div>`;
  }
  const ignored = (r.avvisi || []).length;
  return `<button class="lyr none link" data-lyr-open>${ignored ? 'Avviso ignorato' : 'Testo: nessun avviso'} · <u>Leggi il testo</u></button>`;
}

/** Testo incollato a mano (da Shazam o da dove vuoi), per i pezzi che le fonti online non hanno. */
function openPaste(t, onDone) {
  const m = modal(`
    <h2>Incolla il testo</h2>
    <p class="hint">${esc(t.titolo)} – ${esc(t.artista)}. Copialo da dove lo trovi (Shazam, il libretto del disco…):
      lo controllo con l'elenco di parole e resta salvato nel foglio.</p>
    <textarea id="pt" rows="10" placeholder="Testo del pezzo"></textarea>
    <div class="actions"><button class="btn" data-a="cancel">Annulla</button>
      <button class="btn primary" data-a="ok">Controlla il testo</button></div>`);
  setTimeout(() => $('#pt', m.el).focus(), 50);
  m.el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') return m.close();
    if (a !== 'ok') return;
    const txt = $('#pt', m.el).value.replace(/\r/g, '').trim();
    if (!txt) return toast('Incolla prima il testo', true);
    m.close();
    onDone(txt);
  });
}

/** Esito "trovato" per un testo salvato nel foglio (incollato a mano). */
const pastedLyr = (testo) => ({ stato: 'trovato', fonte: 'incollato a mano', testo });

/**
 * Testo completo con le parole dell'elenco evidenziate.
 * actions: [{ label, primary, fn }] in fondo, oltre a "Chiudi".
 */
function openLyrics(t, r, actions = []) {
  const j = judgeLyrics(r.testo);
  state.lyricSample = r.testo; // per provare l'elenco di parole su questo testo
  const cnt = WORD_CATS.filter((c) => j.by[c.k].n)
    .map((c) => `<span class="chip m-${c.k}">${c.label} ${j.by[c.k].n}</span>`).join('');
  const sugg = r.metodo === 'Claude'
    ? `<b>Claude:</b> ${(r.avvisi || []).length ? ic('warn') + esc(r.avvisi.join(', ')) : 'nessun avviso'}${r.conscious ? ' · conscious' : ''}${r.motivo ? `<br>${esc(r.motivo)}` : ''}`
    : j.avvisi.length
      ? `<b>${ic('warn')}Possibile: ${esc(j.avvisi.join(', '))}</b><br>È un suggerimento dell'elenco di parole: leggi il testo e decidi tu.`
      : `Nessun avviso dall'elenco di parole${j.conscious ? ' · <b class="m-conscious" style="color: var(--m)">conscious</b>' : ''}.`;
  const m = modal(`
    <h2>${esc(t.titolo)}</h2>
    <p class="hint">${esc(t.artista)}${r.fonte === 'incollato a mano' ? ' · testo incollato a mano' : r.fonte ? ' · testo da ' + esc(r.fonte) : ''}</p>
    <div class="lyr-sum ${j.avvisi.length ? 'warn' : ''}">${sugg}</div>
    ${cnt ? `<div class="chips">${cnt}</div>` : ''}
    ${j.matches.length ? `<h3>Righe segnalate</h3><div class="lyrics excerpt">${lyricExcerpt(r.testo, j.matches)}</div>` : ''}
    <div class="lyrics full" hidden>${highlightLyrics(r.testo, j.matches)}</div>
    <div class="row" style="margin-top:10px">
      <button class="btn grow" data-x="full">Apri il testo completo</button>
      <button class="btn" data-x="words">Modifica parole</button>
    </div>
    <div class="actions">${actions.map((a, i) => `<button class="btn ${a.primary ? 'primary' : ''}" data-x="${i}">${esc(a.label)}</button>`).join('')}
      <button class="btn" data-x="close">Chiudi</button></div>`, 'lyrics-modal');
  m.el.addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (!x) return;
    if (x === 'close') return m.close();
    if (x === 'full') {
      const full = $('.lyrics.full', m.el), ex = $('.lyrics.excerpt', m.el);
      full.hidden = !full.hidden;
      if (ex) { ex.hidden = !full.hidden; ex.previousElementSibling.hidden = !full.hidden; }
      e.target.closest('[data-x]').textContent = full.hidden ? 'Apri il testo completo' : (ex ? 'Solo le righe segnalate' : 'Chiudi il testo completo');
      return;
    }
    if (x === 'words') { $$('.modal').forEach((el) => el.remove()); location.hash = '#words'; return; }
    m.close();
    actions[Number(x)].fn(j);
  });
  return m;
}

/** Il disco senza l'artista davanti, se ripete quello del pezzo ("Aswad – Chasing…" → "Chasing…"). */
function discOf(t) {
  const d = String(t.disco || ''), a = String(t.artista || '').trim();
  const m = a && d.toLowerCase().startsWith(a.toLowerCase()) ? d.slice(a.length).match(/^\s*[–—-]\s*(.+)$/) : null;
  return m ? m[1] : d;
}

/** Riga di un pezzo: titolo – artista e BPM in evidenza; sotto lato, disco e generi. */
function tuneRow(t, extra = '') {
  const b = fmtBpm(t.bpm);
  return `<li class="tune" data-id="${esc(t.track_id)}">
    <div class="info">
      <div class="l1"><span class="title">${esc(t.titolo)}</span>${t.artista ? `<span class="artist">${esc(t.artista)}</span>` : ''}</div>
      <div class="l2">${t.posizione ? `<span class="pos">${esc(t.posizione)}</span>` : ''}${esc(discOf(t))}${tags(t.generi)}${tagChips(t.tags)}${warnTags(t.avvisi)}</div>
      ${t.in || t.out ? `<div class="inout">${t.in ? `<span><b>IN</b> ${esc(t.in)}</span>` : ''}${t.out ? `<span><b>OUT</b> ${esc(t.out)}</span>` : ''}</div>` : ''}
    </div>
    <div class="bpm ${b ? '' : 'none'}">${b || '–'}</div>${extra}</li>`;
}

/**
 * Lista di pezzi con ricerca testuale e ordinamento per BPM (crescente di default).
 * key: identifica la lista per ricordare ricerca e ordinamento.
 * hand: ordinamento BPM/manuale (solo nelle crate) { on, filtered(), set(manuale), move(ids) }. Con on la lista
 *   resta nell'ordine di getList. Le maniglie ⠿ ci sono sempre: spostando un pezzo si passa a manuale;
 *   move riceve i track_id nel nuovo ordine. filtered(): c'è un filtro per genere attivo.
 */
function mountList(root, key, getList, { extra, onRow, onExtra, emptyMsg, hand, onCount } = {}) {
  const st = state.lists[key] || (state.lists[key] = { q: '', desc: false });
  const on = !!(hand && hand.on);
  const fixed = !!(hand && hand.fixed); // durante la selezione: ordine a mano, ma niente maniglie né scelta dell'ordinamento
  root.innerHTML = `
    <div class="toolbar ${fixed ? 'only-q' : ''}">
      <input type="search" placeholder="Cerca titolo, artista, genere…" value="${esc(st.q)}" aria-label="Cerca">
      ${fixed ? '' : hand
    ? `<button class="btn sort" aria-haspopup="menu" aria-label="Ordinamento: ${on ? 'manuale' : 'BPM crescente'}">${on ? 'Manuale' + ic('grip') : 'BPM' + ic('up')}</button>`
    : `<button class="btn sort" aria-label="Ordina per BPM">BPM${ic(st.desc ? 'down' : 'up')}</button>`}
    </div>
    <p class="count" hidden></p>
    <ul class="tunes ${on ? 'by-hand' : ''}"></ul>`;
  const ul = $('.tunes', root);
  let canMove = false;
  const draw = () => {
    const all = getList();
    const list = filterSort(all, st.q, st.desc, on);
    canMove = !!hand && !fixed && !st.q && !(hand.filtered && hand.filtered()) && list.length > 1;
    const why = on && !fixed && list.length > 1 && !canMove ? 'togli ricerca e filtri per spostare i pezzi' : '';
    // il numero di pezzi va nella testata; qui sotto la barra solo l'avviso quando le maniglie non ci sono
    $('.count', root).textContent = why;
    $('.count', root).hidden = !why;
    if (onCount) onCount(list.length, list);
    const grip = canMove ? '<button class="grip" data-act="grip" aria-label="Sposta" tabindex="-1">' + ic('grip') + '</button>' : '';
    ul.innerHTML = list.length
      ? list.map((t) => tuneRow(t, (extra ? extra(t) : '') + grip)).join('')
      : `<li class="empty">${esc(st.q ? 'Nessun pezzo corrisponde alla ricerca' : (emptyMsg || 'Nessun pezzo'))}</li>`;
  };
  $('input', root).addEventListener('input', (e) => { st.q = e.target.value; draw(); });
  if (!fixed) $('.sort', root).addEventListener('click', (e) => {
    if (hand) { sortMenu(hand); return; }
    st.desc = !st.desc;
    e.currentTarget.innerHTML = 'BPM' + ic(st.desc ? 'down' : 'up');
    draw();
  });
  ul.addEventListener('click', (e) => {
    const li = e.target.closest('.tune');
    if (!li) return;
    const btn = e.target.closest('[data-act]');
    if (btn && btn.dataset.act === 'grip') return;
    if (btn && onExtra) onExtra(li.dataset.id, btn.dataset.act, btn);
    else if (onRow) onRow(li.dataset.id);
  });
  if (hand && !fixed) dragSort(ul, () => canMove, (ids) => hand.move(ids));
  draw();
  return draw;
}

/**
 * Trascinamento delle righe dalla maniglia ⠿: la riga segue il dito, le altre si spostano per farle posto,
 * vicino ai bordi dello schermo la pagina scorre. onDrop(ids) con i track_id nel nuovo ordine.
 */
function dragSort(ul, enabled, onDrop) {
  let d = null;
  const EDGE = 90;
  const place = () => {
    // spostamento della riga trascinata rispetto al suo posto, contando lo scorrimento della pagina
    const dy = d.y - d.y0 + (window.scrollY - d.sy0);
    d.li.style.transform = `translateY(${dy}px)`;
    const mid = d.mids[d.from] + dy; // centri delle righe nella pagina, presi all'inizio
    let to = d.from;
    d.mids.forEach((m, i) => {
      if (i < d.from && mid < m) to = Math.min(to, i);
      if (i > d.from && mid > m) to = Math.max(to, i);
    });
    d.to = to;
    d.rows.forEach((o, i) => {
      if (o === d.li) return;
      const shift = i >= to && i < d.from ? d.h : i <= to && i > d.from ? -d.h : 0;
      o.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  };
  const scroll = () => {
    if (!d) return;
    const v = d.y < EDGE ? -Math.ceil((EDGE - d.y) / 6) : d.y > innerHeight - EDGE ? Math.ceil((d.y - innerHeight + EDGE) / 6) : 0;
    if (v) { window.scrollBy(0, v); place(); }
    d.raf = requestAnimationFrame(scroll);
  };
  ul.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.grip');
    if (!g || !enabled() || d) return;
    e.preventDefault();
    const li = g.closest('.tune');
    const rows = $$('.tune', ul);
    const mids = rows.map((o) => { const r = o.getBoundingClientRect(); return r.top + window.scrollY + r.height / 2; });
    d = { li, rows, mids, from: rows.indexOf(li), to: rows.indexOf(li), y0: e.clientY, y: e.clientY, sy0: window.scrollY, h: li.getBoundingClientRect().height, pid: e.pointerId };
    g.setPointerCapture(e.pointerId);
    li.classList.add('dragging');
    ul.classList.add('sorting');
    if (navigator.vibrate) navigator.vibrate(15);
    d.raf = requestAnimationFrame(scroll);
  });
  ul.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.pid) return;
    d.y = e.clientY;
    place();
  });
  const end = (e) => {
    if (!d || e.pointerId !== d.pid) return;
    cancelAnimationFrame(d.raf);
    const { rows, from, to } = d;
    rows.forEach((o) => { o.style.transform = ''; });
    d.li.classList.remove('dragging');
    ul.classList.remove('sorting');
    d = null;
    eatClickSoon();
    if (e.type === 'pointercancel' || from === to) return;
    const ids = rows.map((o) => o.dataset.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    onDrop(ids);
  };
  ul.addEventListener('pointerup', end);
  ul.addEventListener('pointercancel', end);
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
  state.flow = { step: 'results', mode, value, scanned: mode === 'barcode' ? value.replace(/\D/g, '') : '', results, crate: state.flow.crate };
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

/** Nuova ricerca, restando nella crate da cui si è partiti. */
function newFlow(f) { return { step: 'search', mode: f.mode, crate: f.crate }; }

/** La crate in cui finiranno i pezzi aggiunti (se la procedura è partita da una crate). */
function flowCrate() {
  const id = state.flow.crate;
  return (id && state.data.crates.find((c) => c.crate_id === id)) || null;
}

/**
 * Bottone + flottante: apre "Aggiungi disco". Dalla pagina di una crate i pezzi salvati vanno
 * in All Tunes e in quella crate; da ogni altra pagina solo in All Tunes.
 */
function openAddFromHere() {
  const [view, arg] = location.hash.slice(1).split('/');
  const c = view === 'crate' ? state.data.crates.find((x) => x.crate_id === decodeURIComponent(arg || '')) : null;
  const scan = () => {
    state.flow = { step: 'search', mode: state.flow.mode || 'barcode', crate: c ? c.crate_id : undefined };
    location.hash = '#scan';
  };
  if (!c || c.tipo !== 'manuale') return scan();
  // in una crate manuale il + offre anche i pezzi già in collezione
  const m = modal(`
    <div class="menu-h"><b>Aggiungi a “${esc(c.nome)}”</b></div>
    <button class="menu-b" data-m="disc">${ic('disc')}Aggiungi un disco</button>
    <button class="menu-b" data-m="pick" id="add">${ic('music')}Scegli pezzi da All Tunes</button>
    <button class="menu-b cancel" data-m="cancel">Annulla</button>`, 'menu');
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    m.close();
    if (b.dataset.m === 'disc') scan();
    else if (b.dataset.m === 'pick') openPicker(c);
  });
}

/** Generi che una crate dinamica fa aggiungere ai pezzi nuovi: tutti gli inclusi con AND, il primo con OR. */
function crateGenres(c) {
  const yes = parseRule(c.regola).filter((x) => !x.not).map((x) => x.g);
  return c.operatore === 'and' ? yes : yes.slice(0, 1);
}

/** Aggiunge a un pezzo i generi che gli mancano per entrare in una crate dinamica (non toglie quelli esclusi). */
function withCrateGenre(c, generi) {
  if (!c || c.tipo !== 'dinamica') return generi;
  const has = normG(generi);
  if (c.operatore !== 'and' && parseRule(c.regola).some((x) => !x.not && has.includes(normG(x.g)[0]))) return generi;
  const add = crateGenres(c).filter((g) => !has.includes(normG(g)[0]));
  return cleanG([generi, ...add].filter(Boolean).join(','));
}

function inCollection(rel, t) {
  const id = 'dg' + rel.discogs_id;
  return state.data.tunes.find((x) => x.disc_id === id && String(x.posizione) === String(t.posizione));
}

async function goReview() {
  const f = state.flow;
  const rel = f.release;
  const c = flowCrate();
  const all = f.selected.map((i) => rel.tracks[i]);
  if (!all.length) return toast('Seleziona almeno un pezzo', true);
  // i pezzi già in All Tunes (selezionabili solo partendo da una crate manuale) vanno solo nella crate
  f.existing = c && c.tipo === 'manuale' ? all.map((t) => inCollection(rel, t)).filter(Boolean).map((x) => x.track_id) : [];
  const picked = all.filter((t) => !inCollection(rel, t));
  if (!picked.length) {
    if (!f.existing.length) return toast('Seleziona almeno un pezzo', true);
    await write('addToCrate', { crate_id: c.crate_id, track_ids: f.existing }, `Aggiungo a “${c.nome}”…`);
    toast(`${f.existing.length === 1 ? 'Pezzo aggiunto' : f.existing.length + ' pezzi aggiunti'} a “${c.nome}”`);
    state.flow = { step: 'search', mode: f.mode };
    location.hash = '#crate/' + encodeURIComponent(c.crate_id);
    return;
  }
  f.review = picked.map((t) => ({
    posizione: t.posizione, titolo: t.titolo, artista: t.artista,
    generi: withCrateGenre(c, cleanG((rel.stili || []).join(','))), bpm: '', in: '', out: '', fonte: '', avvisi: '', lyr: null, testo: '', tags: '',
  }));
  busy('Cerco i BPM…');
  try {
    const bpms = await api('bpm', { barcode: f.scanned || rel.barcode, tracks: f.review });
    bpms.forEach((b, i) => { if (b) { f.review[i].bpm = b.bpm; f.review[i].fonte = b.fonte; } });
  } catch (e) {
    toast('BPM automatici non disponibili: usa il tap tempo', true);
  }
  busy('Cerco i testi…');
  try {
    const lyr = await api('lyrics', { tracks: f.review.map((t) => ({ titolo: t.titolo, artista: t.artista })) });
    (lyr || []).forEach((r, i) => {
      const t = f.review[i];
      if (!r || !t) return;
      if (r.stato === 'trovato' && r.metodo !== 'Claude') {
        const j = judgeLyrics(r.testo);
        Object.assign(r, { avvisi: j.avvisi, conscious: j.conscious, motivo: j.motivo, metodo: j.metodo });
      }
      t.lyr = r;
      t.avvisi = cleanG((r.avvisi || []).join(','));
      if (r.conscious) t.tags = cleanG(t.tags + ',conscious');
    });
  } catch (e) {
    toast('Controllo dei testi non disponibile', true);
  }
  busy(false);
  f.step = 'review';
  renderScan();
}

function renderScan() {
  renderScanStep();
  const c = flowCrate();
  if (!c) return;
  const manual = c.tipo === 'manuale';
  const adds = manual ? [] : crateGenres(c);
  $('#view').insertAdjacentHTML('afterbegin', `
    <div class="crate-ctx">
      <div class="grow">Aggiungi a <b>${esc(c.nome)}</b><br><span class="hint">${manual
        ? 'i pezzi salvati vanno in All Tunes e in questa crate'
        : `i pezzi salvati vanno in All Tunes; nella crate entrano quelli con ${esc(ruleText(c))}${adds.length ? ` (se manca aggiungo ${esc(adds.join(', '))})` : ''}`}</span></div>
      <button class="btn small" id="ctx-x" aria-label="Non aggiungere alla crate">${ic('x')}</button>
    </div>`);
  $('#ctx-x').addEventListener('click', () => {
    const f = state.flow;
    delete f.crate;
    // senza crate i pezzi già in All Tunes non si possono più scegliere
    if (f.release) f.selected = (f.selected || []).filter((i) => !inCollection(f.release, f.release.tracks[i]));
    if (f.step === 'review') f.step = 'release'; // i generi proposti per la crate non valgono più
    renderScan();
  });
}

function renderScanStep() {
  const f = state.flow;
  const v = $('#view');
  setTitle('Aggiungi disco');

  if (f.step === 'search' || (f.step === 'results' && !f.results)) {
    const ph = { barcode: 'Codice a barre (es. 5099749442726)', catno: 'N° di catalogo (es. PRL 12345)', text: 'Artista e titolo' };
    v.innerHTML = `
      <button class="btn primary big" id="scan">${ic('scan')}Scansiona il codice a barre</button>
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
        <button class="btn small" id="back">${ic('left')}Nuova ricerca</button>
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
    $('#back').addEventListener('click', () => { state.flow = newFlow(f); renderScan(); });
    $$('.results li').forEach((li) => li.addEventListener('click', () => safe(() => openRelease(li.dataset.id))));
    return;
  }

  if (f.step === 'release') {
    const rel = f.release;
    const c = flowCrate();
    const inCrate = new Set(c ? crateTunes(c).map((t) => t.track_id) : []);
    v.innerHTML = `
      <div class="row" style="margin-bottom:12px">
        <button class="btn small" id="back">${ic('left')}Indietro</button>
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
        const here = has && inCrate.has(has.track_id);
        // partendo da una crate manuale, un pezzo già in All Tunes si può mettere nella crate
        const lock = has && !(c && c.tipo === 'manuale' && !here);
        const sel = f.selected.includes(i);
        const badge = here ? 'già in questa crate' : has && !lock ? 'già in All Tunes: va solo nella crate' : has ? 'già in All Tunes' : '';
        return `<li class="${lock ? 'has' : ''} ${sel ? 'sel' : ''}">
          <input type="checkbox" data-i="${i}" ${sel ? 'checked' : ''} ${lock ? 'disabled' : ''} aria-label="Seleziona ${esc(t.titolo)}">
          <span class="pos">${esc(t.posizione)}</span>
          <span class="tt">${esc(t.titolo)}${t.artista !== rel.artista ? `<br><span class="dur">${esc(t.artista)}</span>` : ''}
            ${badge ? `<br><span class="badge">${ic('check')}${badge}</span>` : ''}</span>
          <span class="dur">${esc(t.durata)}</span></li>`;
      }).join('')}</ul>
      <button class="btn primary big" id="next" ${f.selected.length ? '' : 'disabled'}>Avanti (${f.selected.length})</button>`;
    $('#back').addEventListener('click', () => {
      state.flow = f.results && f.results.length > 1 ? { ...f, step: 'results' } : newFlow(f);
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
    v.innerHTML = `
      <div class="row" style="margin-bottom:12px">
        <button class="btn small" id="back">${ic('left')}Selezione</button>
        <span class="hint grow">${esc(f.release.artista)} – ${esc(f.release.titolo)}</span>
      </div>
      <div class="review">${f.review.map((t, i) => `
        <div class="card" data-i="${i}">
          <div class="pos">${esc(t.posizione)}${t.lyr && t.lyr.conscious ? '<span class="tag t-tag" data-tag="conscious" title="conscious: aggiunto ai tag">conscious</span>' : ''}</div>
          <label class="f">Titolo</label><input type="text" data-k="titolo" value="${esc(t.titolo)}">
          <label class="f">Artista</label><input type="text" data-k="artista" value="${esc(t.artista)}">
          <label class="f">Generi (separati da virgola)</label><input type="text" data-k="generi" autocapitalize="none" class="g-in" value="${esc(t.generi)}">
          ${tagsField(t.tags)}
          <label class="f">BPM</label>
          <div class="bpm-in"><input type="text" inputmode="decimal" data-k="bpm" value="${esc(fmtBpm(t.bpm))}" placeholder="non trovato">
            <button class="btn" data-tap>Tap tempo</button></div>
          <div class="src">${t.fonte ? 'BPM da ' + esc(t.fonte) + ': verificalo sul tuo disco' : 'BPM non trovato online: usa il tap tempo'}</div>
          ${inOutFields(t)}
          ${lyricBox(t)}
        </div>`).join('')}</div>
      <button class="btn primary big" id="save" style="margin-top:16px">${(() => {
        const c = flowCrate();
        return c && c.tipo === 'manuale' ? `Salva in All Tunes e in “${esc(c.nome)}”` : 'Salva in All Tunes';
      })()} (${f.review.length + (flowCrate() ? (f.existing || []).length : 0)})</button>`;
    const sync = () => $$('.review .card').forEach((card) => {
      const t = f.review[Number(card.dataset.i)];
      $$('[data-k]', card).forEach((inp) => { t[inp.dataset.k] = inp.dataset.k === 'bpm' ? inp.value.replace(',', '.') : inp.value; });
    });
    $('#back').addEventListener('click', () => { sync(); f.step = 'release'; renderScan(); });
    const setWarn = (t, on) => { sync(); t.avvisi = on ? cleanG((t.lyr.avvisi || []).join(',')) : ''; renderScan(); };
    $$('[data-lyr-paste]').forEach((b) => b.addEventListener('click', () => {
      const t = f.review[Number(b.closest('.card').dataset.i)];
      sync();
      openPaste(t, (txt) => {
        const j = judgeLyrics(txt);
        t.testo = txt;
        t.lyr = { ...pastedLyr(txt), avvisi: j.avvisi, conscious: j.conscious, motivo: j.motivo, metodo: j.metodo };
        t.avvisi = cleanG(j.avvisi.join(','));
        if (j.conscious) t.tags = cleanG(t.tags + ',conscious');
        renderScan();
      });
    }));
    $$('[data-lyr-x]').forEach((b) => b.addEventListener('click', () => setWarn(f.review[Number(b.closest('.card').dataset.i)], false)));
    $$('[data-lyr-open]').forEach((b) => b.addEventListener('click', () => {
      const t = f.review[Number(b.closest('.card').dataset.i)];
      sync();
      const on = splitG(t.avvisi).length;
      const acts = on ? [{ label: 'Ignora l\'avviso', fn: () => setWarn(t, false) }]
        : (t.lyr.avvisi || []).length ? [{ label: 'Rimetti l\'avviso', primary: true, fn: () => setWarn(t, true) }] : [];
      openLyrics(t, t.lyr, acts);
    }));
    $$('[data-tap]').forEach((b) => b.addEventListener('click', async () => {
      const card = b.closest('.card');
      const inp = $('[data-k=bpm]', card);
      const val = await openTap(inp.value);
      if (val) { inp.value = fmtBpm(val); $('.src', card).textContent = 'BPM dal tap tempo'; }
    }));
    $('#save').addEventListener('click', () => safe(async () => {
      sync();
      const rel = f.release;
      const c = flowCrate();
      await write('saveDisc', {
        disc: { ...rel, barcode: f.scanned || rel.barcode },
        tracks: f.review.map(({ lyr, ...t }) => ({ ...t, generi: cleanG(t.generi), avvisi: cleanG(t.avvisi), tags: cleanG(t.tags), bpm: String(t.bpm).replace(',', '.') })),
      });
      const n = f.review.length;
      let msg = `${n === 1 ? 'Pezzo salvato' : n + ' pezzi salvati'} in All Tunes`;
      if (c) {
        const pos = new Set(f.review.map((t) => String(t.posizione)));
        const saved = state.data.tunes.filter((t) => t.disc_id === 'dg' + rel.discogs_id && pos.has(String(t.posizione)));
        if (c.tipo === 'manuale') {
          const ids = [...new Set([...saved.map((t) => t.track_id), ...(f.existing || [])])];
          await write('addToCrate', { crate_id: c.crate_id, track_ids: ids }, `Aggiungo a “${c.nome}”…`);
          msg += ` e in “${c.nome}”`;
        } else {
          const inside = new Set(crateTunes(c).map((t) => t.track_id));
          const out = saved.filter((t) => !inside.has(t.track_id)).length;
          msg += out ? `: ${out} fuori da “${c.nome}”: non rispetta la regola` : ` e in “${c.nome}”`;
        }
      }
      toast(msg);
      state.flow = { step: 'search', mode: f.mode };
      location.hash = c ? '#crate/' + encodeURIComponent(c.crate_id) : '#tunes';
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
    <h2>Modifica</h2>
    <p class="hint">${esc(t.posizione)} · ${esc(t.disco)}</p>
    <label class="f">Titolo</label><input type="text" data-k="titolo" value="${esc(t.titolo)}">
    <label class="f">Artista</label><input type="text" data-k="artista" value="${esc(t.artista)}">
    <label class="f">Generi (separati da virgola)</label><input type="text" data-k="generi" autocapitalize="none" class="g-in" value="${esc(t.generi)}">
    ${tagsField(t.tags)}
    <label class="f">BPM</label>
    <div class="bpm-in"><input type="text" inputmode="decimal" data-k="bpm" value="${esc(fmtBpm(t.bpm))}">
      <button class="btn" data-a="tap">Tap tempo</button></div>
    ${inOutFields(t)}
    <input type="hidden" data-k="testo" value="${esc(t.testo)}">
    <label class="f">Avvisi sul testo (es. violenza, omofobia, volgare)</label><input type="text" data-k="avvisi" autocapitalize="none" value="${esc(t.avvisi)}" placeholder="nessuno">
    ${manual.length ? `<label class="f">Crate manuali</label>
      <div class="chips">${manual.map((c) => `<label class="chip"><input type="checkbox" value="${esc(c.crate_id)}" ${mine.has(c.crate_id) ? 'checked' : ''}> ${esc(c.nome)}</label>`).join('')}</div>` : ''}
    <div class="actions">${t.youtube ? `<a class="btn small" href="${esc(t.youtube)}" target="_blank" rel="noopener">YouTube</a>` : ''}
      <button class="btn small" data-a="lyrics">Testo</button>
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
    if (a === 'lyrics') {
      const cur = { titolo: $('[data-k=titolo]', m.el).value, artista: $('[data-k=artista]', m.el).value };
      const stored = $('[data-k=testo]', m.el);
      const show = (r) => openLyrics(cur, r, [{ label: 'Usa questi avvisi', primary: true, fn: (j) => {
        const v = r.metodo === 'Claude' ? { avvisi: r.avvisi || [], conscious: r.conscious } : j;
        $('[data-k=avvisi]', m.el).value = cleanG(v.avvisi.join(','));
        if (v.conscious) setTag($('.tag-pick', m.el), 'conscious', true);
        toast('Avvisi aggiornati: premi Salva per tenerli');
      } }]);
      const paste = () => openPaste(cur, (txt) => { stored.value = txt; show(pastedLyr(txt)); });
      if (stored.value) return show(pastedLyr(stored.value));
      busy('Cerco il testo…');
      let r;
      try { [r] = await api('lyrics', { tracks: [cur] }); } finally { busy(false); }
      if (!r || r.stato !== 'trovato') {
        toast(r && r.stato === 'strumentale' ? 'Strumentale secondo le fonti online: puoi incollare il testo' : 'Testo non trovato online: incollalo tu');
        return paste();
      }
      show(r);
      return;
    }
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
      tune.avvisi = cleanG(tune.avvisi);
      tune.tags = cleanG(tune.tags);
      const crate_ids = $$('.chips input:checked', m.el).map((c) => c.value);
      await write('updateTune', { tune, crate_ids });
      m.close(); toast('Salvato'); route();
    }
  }));
}

// ------------------------------------------------------------ aggiungere pezzi alle crate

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

// ------------------------------------------------------------ playlist su YouTube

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

/** Tempo totale in breve: "48 min", "1h 05m". */
const fmtTot = (s) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
};
/**
 * Somma delle durate dei pezzi. Se qualche pezzo non ha la durata (Discogs non la dà), il totale
 * finisce con "+": è il minimo, il tempo vero è di più. Nessuna durata: stringa vuota.
 */
function totDur(list) {
  let s = 0, miss = 0;
  list.forEach((t) => { const d = tuneDur(t); if (d) s += d; else miss++; });
  return s ? fmtTot(s) + (miss ? '+' : '') : '';
}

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
 * Quanto un video di YouTube somiglia al pezzo del disco.
 * Titolo e artista devono corrispondere; poi conta la versione: quella scritta sul disco
 * se c'è (Dub, Larry Levan Mix…), altrimenti preferisce quella lunga (extended, 12");
 * radio edit e 7" vanno bene, live, cover, karaoke e mix lunghi no. Se Discogs dà la durata, vince il risultato con la durata più vicina.
 */
/**
 * Qualità dell'audio di un video: conta meno della versione giusta, ma tra due video
 * equivalenti vince quello con l'audio migliore. label = cosa mostrare nella scheda.
 */
const artWords = (t) => words(String(t.artista).split(/,|&| feat\.? | ft\.? | and | vs\.? /i)[0]);
function audioQuality(c, arts = []) {
  const t = normT(c.title);
  const ch = normT(c.channel);
  let pts = 0;
  const label = [];
  if (c.art || / topic$/.test(ch)) { pts += 15; label.push('audio ufficiale'); }      // YouTube Music, dalle etichette
  else if (/vevo$/.test(ch) || (arts.length && arts.every((w) => ch.includes(w)))) { pts += 5; label.push('canale ufficiale'); }
  if (c.licensed) pts += 3;
  if (c.hd === true) { pts += 4; label.push('HD'); } else if (c.hd === false) pts -= 4;
  if (/\b(remaster(ed)?|hq|high quality|hd audio|320 ?kbps|lossless|flac|24 ?bit)\b/.test(t)) pts += 4;
  if (/\b(vinyl rip|from vinyl|vinyl version|needle drop|cassette|tape rip|radio rip)\b/.test(t)) { pts -= 6; label.push('rip'); }
  if (/\b(recorded|filmed|phone|iphone|camera|low quality|bad quality|audio only from)\b/.test(t)) { pts -= 15; label.push('audio scarso'); }
  return { pts, label: label.join(', ') };
}

const GOOD = 35; // sotto questo punteggio il pezzo non entra da solo nella playlist
function scoreCand(t, c) {
  const base = words(baseTitle(t.titolo));
  const cTitle = normT(c.title);
  const cAll = normT([c.title, c.artist, c.channel].join(' '));
  if (!base.length) return -100;
  const hit = base.filter((w) => cTitle.includes(w)).length / base.length;
  let s = hit === 1 ? 40 : 60 * hit - 30;
  const arts = artWords(t);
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
  s += audioQuality(c, arts).pts;
  if (/official (music )?video|videoclip/i.test(c.title)) s -= 5; // spesso montato più corto
  return Math.round(s);
}

// ---------- YouTube (tramite lo script, con l'account Google del foglio)

const ytIdOf = (url) => (String(url || '').match(/(?:v=|youtu\.be\/)([\w-]{11})/) || [])[1] || '';
const qClean = (x) => String(x).replace(/[&'’"“”]/g, ' ').replace(/\s+/g, ' ').trim();
/** Prima ricerca: artista principale e titolo completo (con la versione). */
const ytQuery = (t) => qClean(`${String(t.artista).split(/,|&/)[0]} ${t.titolo}`);
/** Seconda ricerca, se la prima non trova niente di buono: titolo senza parentesi e artista completo. */
const ytQuery2 = (t) => qClean(`${baseTitle(t.titolo)} ${t.artista}`);

/** Bottone "Playlist YouTube" di una crate: cerca le versioni, le fa controllare, crea la playlist. */
/**
 * Stato della playlist collegata a una crate, confrontando la crate con i video
 * che c'erano all'ultimo aggiornamento. null se la crate non ha una playlist.
 */
function plStatus(c, list) {
  if (!c.youtube_playlist) return null;
  const synced = String(c.youtube_videos || '').split(',').filter(Boolean);
  const want = list.map((t) => ytIdOf(t.youtube)).filter(Boolean);
  const noVideo = list.length - want.length;
  const added = want.filter((v) => !synced.includes(v)).length;
  const removed = synced.filter((v) => !want.includes(v)).length;
  const kept = synced.filter((v) => want.includes(v));
  const order = !added && !removed && kept.join() !== want.filter((v) => kept.includes(v)).join();
  return { url: c.youtube_playlist, noVideo, added, removed, order, ok: !added && !removed && !order };
}

function openPlaylist(c, list, after) {
  const linked = !!c.youtube_playlist;
  const m = modal(`
    <h2>${linked ? 'Aggiorna la playlist' : 'Playlist YouTube'} da “${esc(c.nome)}”</h2>
    <div id="pl-body"><p class="hint">Cerco le versioni dei tuoi dischi…</p></div>
    <div class="actions"><button class="btn" data-a="cancel">Chiudi</button></div>`, 'pl');
  m.el.addEventListener('click', (e) => {
    if (!e.target.closest('[data-a=cancel]')) return;
    m.close();
    if (m.done && after) after();
  });
  safe(async () => {
    try { await plSearch(m, c, list); } catch (e) { m.close(); throw e; }
  });
}

async function plSearch(m, c, list) {
  if (!list.length && !c.youtube_playlist) throw new Error('La crate è vuota');
  const rows = list.map((t) => ({ t, cands: [], pick: -1, err: '' }));
  // i video scelti in passato non si cercano di nuovo: le ricerche su YouTube sono 100 al giorno
  const saved = rows.filter((r) => ytIdOf(r.t.youtube));
  const todo = rows.filter((r) => !ytIdOf(r.t.youtube));
  try {
    if (saved.length) {
      busy('Recupero i video già scelti…');
      const info = await api('ytVideos', { ids: saved.map((r) => ytIdOf(r.t.youtube)) });
      saved.forEach((r, i) => { if (info[i]) r.cands = [info[i]]; else todo.push(r); });
    }
    const search = async (list, query, what) => {
      for (let i = 0; i < list.length; i += 10) {
        busy(`${what}… ${Math.min(i + 10, list.length)}/${list.length}`);
        const chunk = list.slice(i, i + 10);
        const res = await api('ytSearch', { queries: chunk.map((r) => query(r.t)) });
        chunk.forEach((r, j) => {
          (res[j].cands || []).forEach((x) => { if (!r.cands.some((y) => y.id === x.id)) r.cands.push(x); });
          r.err = res[j].error || '';
        });
        if (res.some((x) => x.error)) {
          toast(res.find((x) => x.error).error, true);
          list.slice(i + 10).forEach((r) => { r.err = 'non cercato'; });
          return false;
        }
      }
      return true;
    };
    if (await search(todo, ytQuery, 'Cerco su YouTube')) {
      // dove non c'è niente di buono, una seconda ricerca più larga
      const again = todo.filter((r) => !r.err && !r.cands.some((x) => scoreCand(r.t, x) >= GOOD) && ytQuery2(r.t) !== ytQuery(r.t));
      if (again.length) await search(again, ytQuery2, 'Seconda ricerca');
    }
  } finally { busy(false); }
  rows.forEach((r) => {
    r.cands.forEach((x) => { x.score = scoreCand(r.t, x); });
    const s = ytIdOf(r.t.youtube);
    r.cands.sort((a, b) => (b.id === s) - (a.id === s) || b.score - a.score);
    r.manual = false;
    r.saved = !!s && r.cands[0] && r.cands[0].id === s;
    r.pick = r.cands.length && (r.saved || r.cands[0].score >= GOOD) ? 0 : -1;
  });
  plReview(m, c, rows);
}

function plReview(m, c, rows) {
  const linked = !!c.youtube_playlist;
  const opt = (x, i, r) => `<option value="${i}" ${r.pick === i ? 'selected' : ''}>${esc(
    [x.title, x.channel, fmtDur(x.dur), audioQuality(x, artWords(r.t)).label].filter(Boolean).join(' · '))}${x.score >= GOOD + 30 ? ' ★' : ''}</option>`;
  const body = $('#pl-body', m.el);
  const draw = () => {
    const n = rows.filter((r) => r.pick >= 0).length;
    body.innerHTML = `
      <p class="hint">★ = versione molto probabile. Controlla le righe gialle: lì non ho trovato una versione sicura.
        Tocca ${ic('play')} per ascoltare.</p>
      <ul class="pl-rows">${rows.map((r, i) => {
        const x = r.cands[r.pick];
        const warn = r.pick < 0 || (!r.saved && x.score < GOOD + 30);
        const d = tuneDur(r.t);
        return `<li class="${warn ? 'warn' : ''}" data-i="${i}">
          <div class="l1">${r.t.posizione ? `<span class="pos">${esc(r.t.posizione)}</span>` : ''}<span class="title">${esc(r.t.titolo)}</span>
            <span class="artist">${esc(r.t.artista)}${d ? ' · ' + fmtDur(d) : ''}</span></div>
          <div class="row">
            <select class="grow" aria-label="Versione per ${esc(r.t.titolo)}">${r.cands.map((x, k) => opt(x, k, r)).join('')}
              <option value="-1" ${r.pick < 0 ? 'selected' : ''}>${r.cands.length ? '— non mettere —' : (r.err ? '— ' + esc(r.err) + ' —' : '— non trovato —')}</option>
              <option value="-2">Incolla un link YouTube…</option></select>
            ${x ? `<a class="btn small" href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="Ascolta">${ic('play')}</a>` : ''}
          </div>${r.pasting ? `<div class="row pl-paste"><input type="url" class="grow" placeholder="https://www.youtube.com/watch?v=…" aria-label="Link YouTube">
              <button class="btn small" data-paste>Usa</button></div>` : ''}
          ${r.manual && r.pick === 0 ? '<div class="r">scelto da te</div>' : r.saved && r.pick === 0 ? '<div class="r">scelta salvata l\'ultima volta</div>' : ''}</li>`;
      }).join('')}</ul>
      ${linked ? `<p class="hint">La crate è collegata a <a href="${esc(c.youtube_playlist)}" target="_blank" rel="noopener">questa playlist</a>:
          aggiungo i pezzi nuovi, tolgo quelli che non ci sono più (anche i video aggiunti a mano su YouTube) e rimetto l'ordine della crate.</p>
        <button class="btn primary big" id="pl-go" ${n || rows.length === 0 ? '' : 'disabled'}>Aggiorna playlist (${n})</button>`
      : `<label class="f">Nome della playlist</label>
        <input type="text" id="pl-name" value="${esc(state.plName || c.nome)}">
        <button class="btn primary big" id="pl-go" ${n ? '' : 'disabled'} style="margin-top:12px">Crea playlist su YouTube (${n})</button>
        <p class="hint">La playlist è non in elenco (la vede solo chi ha il link) e resta collegata alla crate: la prossima volta si aggiorna, senza crearne una nuova.</p>`}
      <p class="hint">I video scelti restano salvati nel foglio (colonna youtube) per la prossima volta.</p>`;
  };
  draw();
  body.onchange = (e) => {
    const li = e.target.closest('li[data-i]');
    if (!li || e.target.tagName !== 'SELECT') return;
    const r = rows[Number(li.dataset.i)];
    if (Number(e.target.value) === -2) r.pasting = true; else { r.pick = Number(e.target.value); r.pasting = false; }
    if ($('#pl-name', m.el)) state.plName = $('#pl-name', m.el).value;
    draw();
    if (r.pasting) $('.pl-paste input', body.querySelector(`li[data-i="${li.dataset.i}"]`)).focus();
  };
  body.onclick = (e) => {
    if (e.target.closest('[data-paste]')) {
      const li = e.target.closest('li[data-i]');
      const r = rows[Number(li.dataset.i)];
      const id = ytIdOf($('.pl-paste input', li).value) || (($('.pl-paste input', li).value.match(/shorts\/([\w-]{11})/) || [])[1]);
      if (!id) return toast('Non è un link di un video YouTube', true);
      return safe(async () => {
        busy('Leggo il video…');
        let info;
        try { info = (await api('ytVideos', { ids: [id] }))[0]; } finally { busy(false); }
        if (!info) return toast('Video non trovato o privato', true);
        info.score = scoreCand(r.t, info);
        r.cands = [info, ...r.cands.filter((x) => x.id !== id)];
        r.pick = 0; r.manual = true; r.pasting = false;
        draw();
      });
    }
    if (e.target.id === 'pl-go') safe(() => plCreate(m, c, rows, ($('#pl-name', m.el) ? $('#pl-name', m.el).value.trim() : '') || c.nome));
  };
}

async function plCreate(m, c, rows, title) {
  const chosen = rows.filter((r) => r.pick >= 0).map((r) => ({ t: r.t, x: r.cands[r.pick] }));
  const linked = !!c.youtube_playlist;
  busy(linked ? 'Aggiorno la playlist su YouTube…' : 'Creo la playlist su YouTube…');
  const req = {
    crate_id: c.crate_id, title, description: `Dalla crate “${c.nome}” di DJ Crates Manager`,
    ids: chosen.map((x) => x.x.id),
    // ricorda i video scelti per ogni pezzo
    links: chosen.filter((x) => x.x.url !== x.t.youtube).map((x) => ({ track_id: x.t.track_id, youtube: x.x.url })),
  };
  let r;
  try {
    r = await api('ytPlaylist', req);
    // appena creata, YouTube a volte rifiuta i video per un po': si aspetta e si completa la stessa playlist
    for (let k = 0; k < 2 && r.created && r.error && !/Quota/.test(r.error) && r.added < r.total; k++) {
      busy('Completo la playlist su YouTube…');
      await new Promise((ok) => setTimeout(ok, 5000));
      const r2 = await api('ytPlaylist', { ...req, links: [], fresh: true });
      r = { ...r2, created: true, added: r.added + r2.added };
    }
  } finally { busy(false); }
  setData(r.data);
  state.plName = '';
  m.done = true;
  const what = [r.added && `${r.added} aggiunti`, r.removed && `${r.removed} tolti`, r.moved && `${r.moved} spostati`].filter(Boolean).join(', ');
  $('#pl-body', m.el).innerHTML = `
    <p><b>${r.created ? `Playlist “${esc(title)}” creata` : 'Playlist aggiornata'}</b>: ${r.total} video${what ? ` (${what})` : ', era già a posto'}.</p>
    ${r.error ? `<p class="hint">Non ho finito: ${esc(r.error)}. Riprova più tardi, riparte da dove si è fermato.</p>` : ''}
    <a class="btn primary big" id="pl-open" href="${esc(r.url)}" target="_blank" rel="noopener">Apri su YouTube</a>`;
}

// ------------------------------------------------------------ ascolto (anteprime Deezer, poi YouTube)

/*
 * Pressione lunga su un pezzo → "Ascolta": 30 secondi del pezzo, poi i successivi della lista, nell'ordine
 * in cui si vedono. Prima fonte l'anteprima di Deezer, ma solo se titolo, artista e versione tornano
 * (stesso punteggio usato per le playlist). Altrimenti 30 secondi da YouTube: il video già scelto per il
 * pezzo o il miglior risultato della ricerca. Deezer è un normale audio e continua a schermo spento;
 * YouTube ha bisogno del suo riquadro visibile e senza Premium si ferma a schermo spento.
 */
const player = { queue: [], i: -1, name: '', audio: null, found: new Map(), run: 0, src: null, yt: null };
const PREVIEW_TTL = 30 * 60 * 1000; // i link delle anteprime di Deezer scadono: dopo mezz'ora si cercano di nuovo
const CLIP = 30;                    // secondi di ogni anteprima YouTube
const LS_YT = 'cd.ytprev';          // video YouTube trovati per l'ascolto (le ricerche sono 100 al giorno)

/** Chiamata all'API pubblica di Deezer in JSONP (non permette fetch da un altro sito). */
function deezerJsonp(path) {
  return new Promise((resolve, reject) => {
    const cb = 'dz' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const s = document.createElement('script');
    const done = (fn, v) => { clearTimeout(timer); delete window[cb]; s.remove(); fn(v); };
    const timer = setTimeout(() => done(reject, new Error('Deezer non risponde')), 8000);
    window[cb] = (j) => done(resolve, j);
    s.onerror = () => done(reject, new Error('Deezer non raggiungibile'));
    s.src = `https://api.deezer.com${path}${path.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`;
    document.head.appendChild(s);
  });
}

/** Anteprima di Deezer con la versione giusta: { kind: 'dz', url, cover } o null. */
async function deezerPreview(t) {
  const art = String(t.artista || '').split(/,|&| feat\.? | ft\.? /i)[0].trim();
  const tit = baseTitle(t.titolo);
  const qs = [...new Set([
    art && `artist:"${qClean(art)}" track:"${qClean(tit)}"`,
    qClean(`${art} ${tit}`),
    qClean(`${art} ${t.titolo}`),
  ].filter(Boolean))];
  const seen = new Map();
  for (const q of qs) {
    // se il telefono non arriva a Deezer direttamente, la ricerca passa dallo script del foglio
    const r = await deezerJsonp('/search?limit=25&q=' + encodeURIComponent(q))
      .catch(() => api('dzSearch', { q }).catch(() => null));
    ((r && r.data) || []).filter((x) => x.preview).forEach((x) => {
      // stesso formato dei video di YouTube, così vale lo stesso punteggio (versione, durata, artista)
      seen.set(x.id, { x, s: scoreCand(t, { title: x.title, artist: x.artist && x.artist.name, channel: '', dur: x.duration }) });
    });
    const best = [...seen.values()].sort((a, b) => b.s - a.s)[0];
    if (best && best.s >= GOOD) {
      return { kind: 'dz', url: best.x.preview, cover: (best.x.album && (best.x.album.cover_medium || best.x.album.cover)) || '' };
    }
  }
  return null;
}

/** Video YouTube per l'ascolto: quello già scelto per il pezzo, poi quello trovato prima, poi una ricerca. */
async function youtubePreview(t) {
  const saved = ytIdOf(t.youtube);
  if (saved) return { kind: 'yt', id: saved, dur: 0 };
  const mem = JSON.parse(localStorage.getItem(LS_YT) || '{}');
  const m = mem[t.track_id];
  if (m && m.id) return { kind: 'yt', id: m.id, dur: m.dur || 0 };
  if (m && Date.now() - m.at < 7 * 864e5) return null; // non trovato di recente: niente nuova ricerca per una settimana
  const [res] = await api('ytSearch', { queries: [ytQuery(t)] });
  if (res.error) throw new Error(res.error);
  const best = (res.cands || []).map((x) => ({ x, s: scoreCand(t, x) })).sort((a, b) => b.s - a.s)[0];
  const ok = best && best.s >= GOOD;
  mem[t.track_id] = ok ? { id: best.x.id, dur: best.x.dur || 0 } : { at: Date.now() };
  localStorage.setItem(LS_YT, JSON.stringify(mem));
  return ok ? { kind: 'yt', id: best.x.id, dur: best.x.dur || 0 } : null;
}

/** Fonte per un pezzo: Deezer se ha la versione giusta, altrimenti YouTube. null se nessuna delle due. */
async function previewOf(t, { yt = true } = {}) {
  const old = player.found.get(t.track_id);
  if (old && Date.now() - old.at < PREVIEW_TTL && (old.p || !yt)) return old.p;
  let p = await deezerPreview(t).catch(() => null);
  let err = '';
  if (!p && yt) p = await youtubePreview(t).catch((e) => { err = e.message; return null; });
  if (p || yt) player.found.set(t.track_id, { p, at: Date.now() });
  if (!p && err) throw new Error(err);
  return p;
}

const curTune = () => state.data.tunes.find((t) => t.track_id === player.queue[player.i]);

function audioEl() {
  if (player.audio) return player.audio;
  const a = player.audio = new Audio();
  a.preload = 'auto';
  a.addEventListener('ended', () => skip(1, true));
  a.addEventListener('play', drawPlayer);
  a.addEventListener('pause', drawPlayer);
  a.addEventListener('timeupdate', () => { if (player.src && player.src.kind === 'dz') progress(a.currentTime / (a.duration || 30)); });
  a.addEventListener('error', () => { if (a.src && player.src && player.src.kind === 'dz') skip(1, true); });
  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    const set = (k, fn) => { try { ms.setActionHandler(k, fn); } catch (e) { /* non supportata */ } };
    set('play', () => toggle(true));
    set('pause', () => toggle(false));
    set('previoustrack', () => skip(-1));
    set('nexttrack', () => skip(1));
    set('stop', stopPlayer);
  }
  return a;
}

const progress = (f) => { const bar = $('#player .pl-prog i'); if (bar) bar.style.width = `${Math.min(1, Math.max(0, f)) * 100}%`; };

// ---------- player YouTube (IFrame API), nel riquadro sopra la barra

let ytApi = null;
function loadYtApi() {
  if (ytApi) return ytApi;
  ytApi = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve();
    window.onYouTubeIframeAPIReady = () => resolve();
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytApi = null; reject(new Error('YouTube non raggiungibile')); };
    document.head.appendChild(s);
  });
  return ytApi;
}

/** Crea (una volta) il player nel riquadro e carica il video id dal secondo start. */
async function ytPlay(id, start) {
  await loadYtApi();
  $('#yt-box').hidden = false;
  document.body.classList.add('has-yt');
  const y = player.yt;
  if (y && y.ready) { y.p.loadVideoById({ videoId: id, startSeconds: start }); return; }
  player.yt = { ready: false, p: null };
  await new Promise((resolve) => {
    player.yt.p = new YT.Player('yt-frame', {
      width: '100%', height: '100%', videoId: id,
      playerVars: { start: Math.floor(start), autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: (e) => { player.yt.ready = true; e.target.playVideo(); resolve(); },
        onStateChange: (e) => { if (e.data === 0) skip(1, true); else drawPlayer(); }, // 0 = finito
        onError: () => skip(1, true),
      },
    });
  });
}

function ytStop() {
  clearInterval(player.ytTimer);
  if (player.yt && player.yt.ready) player.yt.p.stopVideo();
  $('#yt-box').hidden = true;
  document.body.classList.remove('has-yt');
}

const ytPlaying = () => !!(player.yt && player.yt.ready && player.yt.p.getPlayerState() === 1);

/** Fa partire la lista ids dal pezzo startId. name: da dove viene (crate o All Tunes). */
function playList(ids, startId, name) {
  player.queue = ids;
  player.name = name;
  player.i = Math.max(0, ids.indexOf(startId));
  playAt(player.i);
}

/** Suona il pezzo in posizione i; se non si trova né su Deezer né su YouTube lo dice e passa al successivo. */
async function playAt(i, dir = 1) {
  const run = ++player.run;
  const a = audioEl();
  player.i = i;
  player.src = null;
  player.status = 'Cerco l’anteprima…';
  a.pause();
  clearInterval(player.ytTimer);
  drawPlayer();
  const t = curTune();
  let p = null, err = '';
  try { p = t ? await previewOf(t) : null; } catch (e) { err = e.message; }
  if (run !== player.run) return; // nel frattempo è stato scelto un altro pezzo
  if (!p) {
    const j = i + dir;
    if (t) toast(`“${t.titolo}”: ${err || 'non trovato né su Deezer né su YouTube'}`, !!err);
    if (j >= 0 && j < player.queue.length && !err) return playAt(j, dir);
    ytStop();
    player.status = err || 'Non trovato né su Deezer né su YouTube';
    drawPlayer();
    return;
  }
  player.src = p;
  player.status = '';
  if (p.kind === 'dz') {
    ytStop();
    a.src = p.url;
    a.play().catch(() => drawPlayer());
  } else {
    a.removeAttribute('src');
    // 30 secondi da circa un terzo del pezzo, come le anteprime dei negozi (dopo l'intro)
    const start = p.dur > CLIP * 2 ? Math.round(Math.min(p.dur / 3, p.dur - CLIP - 5)) : 0;
    p.start = start;
    try { await ytPlay(p.id, start); } catch (e) { if (run === player.run) { player.status = e.message; drawPlayer(); } return; }
    if (run !== player.run) return;
    player.ytTimer = setInterval(() => {
      const y = player.yt && player.yt.ready && player.yt.p;
      if (!y || run !== player.run) return clearInterval(player.ytTimer);
      // per i video già scelti la durata arriva solo dal player: si sposta l'inizio quando la si conosce
      if (!p.dur && y.getDuration() > CLIP * 2) {
        p.dur = y.getDuration();
        p.start = Math.round(Math.min(p.dur / 3, p.dur - CLIP - 5));
        y.seekTo(p.start, true);
      }
      const f = (y.getCurrentTime() - p.start) / CLIP;
      progress(f);
      if (f >= 1) { clearInterval(player.ytTimer); skip(1, true); }
    }, 500);
  }
  if ('mediaSession' in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.titolo, artist: t.artista || '', album: player.name,
      artwork: p.cover ? [{ src: p.cover, sizes: '250x250', type: 'image/jpeg' }] : [],
    });
  }
  drawPlayer();
  // prepara il prossimo su Deezer (senza spendere ricerche YouTube): a schermo spento il cambio è più rapido
  const nx = state.data.tunes.find((x) => x.track_id === player.queue[i + 1]);
  if (nx) previewOf(nx, { yt: false }).catch(() => {});
}

/** Pezzo successivo (+1) o precedente (−1). Alla fine della lista si ferma. */
function skip(dir, auto = false) {
  if (!player.queue.length) return;
  const a = audioEl();
  const j = player.i + dir;
  if (dir < 0 && !auto && player.src && player.src.kind === 'dz' && a.currentTime > 3) { a.currentTime = 0; return; } // prima torna all'inizio
  if (j < 0) { playAt(player.i); return; }
  if (j >= player.queue.length) {
    a.pause();
    ytStop();
    player.src = null;
    player.status = 'Fine della lista';
    drawPlayer();
    return;
  }
  playAt(j, dir);
}

/** Play (on true), pausa (false) o inverte. */
function toggle(on) {
  const s = player.src;
  if (!s) { playAt(player.i); return; } // fine lista o non trovato: riprova da qui
  if (s.kind === 'dz') {
    const a = audioEl();
    if (on === undefined ? a.paused : on) a.play(); else a.pause();
  } else if (player.yt && player.yt.ready) {
    if (on === undefined ? !ytPlaying() : on) player.yt.p.playVideo(); else player.yt.p.pauseVideo();
  }
}

function stopPlayer() {
  player.run++;
  if (player.audio) { player.audio.pause(); player.audio.removeAttribute('src'); player.audio.load(); }
  ytStop();
  player.queue = [];
  player.i = -1;
  player.src = null;
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  drawPlayer();
}

/** Barra del lettore sopra le schede in basso. */
function drawPlayer() {
  const el = $('#player');
  const t = player.queue.length ? curTune() : null;
  document.body.classList.toggle('has-player', !!t);
  if (!t) { el.hidden = true; el.innerHTML = ''; return; }
  const s = player.src;
  const playing = s ? (s.kind === 'dz' ? !audioEl().paused : ytPlaying()) : false;
  // prima la posizione (o l'avviso) e la fonte, poi l'artista: se la riga è lunga si taglia l'artista
  const sub = player.status || [`${player.i + 1}/${player.queue.length}`, s.kind === 'dz' ? 'Deezer' : 'YouTube', t.artista].filter(Boolean).join(' · ');
  el.hidden = false;
  el.innerHTML = `
    <div class="pl-prog"><i></i></div>
    <button class="pl-info" data-p="info" aria-label="Apri il pezzo">
      ${s && s.cover ? `<img src="${esc(s.cover)}" alt="">` : `<span class="pl-ph">${ic('music')}</span>`}
      <span class="pl-t"><b>${esc(t.titolo)}</b><span>${esc(sub)}</span></span>
    </button>
    <button class="pl-b" data-p="prev" aria-label="Precedente">${ic('prev')}</button>
    <button class="pl-b main" data-p="toggle" aria-label="${playing ? 'Pausa' : 'Riproduci'}">${ic(playing ? 'pause' : 'play')}</button>
    <button class="pl-b" data-p="next" aria-label="Successivo">${ic('next')}</button>
    <button class="pl-b" data-p="stop" aria-label="Chiudi il lettore">${ic('x')}</button>`;
}

$('#player').addEventListener('click', (e) => {
  const b = e.target.closest('[data-p]');
  if (!b) return;
  const k = b.dataset.p;
  if (k === 'info') { const t = curTune(); if (t) openTuneEditor(t.track_id); }
  else if (k === 'prev') skip(-1);
  else if (k === 'next') skip(1);
  else if (k === 'stop') stopPlayer();
  else if (k === 'toggle') toggle();
});

// ------------------------------------------------------------ gesti sulle liste

/*
 * Dopo uno swipe o una pressione lunga il browser può generare un click (soprattutto col dito),
 * anche su una riga appena ridisegnata: lo si scarta. Il "fantasma" vale fino a poco dopo
 * che il dito si alza.
 */
let ghost = false, ghostTimer;
const eatClickSoon = () => { ghost = true; clearTimeout(ghostTimer); ghostTimer = setTimeout(() => { ghost = false; }, 400); };
document.addEventListener('click', (e) => {
  if (!ghost) return;
  ghost = false;
  e.stopImmediatePropagation();
  e.preventDefault();
}, true);
['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, () => { if (ghost) eatClickSoon(); }));

/**
 * Swipe a sinistra e pressione lunga sulle righe di una lista.
 * onSwipe(id): riga trascinata a sinistra oltre la soglia. onLong(id): dito fermo per mezzo secondo.
 */
function gestures(ul, rowSel, { onSwipe, onLong } = {}) {
  const LONG_MS = 500, MOVE = 10, SWIPE = 90;
  let g = null; // gesto in corso
  const reset = () => {
    if (!g) return;
    clearTimeout(g.timer);
    g.li.classList.remove('swiping', 'armed');
    g.li.style.transform = '';
    g = null;
  };
  ul.addEventListener('pointerdown', (e) => {
    const li = e.target.closest(rowSel);
    if (!li || e.button > 0 || e.target.closest('button, input, a')) return;
    g = { li, id: li.dataset.id, x: e.clientX, y: e.clientY, dx: 0, swiping: false };
    if (onLong) {
      g.timer = setTimeout(() => {
        if (!g || g.swiping) return;
        const id = g.id;
        reset();
        ghost = true; // il click che arriva quando il dito si alza non deve contare
        if (navigator.vibrate) navigator.vibrate(30);
        onLong(id);
      }, LONG_MS);
    }
  });
  ul.addEventListener('pointermove', (e) => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.swiping) {
      if (Math.abs(dx) < MOVE && Math.abs(dy) < MOVE) return;
      clearTimeout(g.timer);
      if (!onSwipe || dx > 0 || Math.abs(dy) > Math.abs(dx)) { g = null; return; } // scorrimento normale
      g.swiping = true;
      g.li.classList.add('swiping');
    }
    g.dx = Math.min(0, dx);
    g.li.style.transform = `translateX(${g.dx}px)`;
    g.li.classList.toggle('armed', g.dx < -SWIPE);
  });
  ul.addEventListener('pointerup', () => {
    if (!g) return;
    const fire = g.swiping && g.dx < -SWIPE;
    const id = g.id;
    if (g.swiping) eatClickSoon();
    reset();
    if (fire) setTimeout(() => onSwipe(id), 0);
  });
  ul.addEventListener('pointercancel', reset);
  ul.addEventListener('contextmenu', (e) => { if (e.target.closest(rowSel)) e.preventDefault(); });
}

// ------------------------------------------------------------ selezione multipla

/** Selezione multipla attiva: { key, ids: Set } oppure null. Una sola lista alla volta. */
const selOf = (key) => (state.sel && state.sel.key === key ? state.sel.ids : null);
const startSel = (key, id, redraw) => { state.sel = { key, ids: new Set([id]) }; redraw(); };
const endSel = () => { state.sel = null; };

/** Esegue un'azione su più elementi uno alla volta, mostrando l'avanzamento. */
async function writeEach(ids, action, payload, verb) {
  let i = 0;
  for (const id of ids) {
    i++;
    await write(action, payload(id), ids.length > 1 ? `${verb} ${i} di ${ids.length}…` : `${verb}…`);
  }
}

/**
 * Lista di pezzi con swipe (elimina) e pressione lunga (menu: Seleziona e le stesse azioni della selezione).
 * swipe: { run(id) } azione dello swipe, già con conferma.
 * actions: azioni sui pezzi, nel menu della pressione lunga e sotto la lista durante la selezione: { id, label, cls, run(ids) }.
 */
function pieceList(root, key, getList, { extra, onExtra, onRow, swipe, actions, emptyMsg, rerender, hand, onCount }) {
  const sel = selOf(key);
  root.innerHTML = `
    ${sel ? `<div class="row sel-head">
        <button class="btn small" id="sel-all">Tutti</button>
        <span class="hint grow" id="sel-n"></span>
        <button class="btn small" id="sel-off">Fine</button></div>` : ''}
    <div class="piece-list"></div>
    ${sel ? `<div class="sel-bar">${actions.map((a) => `<button class="btn ${a.cls || ''}" data-sa="${a.id}" disabled>${a.icon ? ic(a.icon) : ''}${esc(a.label)}</button>`).join('')}</div>` : ''}`;
  const listEl = $('.piece-list', root);
  if (!sel) {
    mountList(listEl, key, getList, {
      extra, onExtra, onRow, emptyMsg, hand, onCount,
    });
    gestures($('.tunes', listEl), '.tune', {
      onSwipe: (id) => swipe.run(id),
      onLong: (id) => tuneMenu(id, actions, () => startSel(key, id, rerender), () => {
        // la coda è la lista come si vede (ricerca, filtri e ordinamento)
        const st = state.lists[key];
        const ids = filterSort(getList(), st.q, st.desc, !!(hand && hand.on)).map((t) => t.track_id);
        playList(ids, id, $('#title').textContent);
      }),
    });
    return;
  }
  const upd = () => {
    $('#sel-n', root).textContent = sel.size ? `${sel.size} selezionati` : 'Tocca i pezzi da scegliere';
    actions.forEach((a) => {
      const b = $(`[data-sa="${a.id}"]`, root);
      b.disabled = !sel.size;
      b.innerHTML = `${a.icon ? ic(a.icon) : ''}${esc(a.label)} (${sel.size})`;
    });
  };
  const toggle = (tid, on) => { if (on) sel.add(tid); else sel.delete(tid); upd(); };
  const redraw = mountList(listEl, key, getList, {
    extra: (t) => `<input type="checkbox" data-act="pick" ${sel.has(t.track_id) ? 'checked' : ''} aria-label="Scegli">`,
    onRow: (tid) => {
      const cb = $(`.tune[data-id="${CSS.escape(tid)}"] input`, listEl);
      cb.checked = !cb.checked;
      toggle(tid, cb.checked);
    },
    onExtra: (tid, act, cb) => toggle(tid, cb.checked),
    emptyMsg,
    onCount,
    hand: hand && { on: hand.on, fixed: true },
  });
  $('#sel-all', root).addEventListener('click', () => {
    const st = state.lists[key];
    const shown = filterSort(getList(), st.q, st.desc, !!(hand && hand.on)).map((t) => t.track_id);
    const allOn = shown.length && shown.every((id) => sel.has(id));
    shown.forEach((id) => (allOn ? sel.delete(id) : sel.add(id)));
    redraw(); upd();
  });
  $('#sel-off', root).addEventListener('click', () => { endSel(); rerender(); });
  actions.forEach((a) => $(`[data-sa="${a.id}"]`, root).addEventListener('click', () => a.run([...sel])));
  upd();
}

/** Menu della pressione lunga su un pezzo: Ascolta, Seleziona, poi le azioni della lista. */
function tuneMenu(id, actions, select, listen) {
  const t = state.data.tunes.find((x) => x.track_id === id);
  if (!t) return;
  const m = modal(`
    <div class="menu-h"><b>${esc(t.titolo)}</b>${t.artista ? ` <span>– ${esc(t.artista)}</span>` : ''}</div>
    ${listen ? `<button class="menu-b" data-m="play">${ic('play')}Ascolta</button>` : ''}
    <button class="menu-b" data-m="sel">Seleziona</button>
    ${actions.map((a) => `<button class="menu-b ${a.cls === 'danger' ? 'danger' : ''}" data-m="${a.id}">${a.icon ? ic(a.icon) : ''}${esc(a.label)}</button>`).join('')}
    <button class="menu-b cancel" data-m="cancel">Annulla</button>`, 'menu');
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    m.close();
    if (b.dataset.m === 'sel') select();
    else if (b.dataset.m === 'play') listen();
    else { const a = actions.find((x) => x.id === b.dataset.m); if (a) a.run([id]); }
  });
}

const tuneName = (id) => (state.data.tunes.find((t) => t.track_id === id) || {}).titolo || 'pezzo';

/** Elimina pezzi da All Tunes (e quindi da tutte le crate), dopo conferma. */
function deleteTunes(ids, after) {
  return safe(async () => {
    const msg = ids.length === 1
      ? `Eliminare “${tuneName(ids[0])}” da All Tunes e da tutte le crate?`
      : `Eliminare ${ids.length} pezzi da All Tunes e da tutte le crate?`;
    if (!confirm(msg)) return;
    await writeEach(ids, 'deleteTune', (id) => ({ track_id: id }), 'Elimino');
    endSel();
    toast(ids.length === 1 ? 'Pezzo eliminato' : `${ids.length} pezzi eliminati`);
    after();
  });
}

/** Toglie pezzi da una crate manuale (restano in All Tunes), dopo conferma. */
function removeFromCrate(c, ids, after) {
  return safe(async () => {
    const what = ids.length === 1 ? `“${tuneName(ids[0])}”` : `${ids.length} pezzi`;
    if (!confirm(`Togliere ${what} dalla crate “${c.nome}”? Resta${ids.length === 1 ? '' : 'no'} in All Tunes.`)) return;
    await writeEach(ids, 'removeFromCrate', (id) => ({ crate_id: c.crate_id, track_id: id }), 'Tolgo');
    endSel();
    toast(ids.length === 1 ? 'Tolto dalla crate' : `${ids.length} pezzi tolti dalla crate`);
    after();
  });
}

/** Elimina crate (i pezzi restano in All Tunes), dopo conferma. */
function deleteCrates(ids, after) {
  return safe(async () => {
    const name = (id) => (state.data.crates.find((c) => c.crate_id === id) || {}).nome;
    const msg = ids.length === 1
      ? `Eliminare la crate “${name(ids[0])}”? I pezzi restano in All Tunes.`
      : `Eliminare ${ids.length} crate? I pezzi restano in All Tunes.`;
    if (!confirm(msg)) return;
    await writeEach(ids, 'deleteCrate', (id) => ({ crate_id: id }), 'Elimino');
    endSel();
    toast(ids.length === 1 ? 'Crate eliminata' : `${ids.length} crate eliminate`);
    after();
  });
}

// ------------------------------------------------------------ controllo dei testi di pezzi già salvati

/**
 * Cerca i testi dei pezzi scelti e propone avvisi e "conscious": si vede cosa cambia,
 * si apre il testo di ognuno e si applica solo quello che si spunta.
 */
async function checkLyrics(ids, after) {
  const tunes = ids.map((id) => state.data.tunes.find((t) => t.track_id === id)).filter(Boolean);
  if (!tunes.length) return;
  const res = [];
  try {
    for (let i = 0; i < tunes.length; i += 10) {
      busy(tunes.length > 10 ? `Cerco i testi ${i + 1}–${Math.min(i + 10, tunes.length)} di ${tunes.length}…` : 'Cerco i testi…');
      const part = tunes.slice(i, i + 10);
      const ask = part.filter((t) => !t.testo);
      const got = ask.length ? await api('lyrics', { tracks: ask.map((t) => ({ titolo: t.titolo, artista: t.artista })) }) : [];
      res.push(...part.map((t) => (t.testo ? pastedLyr(t.testo) : got[ask.indexOf(t)])));
    }
  } finally { busy(false); }
  const rows = tunes.map((t, i) => {
    const r = res[i] || { stato: 'non trovato' };
    if (r.stato !== 'trovato') return { t, r };
    const v = r.metodo === 'Claude' ? { avvisi: r.avvisi || [], conscious: !!r.conscious } : judgeLyrics(r.testo);
    const avvisi = cleanG(v.avvisi.join(','));
    const addC = v.conscious && !splitG(t.tags).includes('conscious');
    const changed = avvisi !== cleanG(t.avvisi) || addC;
    return { t, r, avvisi, addC, changed };
  });
  const found = rows.filter((x) => x.r.stato === 'trovato').length;
  const nChanged = rows.filter((x) => x.changed).length;
  const chip = (a) => splitG(a).map((w) => `<span class="chip m-${esc(w)}">${ic('warn')}${esc(w)}</span>`).join('') || '<span class="hint">nessun avviso</span>';
  const m = modal(`
    <h2>Controllo dei testi</h2>
    <p class="hint">${found} testi trovati su ${rows.length}${nChanged ? ` · ${nChanged} da aggiornare: spunta quelli da applicare` : ' · niente da cambiare'}.
      Sono suggerimenti dell'elenco di parole: “Leggi” apre il testo completo.</p>
    <ul class="lchk">${rows.map((x, i) => `
      <li class="${x.changed ? 'chg' : ''}">
        ${x.changed ? `<input type="checkbox" data-i="${i}" checked aria-label="Applica a ${esc(x.t.titolo)}">` : '<span class="cb-ph"></span>'}
        <div class="grow"><div class="t">${esc(x.t.titolo)} <span class="hint">– ${esc(x.t.artista)}</span></div>
          <div class="m">${x.r.stato === 'trovato'
            ? (x.changed
              ? `${cleanG(x.t.avvisi) !== x.avvisi ? `${chip(x.t.avvisi)} → ${chip(x.avvisi)}` : chip(x.avvisi)}${x.addC ? ' <span class="chip m-conscious">+ conscious</span>' : ''}`
              : `nessuna modifica · ${chip(x.avvisi)}`)
            : `<span class="hint">${x.r.stato === 'strumentale' ? 'strumentale' : 'testo non trovato: incollalo dalla scheda del pezzo (Testo)'}</span>`}</div></div>
        ${x.r.stato === 'trovato' ? `<button class="btn small" data-read="${i}">Leggi</button>` : ''}
      </li>`).join('')}</ul>
    <div class="actions"><button class="btn" data-a="cancel">${nChanged ? 'Annulla' : 'Chiudi'}</button>
      ${nChanged ? `<button class="btn primary" data-a="ok">Applica (${nChanged})</button>` : ''}</div>`);
  const count = () => {
    const n = $$('.lchk input:checked', m.el).length;
    const ok = $('[data-a=ok]', m.el);
    if (ok) { ok.textContent = `Applica (${n})`; ok.disabled = !n; }
  };
  m.el.addEventListener('change', count);
  m.el.addEventListener('click', (e) => safe(async () => {
    const rd = e.target.closest('[data-read]');
    if (rd) { const x = rows[Number(rd.dataset.read)]; return openLyrics(x.t, x.r); }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') return m.close();
    if (a !== 'ok') return;
    const pick = $$('.lchk input:checked', m.el).map((cb) => rows[Number(cb.dataset.i)]);
    if (!pick.length) return;
    await writeEach(pick.map((x) => x.t.track_id), 'updateTune', (id) => {
      const x = pick.find((y) => y.t.track_id === id);
      const t = x.t;
      return { tune: {
        track_id: id, titolo: t.titolo, artista: t.artista, bpm: t.bpm, in: t.in, out: t.out,
        generi: t.generi, tags: x.addC ? cleanG(t.tags + ',conscious') : t.tags, avvisi: x.avvisi,
      } };
    }, 'Aggiorno');
    m.close();
    toast(pick.length === 1 ? 'Pezzo aggiornato' : `${pick.length} pezzi aggiornati`);
    if (after) after();
  }));
}

// ------------------------------------------------------------ viste

function renderTunes() {
  setTitle('All Tunes');
  const v = $('#view');
  const again = () => renderTunes();
  v.innerHTML = '<div class="g-filter" id="gf"></div><div id="list"></div>';
  const tunes = genreFilter($('#gf'), 'all', () => state.data.tunes, again);
  const total = state.data.tunes.length;
  pieceList($('#list'), 'all', tunes, {
    onCount: (n) => setSub(n === total ? `${total}` : `${n} di ${total}`),
    onRow: openTuneEditor,
    swipe: { run: (id) => deleteTunes([id], again) },
    actions: [
      { id: 'add', label: 'Aggiungi a crate', cls: 'primary', run: (ids) => openAddToCrate(ids, () => { endSel(); again(); }) },
      { id: 'lyr', icon: 'warn', label: 'Testi', run: (ids) => safe(() => checkLyrics(ids, () => { endSel(); again(); })) },
      { id: 'del', label: 'Elimina', cls: 'danger', run: (ids) => deleteTunes(ids, again) },
    ],
    emptyMsg: 'Ancora nessun pezzo: aggiungi il primo disco dalla scheda Aggiungi',
    rerender: again,
  });
}

function renderCrates() {
  setTitle('Crates', { sub: state.data.crates.length ? `${state.data.crates.length} crate` : '' });
  const v = $('#view');
  const cs = state.data.crates;
  const sel = selOf('crates');
  const again = () => renderCrates();
  v.innerHTML = `
    ${sel ? `<div class="row sel-head">
        <button class="btn small" id="sel-all">Tutte</button>
        <span class="hint grow" id="sel-n"></span>
        <button class="btn small" id="sel-off">Fine</button></div>`
      : '<button class="btn primary big" id="new">+ Nuova crate</button>'}
    <h3>Le tue crate</h3>
    ${cs.length ? `<ul class="crates">${cs.map((c) => `
      <li data-id="${esc(c.crate_id)}">
        ${sel ? `<input type="checkbox" ${sel.has(c.crate_id) ? 'checked' : ''} aria-label="Scegli">` : ''}
        <div class="n">${esc(c.nome)}<br><span class="r">${[c.tipo === 'dinamica' ? 'Dinamica: ' + esc(ruleText(c)) : 'Manuale', totDur(crateTunes(c))].filter(Boolean).join(' · ')}</span></div>
        <div class="c">${crateTunes(c).length}</div></li>`).join('')}</ul>
      ${sel ? '' : '<p class="count">Tieni premuto per selezionare, scorri a sinistra per eliminare</p>'}`
      : '<div class="empty">Nessuna crate. Creane una dinamica (per genere) o manuale.</div>'}
    ${sel ? '<div class="sel-bar"><button class="btn danger" id="sel-del" disabled>Elimina</button></div>' : ''}`;
  if (!sel) {
    $('#new').addEventListener('click', openNewCrate);
    $$('.crates li').forEach((li) => li.addEventListener('click', () => { location.hash = '#crate/' + li.dataset.id; }));
    if (cs.length) {
      gestures($('.crates'), 'li', {
        onSwipe: (id) => deleteCrates([id], again),
        onLong: (id) => startSel('crates', id, again),
      });
    }
    return;
  }
  const upd = () => {
    $('#sel-n').textContent = sel.size ? `${sel.size} selezionate` : 'Tocca le crate da scegliere';
    $('#sel-del').disabled = !sel.size;
    $('#sel-del').textContent = `Elimina (${sel.size})`;
  };
  $$('.crates li').forEach((li) => li.addEventListener('click', (e) => {
    const cb = $('input', li);
    if (e.target !== cb) cb.checked = !cb.checked;
    if (cb.checked) sel.add(li.dataset.id); else sel.delete(li.dataset.id);
    upd();
  }));
  $('#sel-all').addEventListener('click', () => {
    const allOn = cs.every((c) => sel.has(c.crate_id));
    cs.forEach((c) => (allOn ? sel.delete(c.crate_id) : sel.add(c.crate_id)));
    again();
  });
  $('#sel-off').addEventListener('click', () => { endSel(); again(); });
  $('#sel-del').addEventListener('click', () => deleteCrates([...sel], again));
  upd();
}

/**
 * Editor della regola di una crate dinamica: operatore AND/OR e generi/tag da includere o escludere (NOT).
 * Restituisce la funzione che dà { regola, operatore } come vanno salvati.
 */
function ruleEditor(root, c = {}) {
  let and = c.operatore === 'and';
  const items = new Map(); // genere normalizzato → { g, not }
  const put = (it) => items.set(normG(it.g)[0], it);
  parseRule(c.regola).forEach(put);
  // l'ordine dei chips resta fermo mentre si tocca
  const names = new Map();
  const name = (g) => { const k = normG(g)[0]; if (k && !names.has(k)) names.set(k, g); };
  [...[...items.values()].map((x) => x.g), ...allGenres(), ...allTags()].forEach(name);
  root.innerHTML = `
    <label class="f">Generi e tag</label>
    <div class="seg two" id="cop"><button type="button" data-op="or">OR · almeno uno</button><button type="button" data-op="and">AND · tutti</button></div>
    <p class="hint">Tocca un genere per includerlo, ancora per escluderlo (NOT), ancora per toglierlo.</p>
    <div class="chips" id="cgc"></div>
    <input type="text" id="cg" autocapitalize="none" enterkeyhint="done" placeholder="Cerca o aggiungi un genere…" aria-label="Cerca o aggiungi un genere o tag">
    <p class="rule-out" id="cgr" aria-live="polite"></p>`;
  const inp = $('#cg', root);
  const value = () => {
    const all = new Map(items);
    parseRule(inp.value).forEach((it) => all.set(normG(it.g)[0], it)); // anche quello che stai ancora scrivendo
    return { regola: [...all.values()].map((x) => (x.not ? '!' : '') + x.g).join(', '), operatore: and ? 'and' : '' };
  };
  const draw = () => {
    $$('#cop button', root).forEach((x) => {
      const on = (x.dataset.op === 'and') === and;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', on);
    });
    // scrivendo restano i chips che contengono il testo (niente riquadro dei suggerimenti: sparendo sposterebbe i chips sotto il dito)
    const q = normG(inp.value.replace(/^[!\s]+/, '')).join('');
    $('#cgc', root).innerHTML = [...names].filter(([k]) => !q || k.includes(q)).map(([k, g]) => {
      const it = items.get(k);
      return `<button type="button" class="chip ${it ? (it.not ? 'not' : 'on') : ''}" data-g="${esc(g)}">${it && it.not ? '<b>NOT</b> ' : ''}${esc(g)}</button>`;
    }).join('');
    const v = value();
    $('#cgr', root).innerHTML = v.regola
      ? `<b>${esc(ruleText(v))}</b> · ${nPezzi(crateTunes({ tipo: 'dinamica', ...v }).length)}` : 'Scegli almeno un genere o un tag';
  };
  // i generi seguiti da una virgola (o Invio) diventano chips
  const commit = (all) => {
    const parts = inp.value.split(',');
    const rest = all ? '' : parts.pop().trimStart();
    parseRule(parts.join(',')).forEach((it) => { name(it.g); put(it); });
    inp.value = rest;
    draw();
  };
  inp.addEventListener('input', () => { if (inp.value.includes(',')) commit(false); else draw(); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(true); } });
  root.addEventListener('click', (e) => {
    const op = e.target.closest('[data-op]');
    if (op) { and = op.dataset.op === 'and'; draw(); return; }
    const b = e.target.closest('[data-g]');
    if (!b) return;
    const k = normG(b.dataset.g)[0], it = items.get(k);
    if (!it) put({ g: b.dataset.g, not: false });
    else if (!it.not) it.not = true;
    else items.delete(k);
    inp.value = '';
    draw();
  });
  draw();
  return value;
}

/** Modifica di una crate: nome e, se dinamica, la regola. */
function openEditCrate(c) {
  const dyn = c.tipo === 'dinamica';
  const m = modal(`
    <h2>Modifica crate</h2>
    <label class="f">Nome</label><input type="text" id="cn" value="${esc(c.nome)}">
    ${dyn ? '<div id="dyn"></div>' : '<p class="hint">Crate manuale: i pezzi li scegli tu.</p>'}
    <div class="actions"><button class="btn" data-a="cancel">Annulla</button><button class="btn primary" data-a="ok">Salva</button></div>`);
  const rule = dyn ? ruleEditor($('#dyn', m.el), c) : () => ({});
  m.el.addEventListener('click', (e) => safe(async () => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') return m.close();
    if (a === 'ok') {
      await write('updateCrate', { crate_id: c.crate_id, nome: $('#cn', m.el).value, ...rule() }, 'Salvo la crate…');
      m.close();
      toast('Crate aggiornata');
      renderCrate(c.crate_id);
    }
  }));
}

function openNewCrate() {
  let tipo = 'dinamica';
  const m = modal(`
    <h2>Nuova crate</h2>
    <label class="f">Nome</label><input type="text" id="cn" placeholder="es. Sabato Disco Club">
    <label class="f">Tipo</label>
    <div class="seg two" id="ct"><button data-t="dinamica" class="on">Dinamica</button><button data-t="manuale">Manuale</button></div>
    <div id="dyn"></div>
    <p class="hint" id="man" hidden>Dopo averla creata aggiungi un disco o scegli i pezzi da All Tunes.</p>
    <div class="actions"><button class="btn" data-a="cancel">Annulla</button><button class="btn primary" data-a="ok">Crea</button></div>`);
  const rule = ruleEditor($('#dyn', m.el));
  $('#ct', m.el).addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    tipo = b.dataset.t;
    $$('#ct button', m.el).forEach((x) => x.classList.toggle('on', x === b));
    $('#dyn', m.el).hidden = tipo !== 'dinamica';
    $('#man', m.el).hidden = tipo === 'dinamica';
  });
  m.el.addEventListener('click', (e) => safe(async () => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'cancel') return m.close();
    if (a === 'ok') {
      const d = await write('createCrate', { nome: $('#cn', m.el).value, tipo, ...rule() }, 'Creo la crate…');
      m.close();
      location.hash = '#crate/' + d.created;
    }
  }));
  setTimeout(() => $('#cn', m.el).focus(), 50);
}

const YT_LOGO = `<svg class="yt-logo" viewBox="0 0 28 20" role="img" aria-label="YouTube">
  <rect width="28" height="20" rx="5" fill="#f00"/><path d="M11 5.8v8.4l7.4-4.2z" fill="#fff"/></svg>`;

function renderCrate(id) {
  const c = state.data.crates.find((x) => x.crate_id === id);
  if (!c) { location.hash = '#crates'; return; }
  const manual = c.tipo === 'manuale';
  const kind = manual ? 'Manuale' : 'Dinamica: ' + ruleText(c);
  const all = crateTunes(c);
  const total = all.length;
  const subOf = (n, list) => [n === total ? total : `${n} di ${total}`, totDur(list), kind].filter(Boolean).join(' · ');
  setTitle(c.nome, {
    sub: subOf(total, all), back: '#crates',
    acts: `<button class="hbtn box" id="edit" aria-label="Modifica crate" title="Modifica crate">${ic('edit')}</button>
      <button class="hbtn box danger" id="del" aria-label="Elimina crate" title="Elimina crate">${ic('trash')}</button>`,
  });
  const v = $('#view');
  v.innerHTML = `
    <div class="yt-row">
      ${YT_LOGO}
      <div class="yt-t"><b>Playlist</b><span id="pl-st" class="pl-st" hidden></span></div>
      <button class="btn small pl-btn" id="pl"></button>
      <a class="btn small" id="pl-yt" target="_blank" rel="noopener" title="Apri la playlist su YouTube" hidden>Apri</a>
    </div>
    <div class="g-filter" id="gf"></div>
    <div id="list"></div>`;
  $('#edit').addEventListener('click', () => openEditCrate(c));
  $('#del').addEventListener('click', () => safe(async () => {
    if (!confirm(`Eliminare la crate “${c.nome}”? I pezzi restano in All Tunes.`)) return;
    await write('deleteCrate', { crate_id: id }, 'Elimino…');
    toast('Crate eliminata');
    location.hash = '#crates';
  }));
  const plList = () => crateOrdered(c); // la playlist segue l'ordine della crate (BPM crescente o a mano)
  const st = plStatus(c, plList());
  // tutto su una riga: logo, stato della playlist e, se è collegata, due bottoni uguali (Aggiorna e Apri)
  $('#pl').textContent = st ? 'Aggiorna' : 'Crea';
  $('#pl').title = st ? 'Aggiorna la playlist su YouTube' : 'Crea una playlist su YouTube';
  if (st) {
    $('#pl-yt').href = st.url;
    $('#pl-yt').hidden = false;
    const el = $('#pl-st');
    const parts = (f) => [st.added && f[0], st.removed && f[1], st.order && 'ordine cambiato', st.noVideo && `${st.noVideo} senza video`].filter(Boolean).join(' · ');
    const full = parts([`${st.added} da aggiungere`, `${st.removed} da togliere`]);
    // una cosa sola: per esteso; di più: +2 · −1, per stare nella riga
    const why = full.includes(' · ') ? parts([`+${st.added}`, `−${st.removed}`]) : full;
    el.innerHTML = (st.ok ? ic('check') : '') + esc([st.ok ? 'sincronizzata' : '', why].filter(Boolean).join(' · '));
    el.title = full;
    el.classList.toggle('ok', st.ok);
    el.hidden = false;
  }
  $('#pl').classList.toggle('stale', !!st && !st.ok);
  $('#pl').addEventListener('click', () => openPlaylist(c, plList(), () => renderCrate(id)));
  const again = () => renderCrate(id);
  const shown = genreFilter($('#gf'), 'crate:' + id, () => crateOrdered(c), again);
  pieceList($('#list'), 'crate:' + id, shown, {
    onRow: openTuneEditor,
    // in una crate manuale lo swipe toglie il pezzo dalla crate; in una dinamica (per genere) lo elimina da All Tunes
    swipe: { run: (tid) => (manual ? removeFromCrate(c, [tid], again) : deleteTunes([tid], again)) },
    actions: [
      { id: 'add', label: 'Aggiungi a crate', cls: 'primary', run: (ids) => openAddToCrate(ids, () => { endSel(); again(); }) },
      { id: 'lyr', icon: 'warn', label: 'Testi', run: (ids) => safe(() => checkLyrics(ids, () => { endSel(); again(); })) },
      manual
        ? { id: 'del', label: 'Togli dalla crate', cls: 'danger', run: (ids) => removeFromCrate(c, ids, again) }
        : { id: 'del', label: 'Elimina', cls: 'danger', run: (ids) => deleteTunes(ids, again) },
    ],
    emptyMsg: manual ? 'Crate vuota: aggiungi un disco o scegli i pezzi da All Tunes' : 'Nessun pezzo con questi generi',
    rerender: again,
    hand: handOrder(c, again),
    onCount: (n, list) => setSub(subOf(n, list)),
  });
}

/** Salvataggi dell'ordine a mano, uno dopo l'altro (si può trascinare di nuovo prima che il server risponda). */
let orderSaving = Promise.resolve();
let orderRev = 0; // cresce a ogni modifica dell'ordine

/** Applica subito l'ordinamento alla copia locale e lo salva in coda, senza bloccare lo schermo. */
function saveOrder(crateId, change) {
  const cur = state.data.crates.find((x) => x.crate_id === crateId);
  if (!cur) return;
  cur.ordinamento = change.ordinamento;
  if (change.ordine) cur.ordine = change.ordine.join(',');
  if (change.ordine_salvato) cur.ordine_salvato = change.ordine_salvato.join(',');
  setData(state.data);
  orderRev++;
  orderSaving = orderSaving
    .then(() => api('setCrateOrder', { crate_id: crateId, ...change }))
    .catch((e) => toast('Ordine non salvato: ' + e.message, true));
}

/**
 * Ordinamento di una crate: BPM crescente o manuale. Le maniglie ci sono sempre: spostando un pezzo
 * (anche in BPM) la crate passa a Manuale e l'ordine corrente si salva subito.
 * A parte c'è l'ordine salvato (Salva quest'ordine): scegliendo Manuale dai BPM torna quello;
 * se non c'è, torna l'ultimo ordine a mano.
 */
function handOrder(c, again) {
  const gsel = (state.genreSel || {})['crate:' + c.crate_id];
  const ids = (seq) => crateOrdered({ ...c, ordinamento: 'mano' }, seq).map((t) => t.track_id);
  const kept = c.ordine_salvato ? ids(c.ordine_salvato).join() : '';
  return {
    on: byHand(c),
    kept: !!kept,
    same: () => !!kept && byHand(c) && ids().join() === kept,
    filtered: () => !!(gsel && gsel.size),
    set: (manual) => {
      if (manual === byHand(c)) return;
      if (!manual) saveOrder(c.crate_id, { ordinamento: '' });
      // l'ordine salvato, altrimenti l'ultimo a mano, oppure la prima volta quello per BPM
      else saveOrder(c.crate_id, { ordinamento: 'mano', ordine: ids(c.ordine_salvato || undefined) });
      again();
    },
    keep: () => { saveOrder(c.crate_id, { ordinamento: 'mano', ordine: ids(), ordine_salvato: ids() }); again(); toast('Ordine salvato'); },
    restore: () => { saveOrder(c.crate_id, { ordinamento: 'mano', ordine: ids(c.ordine_salvato) }); again(); },
    move: (ids) => { saveOrder(c.crate_id, { ordinamento: 'mano', ordine: ids }); again(); },
  };
}

/** Menu del bottone di ordinamento di una crate. */
function sortMenu(hand) {
  const opt = (id, icon, label, on, sub) => `<button class="menu-b" data-m="${id}" aria-current="${on}">${ic(icon)}<span class="grow">${label}${sub ? `<br><span class="hint">${sub}</span>` : ''}</span>${on ? ic('check') : ''}</button>`;
  const same = hand.same();
  const m = modal(`
    <div class="menu-h"><b>Ordina la crate</b></div>
    ${opt('bpm', 'up', 'BPM crescente', !hand.on)}
    ${opt('mano', 'grip', 'Manuale', hand.on, !hand.on && hand.kept ? 'torna l\'ordine salvato' : '')}
    ${hand.on ? opt('keep', 'save', same ? 'Ordine salvato' : 'Salva quest\'ordine', false, same ? 'è quello che vedi' : hand.kept ? 'sostituisce quello salvato' : 'lo ritrovi tornando a Manuale') : ''}
    ${hand.on && hand.kept && !same ? opt('restore', 'undo', 'Torna all\'ordine salvato') : ''}
    <button class="menu-b cancel" data-m="cancel">Annulla</button>`, 'menu');
  if (same) $('[data-m=keep]', m.el).disabled = true;
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    m.close();
    const k = b.dataset.m;
    if (k === 'keep') hand.keep();
    else if (k === 'restore') hand.restore();
    else if (k !== 'cancel') hand.set(k === 'mano');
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
      <button class="btn primary big" id="save">Salva e collega</button>
      <button class="btn" id="reload" style="width:100%">Ricarica i dati dal foglio</button>
      <button class="btn" id="words" style="width:100%">${ic('warn')}Parole da segnalare nei testi (${(d.words || []).length})</button>
      <p class="hint">In archivio: ${d.discs.length} dischi, ${d.tunes.length} pezzi, ${d.crates.length} crate.
        I dati restano anche sul telefono, così le crate si consultano senza rete.</p>
    </div>`;
  $('#save').addEventListener('click', () => safe(async () => {
    state.cfg = { url: $('#u').value.trim(), key: $('#k').value.trim() };
    localStorage.setItem(LS_CFG, JSON.stringify(state.cfg));
    busy('Collego…');
    setData(await api('all'));
    busy(false);
    toast('Collegato al foglio');
    renderSettings();
  }));
  $('#words').addEventListener('click', () => { location.hash = '#words'; });
  $('#reload').addEventListener('click', () => safe(async () => {
    busy('Carico…');
    setData(await api('all'));
    busy(false);
    toast('Dati aggiornati');
    renderSettings();
  }));
}

// ------------------------------------------------------------ parole da segnalare

/** Pagina dell'elenco di parole: aggiungi e togli, prova subito su un testo, poi salva nel foglio. */
function renderWords() {
  setTitle('Parole da segnalare');
  const saved = (state.data.words || []).map((w) => ({ categoria: w.categoria, parola: w.parola }));
  const draft = state.wordsDraft || saved;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const v = $('#view');
  v.innerHTML = `
    <div class="row" style="margin-bottom:12px">
      <button class="btn small" id="back">${ic('left')}Impostazioni</button>
      ${dirty ? '<span class="hint grow" style="color:var(--accent)">Modifiche non salvate</span>' : ''}
    </div>
    <p class="hint">Quando aggiungi un disco l'app cerca queste parole nel testo di ogni pezzo e mette un ${ic('warn')}:
      è solo un suggerimento, dal ${ic('warn')} apri il testo completo e decidi tu.
      <b>*</b> vuol dire qualsiasi finale (<i>kill*</i> trova kill, killer, killing); spazi e trattini sono uguali.</p>
    ${WORD_CATS.map((c) => `<section class="wcat" data-c="${c.k}">
      <h3><span class="dot m-${c.k}"></span>${c.label} <span class="rule">· ${c.rule}</span></h3>
      <div class="chips">${draft.filter((w) => w.categoria === c.k).map((w) =>
        `<span class="chip w m-${c.k}">${esc(w.parola)}<button data-del="${esc(w.parola)}" aria-label="Togli ${esc(w.parola)}">${ic('x')}</button></span>`).join('') || '<span class="hint">nessuna parola</span>'}</div>
      <form class="row add"><input class="grow" type="text" autocapitalize="none" autocomplete="off" placeholder="Aggiungi a ${c.label.toLowerCase()}…">
        <button class="btn">Aggiungi</button></form>
    </section>`).join('')}
    <h3>Prova su un testo</h3>
    <textarea id="sample" rows="6" placeholder="Incolla qui un testo: vedi subito cosa viene segnalato con l'elenco qui sopra">${esc(state.lyricSample || '')}</textarea>
    <div id="preview"></div>
    <div class="actions">
      <button class="btn" id="reset">Ripristina quelle di base</button>
      <button class="btn primary" id="wsave" ${dirty ? '' : 'disabled'}>Salva elenco</button>
    </div>`;
  const preview = () => {
    const txt = $('#sample').value;
    state.lyricSample = txt;
    if (!txt.trim()) { $('#preview').innerHTML = ''; return; }
    const j = judgeLyrics(txt, draft);
    const res = [
      ...j.avvisi.map((k) => `<span class="chip m-${k}">${ic('warn')}${k}</span>`),
      ...(j.conscious ? ['<span class="chip m-conscious">conscious</span>'] : []),
    ].join('') || '<span class="hint">nessun avviso</span>';
    const counts = WORD_CATS.map((c) => `${c.label} ${j.by[c.k].n}`).join(' · ');
    $('#preview').innerHTML = `<div class="lyr-sum"><div class="chips" style="margin:0">${res}</div>
      <div class="hint" style="margin-top:6px">Parole trovate: ${counts}</div></div>
      <div class="lyrics">${highlightLyrics(txt, j.matches)}</div>`;
  };
  const change = (next, focusCat) => {
    state.wordsDraft = next;
    renderWords();
    if (focusCat) $(`.wcat[data-c="${focusCat}"] input`).focus();
  };
  $('#back').addEventListener('click', () => { location.hash = '#settings'; });
  $('#sample').addEventListener('input', preview);
  $$('.wcat').forEach((sec) => {
    const cat = sec.dataset.c;
    $('form', sec).addEventListener('submit', (e) => {
      e.preventDefault();
      const words = $('input', sec).value.split(',').map((w) => w.toLowerCase().replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (!words.length) return;
      const bad = words.find((w) => { try { wordRe(w); return false; } catch (err) { return true; } });
      if (bad) return toast(`“${bad}” non è valida`, true);
      const have = new Set(draft.filter((w) => w.categoria === cat).map((w) => w.parola));
      change([...draft, ...words.filter((w) => !have.has(w)).map((parola) => ({ categoria: cat, parola }))], cat);
    });
    sec.addEventListener('click', (e) => {
      const b = e.target.closest('[data-del]');
      if (b) change(draft.filter((w) => !(w.categoria === cat && w.parola === b.dataset.del)));
    });
  });
  $('#wsave').addEventListener('click', () => safe(async () => {
    await write('saveWords', { words: draft }, 'Salvo l\'elenco…');
    state.wordsDraft = null;
    toast('Elenco salvato');
    renderWords();
  }));
  $('#reset').addEventListener('click', () => safe(async () => {
    if (!confirm('Rimettere l\'elenco di parole di base? Le parole che hai aggiunto o tolto andranno perse.')) return;
    await write('saveWords', { reset: true }, 'Ripristino…');
    state.wordsDraft = null;
    toast('Elenco di base ripristinato');
    renderWords();
  }));
  preview();
}

// ------------------------------------------------------------ router

function route() {
  const [view, arg] = (location.hash.slice(1) || (state.cfg.url ? 'scan' : 'settings')).split('/');
  const tab = view === 'crate' ? 'crates' : view === 'words' ? 'settings' : view;
  const fab = ['tunes', 'crates', 'crate'].includes(view);
  $('#fab').hidden = !fab;
  document.body.classList.toggle('has-fab', fab);
  $$('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  window.scrollTo(0, 0);
  endSel(); // cambiando vista la selezione multipla si spegne
  if (view === 'tunes') renderTunes();
  else if (view === 'crates') renderCrates();
  else if (view === 'crate') renderCrate(decodeURIComponent(arg || ''));
  else if (view === 'settings') renderSettings();
  else if (view === 'words') renderWords();
  else renderScan();
}

function updateNet() { $('#net').hidden = navigator.onLine; }

// icone fisse della pagina (indietro, +, schede in basso)
$$('i[data-ic]').forEach((el) => { el.outerHTML = ic(el.dataset.ic); });
window.addEventListener('hashchange', route);
$('#fab').addEventListener('click', openAddFromHere);
// i campi dei generi passano in minuscolo appena lasci il campo
document.addEventListener('change', (e) => {
  if (e.target.classList && e.target.classList.contains('g-in')) e.target.value = cleanG(e.target.value);
});

// ------------------------------------------------------------ suggerimenti dei generi

/** Generi già usati (pezzi e regole delle crate), dal più usato al meno usato. */
function genreCounts() {
  const n = new Map();
  const add = (g) => n.set(g, (n.get(g) || 0) + 1);
  (state.data?.tunes || []).forEach((t) => splitG(t.generi).forEach(add));
  (state.data?.crates || []).forEach((c) => parseRule(c.regola).forEach((x) => add(x.g)));
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((x) => x[0]);
}

/** Suggerimenti per l'ultimo genere che stai scrivendo: prima chi inizia così, poi chi lo contiene. */
function genreSuggestions(value, max = 8) {
  const parts = String(value || '').split(',');
  const cur = parts.pop().trim().toLowerCase().replace(/\s+/g, ' ');
  const have = new Set(normG(parts.join(',')));
  const all = genreCounts().filter((g) => !have.has(g.replace(/\s+/g, '')));
  if (!cur) return all.slice(0, max);
  const k = cur.replace(/\s+/g, '');
  const nk = (g) => g.replace(/\s+/g, '');
  const starts = all.filter((g) => nk(g).startsWith(k) && g !== cur);
  const words = all.filter((g) => !starts.includes(g) && g !== cur && g.split(/[\s-]+/).some((w) => w.startsWith(cur)));
  const inside = all.filter((g) => !starts.includes(g) && !words.includes(g) && g !== cur && nk(g).includes(k));
  return [...starts, ...words, ...inside].slice(0, max);
}

function showGenreSug(inp) {
  let box = inp.nextElementSibling;
  if (!box || !box.classList.contains('g-sug')) {
    box = document.createElement('div');
    box.className = 'g-sug';
    inp.after(box);
  }
  const list = genreSuggestions(inp.value);
  box.hidden = !list.length;
  box.innerHTML = list.map((g) => `<button type="button" class="chip" data-sug="${esc(g)}">${esc(g)}</button>`).join('');
}

function hideGenreSug(inp) {
  const box = inp.nextElementSibling;
  if (box && box.classList.contains('g-sug')) box.hidden = true;
}

document.addEventListener('focusin', (e) => { if (e.target.classList?.contains('g-in')) showGenreSug(e.target); });
document.addEventListener('input', (e) => { if (e.target.classList?.contains('g-in')) showGenreSug(e.target); });
document.addEventListener('focusout', (e) => { if (e.target.classList?.contains('g-in')) hideGenreSug(e.target); });
// tenere il dito su un suggerimento non deve chiudere la tastiera
document.addEventListener('pointerdown', (e) => { if (e.target.closest('.g-sug')) e.preventDefault(); });
document.addEventListener('mousedown', (e) => { if (e.target.closest('.g-sug')) e.preventDefault(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('.g-sug [data-sug]');
  if (!b) return;
  e.stopPropagation();
  const inp = b.parentElement.previousElementSibling;
  const parts = inp.value.split(',');
  parts.pop();
  inp.value = [...splitG(parts.join(',')), b.dataset.sug].join(', ') + ', ';
  inp.focus();
  inp.setSelectionRange(inp.value.length, inp.value.length);
  showGenreSug(inp);
}, true);

window.addEventListener('online', updateNet);
window.addEventListener('offline', updateNet);

updateNet();
route();

// aggiorna i dati in background all'avvio (le viste mostrano subito la copia locale)
if (state.cfg.url && navigator.onLine) {
  const rev = orderRev;
  api('all').then(async (d) => {
    // ordine cambiato mentre arrivavano i dati: si rileggono dopo averlo salvato, vince l'ultimo
    for (let r = rev; r !== orderRev;) { r = orderRev; await orderSaving; d = await api('all'); }
    setData(d);
    const v = location.hash.slice(1).split('/')[0];
    if (['tunes', 'crates', 'crate'].includes(v) && !document.querySelector('.modal')) route();
  }).catch(() => {});
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
