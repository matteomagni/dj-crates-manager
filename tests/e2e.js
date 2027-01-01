// Test end-to-end: Code.gs reale con servizi Google, Discogs, Deezer e YouTube simulati + web app in Chromium (Pixel 7).
// Uso: npm install playwright && npx playwright install chromium && node tests/e2e.js
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'docs');
const OUT = path.join(require('os').tmpdir(), 'dj-crates-screens');
fs.mkdirSync(OUT, { recursive: true });

// ---------- servizi Google simulati
class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  setValues(v) { v.forEach((row, i) => row.forEach((x, j) => this.sh.set(this.r + i, this.c + j, x))); return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.set(this.r + i, this.c + j, ''); return this; }
  setFormula(f) { this.sh.formulas.push(f); this.sh.set(this.r, this.c, f); return this; }
  setNumberFormat() { return this; } setFontWeight() { return this; }
  getValues() {
    const all = this.sh.data.map((r) => this.sh.pad(r));
    if (this.nr == null) return all; // getDataRange
    return Array.from({ length: this.nr }, (_, i) =>
      Array.from({ length: this.nc }, (_, j) => ((all[this.r - 1 + i] || [])[this.c - 1 + j] ?? '')));
  }
}
class Sheet {
  constructor(name) { this.name = name; this.data = []; this.formulas = []; }
  pad(r) { const w = Math.max(...this.data.map((x) => x.length), 0); return [...r, ...Array(w - r.length).fill('')]; }
  set(r, c, v) { while (this.data.length < r) this.data.push([]); const row = this.data[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  getMaxRows() { return 1000; }
  getRange(a, b, c, d) { return typeof a === 'string' ? (a === 'A2' ? new Range(this, 2, 1, 1, 1) : new Range(this, 1, 1, 1, 1)) : new Range(this, a, b, c || 1, d || 1); }
  getDataRange() { return new Range(this, 1, 1); }
  appendRow(r) { this.data.push(r.map((x) => x)); }
  deleteRow(n) { this.data.splice(n - 1, 1); }
  clear() { this.data = []; }
  setFrozenRows() {}
  setName(n) { this.name = n; return this; }
  getLastRow() { return this.data.length; }
  getLastColumn() { return Math.max(...this.data.map((x) => x.length), 0); }
}
const makeSS = (book) => ({
  getId: () => 'sheet123',
  getSheetByName: (n) => book.sheets.find((s) => s.name === n) || null,
  insertSheet: (n) => { const s = new Sheet(n); book.sheets.push(s); return s; },
  getSheets: () => book.sheets,
  deleteSheet: (s) => { book.sheets = book.sheets.filter((x) => x !== s); },
});
const fetchLog = [];
const discogsRelease = {
  id: 4242, title: 'Love Train (Remixes)', year: 1979,
  artists: [{ name: 'Sunshine Band (2)', join: '&' }, { name: 'The Groove' }],
  labels: [{ name: 'Disco Records (3)', catno: 'DR 001' }],
  styles: ['Disco', 'Funk'], genres: ['Electronic'],
  images: [{ uri: '' }],
  formats: [{ name: 'Vinyl', descriptions: ['12"', '33 ⅓ RPM'] }],
  identifiers: [{ type: 'Barcode', value: '5 099749 442726' }],
  tracklist: [
    { type_: 'heading', title: 'Side A' },
    { type_: 'track', position: 'A1', title: 'Love Train (Extended Mix)', duration: '7:12' },
    { type_: 'track', position: 'A2', title: 'Night Fever Dub', duration: '6:01', artists: [{ name: 'DJ Ospite' }] },
    { type_: 'index', title: 'Medley', sub_tracks: [{ type_: 'track', position: 'B1a', title: 'Funky Part', duration: '3:00' }] },
    { type_: 'track', position: 'B2', title: 'Slow Jam', duration: '5:00' },
  ],
};
const LYRICS = {
  conscious: "Get up, stand up, stand up for your rights\nWe want justice, we want freedom\nNo more war in Babylon, only peace and unity",
  hate: "Boom bye bye inna batty bwoy head\nShoot dem, gun dem, kill dem, murder dem\nfuck dem, shit",
};
const reply = (o, code = 200) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(o) });
const UrlFetchApp = {
  fetch(url, opt) {
    fetchLog.push(url);
    if (url.startsWith('https://api.discogs.com')) {
      if (opt.headers.Authorization !== 'Discogs token=tok') return reply({}, 401);
      if (url.includes('/database/search')) {
        if (url.includes('barcode=5099749442726')) return reply({ results: [{ id: 4242, title: 'Sunshine Band - Love Train', year: '1979', country: 'Italy', format: ['Vinyl', '12"'], label: ['Disco Records'], catno: 'DR 001', thumb: '' }] });
        if (url.includes('catno=')) return reply({ results: [
          { id: 4242, title: 'Sunshine Band - Love Train', year: '1979', country: 'Italy', format: ['Vinyl'], label: ['Disco Records'], catno: 'DR 001' },
          { id: 4243, title: 'Sunshine Band - Love Train', year: '1980', country: 'UK', format: ['Vinyl'], label: ['Disco UK'], catno: 'DR 001' }] });
        return reply({ results: [] });
      }
      if (url.endsWith('/releases/4242') || url.endsWith('/releases/4243')) return reply(discogsRelease);
      return reply({}, 404);
    }
    if (url.startsWith('https://api.deezer.com')) {
      if (url.includes('/album/upc:5099749442726')) return reply({ id: 9, tracks: { data: [{ id: 101, title: 'Love Train' }, { id: 102, title: 'Night Fever Dub' }] } });
      if (url.includes('/track/101')) return reply({ id: 101, bpm: 121.96 });
      if (url.includes('/track/102')) return reply({ id: 102, bpm: 0 });
      if (url.includes('/search')) return reply({ data: [{ id: 999, title: 'Totally Different Song' }] });
      return reply({ error: { code: 800 } });
    }
    if (url.startsWith('https://lrclib.net/api/search')) {
      const q = new URL(url).searchParams;
      if (opt.headers['User-Agent'] !== 'DJCratesManager/0.1') return reply({}, 400);
      const tn = q.get('track_name'), an = q.get('artist_name');
      // il titolo arriva senza "(Extended Mix)"; l'artista completo non c'è, il primo sì
      if (tn === 'Love Train' && an === 'Sunshine Band') return reply([{ trackName: 'Love Train', instrumental: false, plainLyrics: LYRICS.conscious }]);
      if (tn === 'Night Fever Dub') return reply([{ trackName: 'Night Fever Dub', instrumental: true, plainLyrics: null }]);
      if (tn === 'Slow Jam') return reply([{ trackName: 'Another Song', plainLyrics: 'boom bye bye' }]); // titolo diverso: scartato
      return reply([]);
    }
    if (url.startsWith('https://api.lyrics.ovh/v1/')) {
      if (url.endsWith('/Slow%20Jam')) return reply({ lyrics: LYRICS.hate });
      return reply({ error: 'No lyrics found' }, 404);
    }
    throw new Error('host non previsto ' + url);
  },
  fetchAll(reqs) {
    return reqs.map((r) => {
      fetchLog.push(r.url);
      if (r.url !== 'https://api.anthropic.com/v1/messages') throw new Error('host non previsto ' + r.url);
      const body = JSON.parse(r.payload);
      claudeLog.push({ headers: r.headers, body });
      const user = body.messages[0].content;
      if (user.includes('Title: Rotto')) return reply({ type: 'error' }, 529);
      const v = user.includes('justice')
        ? { violenza: false, omofobia: false, volgare: false, conscious: true, motivo: 'Parla di giustizia e pace.' }
        : { violenza: true, omofobia: true, volgare: false, conscious: true, motivo: 'Insulti contro i gay.' };
      return reply({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(v) }] });
    });
  },
};
const claudeLog = [];
// YouTube Data API (servizio avanzato di Apps Script) simulata
const ytLog = [];
const ytVideos = {
  v1lovetrain: { t: 'Sunshine Band - Love Train (Official Video)', ch: 'SunshineBandVEVO', d: 'PT3M45S' },
  v2lovetrain: { t: 'Love Train (Extended Mix)', ch: 'Sunshine Band - Topic', d: 'PT7M11S' },
  v3lovetrain: { t: 'Love Train - Sunshine Band | Karaoke Version', ch: 'KaraokeWorld', d: 'PT3M40S' },
  v4nightfeve: { t: 'Night Fever (Dub)', ch: 'DJ Ospite - Topic', d: 'PT6M02S', hd: true, desc: 'Provided to YouTube by Disco Records\n\nNight Fever (Dub)' },
  v9nightfeve: { t: 'DJ Ospite - Night Fever (Dub) [vinyl rip]', ch: 'DiscoCollector', d: 'PT6M01S', hd: false },
  v5nightfeve: { t: 'DJ Ospite - Night Fever (Radio Edit)', ch: 'DJ Ospite', d: 'PT3M20S' },
  v6slowjamxx: { t: 'Disco Classics 1979 Full Album Mix', ch: 'Mixes', d: 'PT58M00S' },
  v7slowjamxx: { t: 'Slow Jam (7" Version)', ch: 'Sunshine Band - Topic', d: 'PT3M10S' },
  v8slowjamxx: { t: 'Sunshine Band - Slow Jam (Live At Wembley)', ch: 'LiveArchive', d: 'PT5M00S' },
};
const ytPL = []; // la playlist "su YouTube"
ytPL.n = 0;
ytPL.slow = 10; // la prima playlist ci mette molto a diventare "visibile" su YouTube
const ytNow = () => ytPL.map((x) => x.videoId).join(',');
const YouTube = {
  Search: { list(part, o) {
    ytLog.push('search:' + o.q);
    const q = o.q.toLowerCase();
    const ids = q.includes('love train') ? ['v1lovetrain', 'v2lovetrain', 'v3lovetrain'] : q.includes('night fever') ? ['v5nightfeve', 'v9nightfeve', 'v4nightfeve'] : q.includes('(') ? ['v6slowjamxx'] : ['v6slowjamxx', 'v8slowjamxx', 'v7slowjamxx'];
    return { items: ids.map((id) => ({ id: { videoId: id } })) };
  } },
  Videos: { list(part, o) {
    ytLog.push('videos:' + o.id);
    return { items: o.id.split(',').filter((id) => ytVideos[id]).map((id) => ({ id, snippet: { title: ytVideos[id].t, channelTitle: ytVideos[id].ch, publishedAt: '2015-01-01T00:00:00Z', description: ytVideos[id].desc || '' }, contentDetails: { duration: ytVideos[id].d, definition: ytVideos[id].hd ? 'hd' : 'sd', licensedContent: !!ytVideos[id].desc } })) };
  } },
  Playlists: { insert(r) { ytLog.push('playlist:' + r.snippet.title + ':' + r.status.privacyStatus); ytPL.length = 0; ytPL.gone = false; ytPL.fresh = true; ytPL.notYet = ytPL.slow || 1; return { id: 'PLtest' + (++ytPL.n) }; } },
  PlaylistItems: {
    insert(r) {
      // come YouTube vero: subito dopo la creazione la playlist risulta "non trovata" una volta,
      // e una playlist nuova rifiuta la posizione esplicita
      if (ytPL.notYet > 0) { ytPL.notYet--; throw new Error('API call to youtube.playlistItems.insert failed with error: The playlist identified with the request\'s playlistId parameter cannot be found.'); }
      if (ytPL.fresh && r.snippet.position != null) throw new Error('GoogleJsonResponseException: manualSortRequired');
      ytLog.push('item:' + r.snippet.resourceId.videoId);
      const it = { id: 'it' + (++ytPL.n), videoId: r.snippet.resourceId.videoId };
      ytPL.splice(r.snippet.position == null ? ytPL.length : r.snippet.position, 0, it);
      return { id: it.id };
    },
    list(part, o) {
      if (ytPL.notYet > 0) { ytPL.notYet--; throw new Error('API call to youtube.playlistItems.list failed with error: Playlist not found'); }
      ytPL.fresh = false;
      if (ytPL.gone) throw new Error('GoogleJsonResponseException: playlistNotFound (404)');
      return { items: ytPL.map((x) => ({ id: x.id, snippet: { resourceId: { videoId: x.videoId } } })) };
    },
    remove(id) { ytLog.push('remove:' + ytPL.find((x) => x.id === id).videoId); ytPL.splice(ytPL.findIndex((x) => x.id === id), 1); },
    update(r) {
      ytLog.push('move:' + r.snippet.resourceId.videoId + '@' + r.snippet.position);
      const it = ytPL.splice(ytPL.findIndex((x) => x.id === r.id), 1)[0];
      ytPL.splice(r.snippet.position, 0, it);
      return {};
    },
  },
  Channels: { list() { return { items: [{ id: 'me' }] }; } },
};
/** Carica il vero Code.gs sopra un foglio simulato. */
function makeBackend(book, props, withYouTube = true) {
  const SS = makeSS(book);
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => SS, openById: () => SS },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: { getUuid: () => require('crypto').randomUUID(), sleep() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    Logger: { log: (m) => console.log('  [gs]', m) },
    UrlFetchApp,
    ...(withYouTube ? { YouTube } : {}),
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8'), ctx);
  return { ctx, SS };
}
const call = (ctx, key, action, payload = {}) =>
  JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ key, action, ...payload }) } }).text);

const fails = [];
const check = (c, msg) => { console.log((c ? '  ✓ ' : '  ✗ ') + msg); if (!c) fails.push(msg); };

// ---------- aggiornamento di un foglio creato con la versione precedente (senza IN/OUT)
console.log('Foglio di una versione precedente');
{
  const OLD = ['track_id', 'disc_id', 'posizione', 'titolo', 'artista', 'generi', 'bpm', 'disco', 'aggiunto'];
  const mk = (name, rows) => { const s = new Sheet(name); s.data = rows.map((r) => [...r]); return s; };
  const oldBook = { sheets: [
    mk('Dischi', [['disc_id', 'discogs_id', 'barcode', 'artista', 'titolo', 'etichetta', 'catno', 'anno', 'copertina', 'stili', 'tracklist_json', 'aggiunto']]),
    mk('All Tunes', [OLD, ['t1', 'dg1', 'A1', 'Vecchio pezzo', 'Artista', 'Disco', 120, 'X – Y', '2026-12-01'],
      ['t2', 'dg1', 'A2', 'Pezzo conscious', 'Artista', 'Roots, Conscious', 80, 'X – Y', '2026-12-01']]),
    mk('Crates', [['crate_id', 'nome', 'tipo', 'regola', 'tab'], ['c1', 'Old', 'dinamica', 'Disco', 'Crate · Old']]),
    mk('Crate manuali', [['crate_id', 'track_id']]),
    mk('Crate · Old', [OLD, ["=IFERROR(SORT(FILTER('All Tunes'!A2:I,TRUE),7,TRUE),\"Nessun pezzo\")"]]),
  ] };
  const { ctx: c2, SS: ss2 } = makeBackend(oldBook, { SHEET_ID: 'x', APP_KEY: 'k' });
  const r = call(c2, 'k', 'all');
  const tun = ss2.getSheetByName('All Tunes').data;
  check(r.ok && JSON.stringify(tun[0].slice(9)) === '["in","out","youtube","avvisi","testo","tags"]', 'colonne IN, OUT, youtube, avvisi, testo, tags aggiunte in fondo ad All Tunes');
  check(tun[2][5] === 'roots' && tun[2][14] === 'conscious' && tun[1][14] === '', '"conscious" già tra i generi spostato nei tag');
  check(tun[1][3] === 'Vecchio pezzo' && tun[1][6] === 120, 'i pezzi esistenti restano intatti');
  check(tun[1][5] === 'disco' && ss2.getSheetByName('Crates').data[1][3] === 'disco', 'generi esistenti convertiti in minuscolo (pezzi e regole delle crate)');
  const f = ss2.getSheetByName('Crate · Old').formulas.slice(-1)[0] || '';
  check(f.includes("'All Tunes'!A2:O") && f.includes("'All Tunes'!O2:O") && ss2.getSheetByName('Crate · Old').data[0].length === 15, 'formule dei tab crate aggiornate alle nuove colonne');
  const u = call(c2, 'k', 'updateTune', { tune: { track_id: 't1', titolo: 'Vecchio pezzo', artista: 'Artista', generi: 'Disco', bpm: '120', in: 'cassa sola', out: 'loop' } });
  check(u.ok && tun[1][9] === 'cassa sola' && tun[1][10] === 'loop', 'IN/OUT salvati anche su un foglio aggiornato');
}

const book = { sheets: [new Sheet('Foglio1')] };
const props = { DISCOGS_TOKEN: 'tok' };
const { ctx, SS } = makeBackend(book, props);
ctx.setup();
const KEY = props.APP_KEY;

// ---------- server statico per la web app
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(WEB, p);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8765);

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let dismissNext = false; // per provare "Annulla" nelle conferme
  const lastDialogs = [];
  page.on('dialog', (d) => { lastDialogs.push(d.message()); if (dismissNext) { dismissNext = false; d.dismiss(); } else d.accept(); });
  await page.route('https://script.google.com/**', (route) => {
    const out = ctx.doPost({ postData: { contents: route.request().postData() } });
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: out.text });
  });
  const shot = async (n) => {
    await page.evaluate(() => { const t = document.querySelector('#toast'); if (t) t.hidden = true; });
    await page.screenshot({ path: `${OUT}/${n}.png` });
  };
  const view = () => page.locator('#view');

  await page.goto('http://localhost:8765/');
  console.log('Impostazioni');
  check(await page.locator('#title').textContent() === 'Impostazioni', 'senza configurazione apre le Impostazioni');
  await page.fill('#k', 'sbagliata');
  await page.fill('#u', 'https://script.google.com/macros/s/X/exec');
  await page.click('#save');
  await page.waitForSelector('.toast.err');
  check((await page.textContent('#toast')).includes('Chiave non valida'), 'chiave sbagliata rifiutata');
  await page.fill('#k', KEY);
  await page.click('#save');
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Collegato'));
  check(true, 'collegamento riuscito');

  console.log('Aggiungi disco per codice a barre');
  await page.click('[data-tab=scan]');
  await page.fill('#sv', '5099749442726');
  await shot('1-cerca');
  await page.click('#sf button');
  await page.waitForSelector('.tracks');
  const rows = await page.locator('.tracks li').count();
  check(rows === 4, `tracklist appiattita (heading saltato, sub-track inclusa): ${rows} pezzi`);
  const head = await page.textContent('.release-head');
  check(head.includes('Sunshine Band & The Groove') && head.includes('Disco Records · DR 001') && !head.includes('(2)'), 'artisti uniti e suffissi "(n)" di Discogs rimossi');
  check((await page.textContent('.tracks')).includes('DJ Ospite'), 'artista per traccia mostrato');
  await page.locator('.tracks li').nth(0).click();
  await page.locator('.tracks li').nth(1).click();
  await shot('2-selezione');
  check((await page.textContent('#next')) === 'Avanti (2)', 'selezione di 2 pezzi');
  await page.click('#next');
  await page.waitForSelector('.review');
  const bpm0 = await page.inputValue('.card[data-i="0"] [data-k=bpm]');
  const bpm1 = await page.inputValue('.card[data-i="1"] [data-k=bpm]');
  check(bpm0 === '122', `BPM da Deezer per A1 (match "Love Train (Extended Mix)" ~ "Love Train"): ${bpm0}`);
  check(bpm1 === '', 'A2: Deezer dà bpm 0 → campo vuoto');
  check(await page.inputValue('.card[data-i="0"] [data-k=generi]') === 'disco, funk', 'generi proposti dagli stili Discogs, in minuscolo');
  check(await page.inputValue('.card[data-i="0"] [data-k=tags]') === 'conscious' && await page.isVisible('.card[data-i="0"] .tp.on[data-tag=conscious]'), 'tag "conscious" acceso dall\'analisi del testo');
  check((await page.$$eval('.card[data-i="1"] .tp', (e) => e.map((x) => x.dataset.tag))).join() === 'conscious,uplifting,ganja tune', 'tag già pronti: conscious, uplifting, ganja tune');
  await page.click('.card[data-i="1"] .tp[data-tag=uplifting]');
  await page.fill('.card[data-i="1"] .tag-new', 'Peak Time');
  await page.press('.card[data-i="1"] .tag-new', 'Enter');
  check(await page.inputValue('.card[data-i="1"] [data-k=tags]') === 'uplifting, peak time', 'si accende un tag toccandolo, e se ne aggiunge uno nuovo');
  await page.locator('.card[data-i="1"] .tag-pick').scrollIntoViewIfNeeded();
  await shot('29-tags');

  await shot('23-conscious');
  check((await page.textContent('.card[data-i="0"] .pos .tag[data-tag=conscious]')) === 'conscious' && await page.locator('.card[data-i="0"] .lyr.warn').count() === 0 && (await page.textContent('.card[data-i="0"] .lyr')).includes('nessun avviso'), 'A1: testo conscious da LRCLIB: etichetta in cima, nessun ⚠');
  check((await page.textContent('.card[data-i="1"] .lyr')).includes('Strumentale'), 'A2: strumentale secondo LRCLIB');
  // tap tempo su A2: 120 BPM = un tocco ogni 500 ms
  await page.click('.card[data-i="1"] [data-tap]');
  for (let i = 0; i < 9; i++) { await page.locator('#tb').dispatchEvent('pointerdown'); if (i < 8) await page.waitForTimeout(500); }
  const tapped = Number(await page.textContent('#tv'));
  check(Math.abs(tapped - 120) < 3, `tap tempo ~120: ${tapped}`);
  await shot('3-tap');
  await page.click('[data-k=use]');
  await page.fill('.card[data-i="1"] [data-k=generi]', 'Disco, Dub');
  await page.fill('.card[data-i="1"] [data-k=titolo]', 'Night Fever (Dub)');
  await page.fill('.card[data-i="0"] [data-k=in]', '16 battute di cassa');
  await page.fill('.card[data-i="0"] [data-k=out]', 'break a 6:30');
  await shot('4-revisione');
  await page.click('#save');
  await page.waitForFunction(() => location.hash === '#tunes');
  await page.waitForSelector('.tune');
  const sheetTunes = SS.getSheetByName('All Tunes').data;
  check(sheetTunes.length === 3, `foglio All Tunes: intestazione + 2 righe (${sheetTunes.length})`);
  check(sheetTunes[2][3] === 'Night Fever (Dub)' && Math.abs(sheetTunes[2][6] - 120) < 3 && typeof sheetTunes[2][6] === 'number', 'titolo modificato e BPM numerico salvati');
  check(SS.getSheetByName('Dischi').data[1][2] === '5099749442726', 'codice a barre salvato come testo');
  check(sheetTunes[1][9] === '16 battute di cassa' && sheetTunes[1][10] === 'break a 6:30' && sheetTunes[2][9] === '', 'IN e OUT salvati nel foglio (colonne J e K)');
  const io = await page.locator('.tune', { hasText: 'Love Train' }).locator('.inout').textContent();
  check(io.includes('IN 16 battute di cassa') && io.includes('OUT break a 6:30'), 'IN/OUT mostrati nella lista');
  check(await page.locator('.tune', { hasText: 'Night Fever' }).locator('.inout').count() === 0, 'nessuna riga IN/OUT se vuoti');

  console.log('Aggiungi da n° di catalogo (due stampe)');
  await page.click('[data-tab=scan]');
  await page.click('[data-m=catno]');
  await page.fill('#sv', 'DR 001');
  await page.click('#sf button');
  await page.waitForSelector('.results li');
  check(await page.locator('.results li').count() === 2, 'più stampe: si sceglie dalla lista');
  await page.locator('.results li').first().click();
  await page.waitForSelector('.tracks');
  check(await page.locator('.tracks li.has').count() === 2, 'pezzi già salvati segnati e non selezionabili');
  await page.locator('.tracks li').nth(2).click();
  await page.locator('.tracks li').nth(3).click();
  await page.click('#next');
  await page.waitForSelector('.review');
  await page.fill('.card[data-i="0"] [data-k=bpm]', '104,5');
  await page.fill('.card[data-i="0"] [data-k=generi]', 'Funk');
  await page.fill('.card[data-i="1"] [data-k=bpm]', '92');
  await page.fill('.card[data-i="1"] [data-k=generi]', 'Soul, Italo Disco');
  check((await page.textContent('.card[data-i="0"] .lyr')).includes('non trovato'), 'B1a: testo non trovato');
  await page.click('.card[data-i="0"] [data-lyr-paste]');
  await page.fill('#pt', 'Funky part, dance all night\nI love you baby');
  await shot('28-incolla-testo');
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('#pt'));
  check((await page.textContent('.card[data-i="0"] .lyr')).includes('nessun avviso') && await page.inputValue('.card[data-i="0"] [data-k=bpm]') === '104.5', 'B1a: testo incollato a mano e controllato, i campi restano');
  const w = await page.textContent('.card[data-i="1"] .lyr.warn');
  check(w.includes('Possibile: omofobia, violenza, volgare') && w.includes('Leggi il testo'), `B2: ⚠ suggerito dal testo di lyrics.ovh (LRCLIB aveva un titolo diverso): ${w.replace(/\s+/g, ' ').trim()}`);
  await page.click('.card[data-i="1"] [data-lyr-open]');
  await page.waitForSelector('.lyrics-modal .lyrics');
  check(await page.isHidden('.lyrics-modal .lyrics.full') && (await page.textContent('.lyrics-modal .lyrics.excerpt')).split('\n').length === 3, 'si vedono solo le righe segnalate');
  await shot('24-testo-righe');
  await page.click('.lyrics-modal [data-x=full]');
  check(await page.isVisible('.lyrics-modal .lyrics.full') && await page.isHidden('.lyrics-modal .lyrics.excerpt'), '"Apri il testo completo" mostra tutto il testo');
  const marks = await page.$$eval('.lyrics-modal .lyrics.full mark', (e) => e.map((x) => x.className + ':' + x.textContent));
  check(marks[0] === 'm-omofobia:Boom bye bye' && marks[1] === 'm-omofobia:batty bwoy' && marks.includes('m-violenza:Shoot') && marks.includes('m-volgare:fuck'), `testo completo con le parole evidenziate per categoria: ${marks.join(' ')}`);
  const lm = await page.textContent('.lyrics-modal');
  check(lm.includes('testo da lyrics.ovh') && lm.includes('suggerimento') && lm.includes('Boom bye bye'), 'il testo dice da dove viene e che il ⚠ è un suggerimento');
  await shot('24-testo-completo');
  await page.click('.lyrics-modal [data-x="0"]'); // Ignora l'avviso
  check(await page.locator('.card[data-i="1"] .lyr.warn').count() === 0 && (await page.textContent('.card[data-i="1"] .lyr')).includes('Avviso ignorato'), 'dal testo completo si può ignorare il ⚠');
  check(await page.inputValue('.card[data-i="1"] [data-k=generi]') .then((v) => v.toLowerCase()) === 'soul, italo disco', 'ignorare il ⚠ non tocca i campi già scritti');
  await page.click('.card[data-i="1"] [data-lyr-open]');
  await page.click('.lyrics-modal [data-x="0"]'); // Rimetti l'avviso
  check((await page.textContent('.card[data-i="1"] .lyr.warn')).includes('omofobia'), 'e rimetterlo');
  check(await page.locator('.card[data-i="1"] .tag[data-tag=conscious]').count() === 0, 'B2: un testo omofobo non è mai conscious');
  await page.locator('.card[data-i="1"] .lyr.warn').scrollIntoViewIfNeeded();
  await shot('22-avviso-testo');
  await page.click('#save');
  await page.waitForFunction(() => location.hash === '#tunes');
  await page.waitForSelector('.tune');
  const gs = SS.getSheetByName('All Tunes').data.map((r) => r[5]);
  check(gs.includes('funk') && gs.includes('soul, italo disco') && !gs.some((g) => /[A-Z]/.test(g.replace('generi', ''))), `generi scritti con maiuscole salvati in minuscolo: ${gs.slice(1).join(' / ')}`);
  {
    const all = SS.getSheetByName('All Tunes').data;
    const col = all[0].indexOf('avvisi');
    const all0 = all[0];
    const row = (t) => all.find((r) => r[3] === t);
    check(row('Funky Part')[all[0].indexOf('testo')] === 'Funky part, dance all night\nI love you baby' && row('Slow Jam')[all[0].indexOf('testo')] === '', 'nel foglio resta solo il testo incollato a mano');
    check(row('Slow Jam')[col] === 'omofobia, violenza, volgare' && row('Love Train (Extended Mix)')[col] === '' && row('Love Train (Extended Mix)')[5] === 'disco, funk' && row('Love Train (Extended Mix)')[all0.indexOf('tags')] === 'conscious' && row('Night Fever (Dub)')[all0.indexOf('tags')] === 'uplifting, peak time', 'avvisi nella colonna "avvisi", conscious e gli altri tag nella colonna "tags"');
    const tags = await page.locator('.tune', { hasText: 'Slow Jam' }).locator('.tag.warn').allTextContents();
    check(tags.join('|') === 'omofobia|violenza|volgare' && await page.locator('.tune .tag.warn .ic-warn').count() === 3, `avvisi rossi nella riga del pezzo: ${tags.join(' ')}`);
    check(await page.locator('.tune', { hasText: 'Love Train' }).locator('.tag[data-tag=conscious]').count() === 1, 'tag conscious evidenziato nella riga');
    await page.fill('.toolbar input', 'omofobia');
    check(await page.locator('.tune').count() === 1, 'la ricerca trova anche gli avvisi');
    await page.fill('.toolbar input', '');
    // il pezzo si può correggere a mano: tolgo un avviso dalla scheda
    await page.locator('.tune', { hasText: 'Slow Jam' }).locator('.info').click();
    await page.fill('.modal [data-k=avvisi]', '');
    await page.click('.modal [data-a=lyrics]');
    await page.waitForSelector('.lyrics-modal .lyrics.excerpt');
    await page.click('.lyrics-modal [data-x="0"]'); // Usa questi avvisi
    check(await page.inputValue('.modal [data-k=avvisi]') === 'omofobia, violenza, volgare', 'dalla scheda di un pezzo salvato: testo completo e "Usa questi avvisi"');
    await page.fill('.modal [data-k=avvisi]', 'omofobia');
    await page.click('.modal [data-a=save]');
    await page.waitForFunction(() => !document.querySelector('.modal'));
    check(SS.getSheetByName('All Tunes').data.find((r) => r[3] === 'Slow Jam')[col] === 'omofobia', 'avvisi modificabili dalla scheda del pezzo');
    await page.locator('.tune', { hasText: 'Night Fever' }).locator('.info').click();
    await page.click('.modal [data-a=lyrics]');
    await page.waitForSelector('#pt');
    check((await page.textContent('#toast')).includes('incollalo tu'), 'scheda del pezzo: testo non trovato → si apre "Incolla il testo"');
    await page.fill('#pt', 'Night fever, dub inna di dance\nNo words, just riddim');
    await page.click('.modal [data-a=ok]');
    await page.waitForSelector('.lyrics-modal');
    check((await page.textContent('.lyrics-modal')).includes('testo incollato a mano'), 'il testo incollato si apre come gli altri');
    await page.click('.lyrics-modal [data-x=close]');
    await page.click('.modal [data-a=save]');
    await page.waitForFunction(() => !document.querySelector('.modal'));
    check(SS.getSheetByName('All Tunes').data.find((r) => r[3] === 'Night Fever (Dub)')[all0.indexOf('testo')].startsWith('Night fever, dub'), 'testo incollato salvato con il pezzo');
  }

  console.log('Testi valutati da Claude');
  {
    const p2 = { ...props, ANTHROPIC_API_KEY: 'sk-test' };
    const { ctx: c3 } = makeBackend({ sheets: [] }, p2);
    const r = call(c3, p2.APP_KEY, 'lyrics', { tracks: [
      { titolo: 'Love Train (Extended Mix)', artista: 'Sunshine Band & The Groove' },
      { titolo: 'Slow Jam', artista: 'Sunshine Band' },
      { titolo: 'Night Fever Dub', artista: 'X' },
      { titolo: 'Niente', artista: 'Nessuno' },
    ] }).result;
    check(r[0].metodo === 'Claude' && r[0].conscious && !r[0].avvisi.length && r[0].motivo.includes('giustizia'), 'Claude: conscious con il motivo in italiano');
    check(r[1].metodo === 'Claude' && r[1].avvisi.join() === 'violenza,omofobia' && r[1].conscious === false, 'Claude: avvisi, e conscious tolto se c\'è omofobia');
    check(r[2].stato === 'strumentale' && r[3].stato === 'non trovato' && claudeLog.length === 2, 'Claude riceve solo i pezzi con un testo');
    const b = claudeLog[0];
    check(b.headers['x-api-key'] === 'sk-test' && b.body.model === 'claude-opus-5-6' && b.body.output_config.format.type === 'json_schema' && b.body.messages[0].content.includes('<lyrics>'), 'richiesta a Claude: modello, schema JSON e testo');
    const k = call(c3, p2.APP_KEY, 'lyrics', { tracks: [{ titolo: 'Rotto', artista: 'X' }] });
    check(k.ok && k.result[0].stato === 'non trovato', 'nessun errore se il testo manca');
  }

  console.log('Elenco di parole');
  {
    const judge = (t) => page.evaluate((x) => { const j = judgeLyrics(x); return { avvisi: j.avvisi, conscious: j.conscious }; }, t);
    check((await judge('we kill a man, shoot him with a gun')).avvisi.length === 0, 'parole: 3 parole violente non bastano');
    check((await judge('Gun inna mi hand, shoot, kill, murder')).avvisi.join() === 'violenza', 'parole: 4 parole violente = violenza');
    check((await judge('chi-chi man fi dead')).avvisi.join() === 'omofobia', 'parole: una sola parola omofoba basta (trattino = spazio)');
    check((await judge('Libertà, giustizia e pace per tutti')).conscious === true, 'parole: testo italiano conscious (con le accentate)');
    check((await judge('Babylon shitstem, we want equal rights')).avvisi.length === 0, 'parole: "shitstem" non è una parolaccia');
    check((await judge('I love you baby, dance all night')).conscious === false && (await judge('I love you baby')).avvisi.length === 0, 'parole: canzone d\'amore senza avvisi né conscious');
    check(SS.getSheetByName('Parole').data.length > 100, `tab "Parole" creato con l'elenco di base (${SS.getSheetByName('Parole').data.length - 1} parole)`);
    await page.click('[data-tab=settings]');
    await page.click('#words');
    await page.waitForSelector('.wcat');
    check(await page.locator('.wcat').count() === 4 && (await page.textContent('#title')) === 'Parole da segnalare', 'pagina dell\'elenco con 4 categorie');
    check((await page.inputValue('#sample')).includes('Night fever, dub') && (await page.textContent('#preview')).includes('nessun avviso'), 'la prova parte dall\'ultimo testo aperto');
    await page.fill('#sample', 'Sugar baby, my sugar, I love you');
    check((await page.textContent('#preview')).includes('nessun avviso'), 'anteprima: nessun avviso');
    await page.fill('.wcat[data-c=volgare] input', 'sugar');
    await page.click('.wcat[data-c=volgare] .add button');
    const pv = await page.textContent('#preview');
    check(pv.includes('volgare') && (await page.textContent('#view')).includes('Modifiche non salvate'), 'anteprima subito aggiornata con la parola nuova, prima di salvare');
    check((await page.$$eval('#preview mark', (e) => e.map((x) => x.className + ':' + x.textContent))).join() === 'm-volgare:Sugar,m-volgare:sugar', 'anteprima: parole nuove evidenziate');
    await page.locator('.wcat[data-c=violenza] [data-del="duppy"]').click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot('25-parole');
    await page.locator('#sample').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 220));
    await shot('25b-parole-prova');
    await page.click('#wsave');
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Elenco salvato'));
    const pw = SS.getSheetByName('Parole').data.filter((r) => r[0]);
    check(pw.some((r) => r[0] === 'volgare' && r[1] === 'sugar') && !pw.some((r) => r[1] === 'duppy'), 'elenco salvato nel tab "Parole" (aggiunta e tolta)');
    check(await page.isDisabled('#wsave') && !(await page.textContent('#view')).includes('Modifiche non salvate'), 'dopo il salvataggio niente modifiche in sospeso');
    await page.click('#reset');
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('ripristinato'));
    const pr = SS.getSheetByName('Parole').data.filter((r) => r[0]);
    check(!pr.some((r) => r[1] === 'sugar') && pr.some((r) => r[1] === 'duppy'), 'Ripristina rimette l\'elenco di base');
    check(!(await page.textContent('#preview')).includes('volgare'), 'anteprima aggiornata dopo il ripristino');    await page.click('[data-tab=tunes]');
    await page.waitForSelector('.tune');
  }
  const shown = await page.$$eval('.tune .tag', (e) => e.map((x) => x.textContent));
  check(shown.length > 0 && shown.every((g) => g === g.toLowerCase()), 'etichette dei generi mostrate in minuscolo');
  const order = await page.$$eval('.tune .bpm', (e) => e.map((x) => x.textContent));
  check(order.length === 4 && order[0] === '92' && order[1] === '104.5' && order[3] === '122' && Number(order[2]) > 115, `All Tunes in BPM crescente: ${order}`);
  await shot('5-all-tunes');
  await page.click('.toolbar .sort');
  const desc = await page.$$eval('.tune .bpm', (e) => e.map((x) => x.textContent));
  check(desc[0] === '122', 'ordinamento decrescente');
  await page.click('.toolbar .sort');
  await page.fill('.toolbar input', 'funk');
  check(await page.locator('.tune').count() === 2, 'ricerca testuale "funk" (A1 Disco,Funk + B1a Funk)');
  await page.fill('.toolbar input', 'battute');
  check(await page.locator('.tune').count() === 1, 'la ricerca trova anche il testo di IN/OUT');
  await page.fill('.toolbar input', '');
  await page.locator('.tune', { hasText: 'Funky Part' }).click();
  await page.fill('.modal [data-k=out]', 'acappella sul finale');
  await shot('5b-modifica');
  await page.click('.modal [data-a=save]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  const fp = SS.getSheetByName('All Tunes').data.find((r) => r[3] === 'Funky Part');
  check(fp[10] === 'acappella sul finale' && fp[9] === '', 'OUT modificato dalla scheda del pezzo');

  console.log('Filtro per genere in All Tunes');
  const chips = await page.$$eval('#gf .gf', (e) => e.map((x) => x.textContent));
  check(JSON.stringify(chips) === '["dub","funk","italo disco","soul"]' || chips.includes('funk'), `chips dei generi sopra la lista: ${chips}`);
  await page.click('#gf [data-g="funk"]');
  check(await page.locator('#list .tune').count() === 2 && (await page.textContent('#sub')) === '2 di 4', 'tocco "funk": restano i 2 pezzi funk');
  await page.click('#gf [data-g="dub"]');
  check(await page.locator('#list .tune').count() === 3, 'tocco anche "dub": pezzi con almeno uno dei due generi (3)');
  await page.fill('.toolbar input', 'battute');
  check(await page.locator('#list .tune').count() === 1, 'il filtro per genere si combina con la ricerca testuale');
  await page.fill('.toolbar input', '');
  await shot('5c-filtro-generi');
  await page.click('#gf [data-g="dub"]');
  await page.click('#gf .clear');
  check(await page.locator('#list .tune').count() === 4 && await page.locator('#gf .gf.on').count() === 0, '"✕ tutti" (primo chip quando c\'è un filtro) toglie il filtro');

  console.log('Crate dinamica');
  await page.click('[data-tab=crates]');
  await page.click('#new');
  await page.fill('#cn', 'Sabato Disco');
  await page.click('[data-g="disco"]');
  await page.click('[data-a=ok]');
  await page.waitForFunction(() => location.hash.startsWith('#crate/'));
  await page.waitForSelector('.tune');
  const dyn = await page.$$eval('.tune .title', (e) => e.map((x) => x.textContent));
  check(dyn.length === 2 && dyn[0] === 'Night Fever (Dub)', `crate "Disco": ${dyn} (non include "Italo Disco": match esatto sul tag)`);
  const tab = SS.getSheetByName('Crate · Sabato Disco');
  check(!!tab && tab.formulas[0].includes('REGEXMATCH') && tab.formulas[0].includes(',(disco),') && tab.formulas[0].includes(',7,TRUE') && tab.formulas[0].includes("'All Tunes'!A2:O"), 'tab della crate creato con formula ordinata per BPM (regola su generi e tag)');
  console.log('    formula:', tab && tab.formulas[0]);
  await shot('6-crate-dinamica');
  await page.click('#gf [data-g="dub"]');
  check(await page.locator('#list .tune').count() === 1 && (await page.$$eval('#gf .gf', (e) => e.map((x) => x.textContent))).join() === 'tutti,conscious,disco,dub,funk,peak time,uplifting', 'chips anche nella crate, solo con i generi e i tag dei suoi pezzi');
  await page.click('#gf .clear');
  // modifico un genere: la crate dinamica si aggiorna
  await page.click('[data-tab=tunes]');
  await page.locator('.tune', { hasText: 'Slow Jam' }).click();
  // suggerimenti mentre scrivo un genere
  await page.fill('.modal [data-k=generi]', '');
  await page.locator('.modal [data-k=generi]').pressSequentially('soul, it');
  const sug = await page.$$eval('.modal .g-sug:not([hidden]) [data-sug]', (e) => e.map((x) => x.textContent));
  check(sug[0] === 'italo disco' && !sug.includes('soul'), `suggerimenti per "it": ${sug}`);
  await shot('5d-suggerimenti-generi');
  await page.click('.modal .g-sug [data-sug="italo disco"]');
  check(await page.inputValue('.modal [data-k=generi]') === 'soul, italo disco, ', 'tocco il suggerimento: completa il genere e aggiunge la virgola');
  check(await page.evaluate(() => document.activeElement.dataset.k) === 'generi', 'dopo il tocco il campo resta attivo (tastiera aperta)');
  await page.keyboard.type('dis');
  const sug2 = await page.$$eval('.modal .g-sug:not([hidden]) [data-sug]', (e) => e.map((x) => x.textContent));
  check(sug2[0] === 'disco' && !sug2.includes('italo disco'), `suggerimenti per "dis", senza i generi già scritti: ${sug2}`);
  await page.fill('.modal [data-k=generi]', 'Soul, Italo Disco, disco');
  await page.click('.modal [data-a=save]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  await page.click('[data-tab=crates]');
  check((await page.textContent('.crates .c')) === '3', 'dopo aver taggato "disco" un altro pezzo, la crate dinamica passa a 3');

  console.log('Crate manuale');
  await page.click('#new');
  await page.fill('#cn', 'Warm up');
  await page.click('[data-t=manuale]');
  await page.click('[data-a=ok]');
  await page.waitForSelector('#fab:not([hidden])');
  await page.click('#fab');
  await page.waitForSelector('.modal.menu #add');
  await shot('34-menu-piu');
  await page.click('#add');
  await page.waitForSelector('.modal .tune');
  await page.locator('.modal .tune', { hasText: 'Slow Jam' }).click();
  await page.locator('.modal .tune', { hasText: 'Funky Part' }).click();
  await shot('7-picker');
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  await page.waitForSelector('#list .tune');
  const man = await page.$$eval('#list .tune .bpm', (e) => e.map((x) => x.textContent));
  check(JSON.stringify(man) === '["92","104.5"]', `crate manuale in BPM crescente: ${man}`);
  const mtab = book.sheets.find((s) => s.name === 'Crate · Warm up');
  check(!!mtab && mtab.formulas[0].includes('COUNTIFS'), 'tab della crate manuale con formula');
  const rowOf = (t, scope = '#list') => page.locator(`${scope} .tune`).filter({ has: page.locator('.title', { hasText: t }) });
  const longPress = async (loc) => {
    const b = await loc.boundingBox();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2);
    await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await page.waitForTimeout(450); // il click "fantasma" dopo la pressione lunga viene scartato per 400 ms
  };
  const swipeLeft = async (loc, dist = 220) => {
    const b = await loc.boundingBox();
    const x = b.x + b.width * 0.7, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x - dist, y + 4, { steps: 12 }); await page.mouse.up();
    await page.waitForTimeout(450);
  };
  // pressione lunga su un pezzo e scelta di una voce del menu
  const menu = async (t, label) => {
    await longPress(rowOf(t));
    await page.waitForSelector('.modal.menu');
    await page.locator('.modal.menu .menu-b', { hasText: label }).click();
  };
  check(await page.locator('#list .tune button:not(.grip)').count() === 0, 'nessun bottone nelle righe dei pezzi (a parte la maniglia)');

  console.log('Ascolto delle anteprime (pressione lunga → Ascolta)');
  {
    // Deezer in JSONP dal telefono: anteprime WAV da mezzo secondo, così si vede il passaggio al pezzo dopo
    const dzQ = [];
    const wav = (() => {
      const n = 8000 * 0.5, b = Buffer.alloc(44 + n);
      b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
      b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28);
      b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
      return b;
    })();
    const dz = (route) => {
      const u = new URL(route.request().url());
      const q = u.searchParams.get('q');
      dzQ.push(q);
      const tit = (q.match(/track:"([^"]+)"/) || [])[1] || '';
      const pv = (x) => `https://cdn-preview.test/${encodeURIComponent(x)}.wav`;
      // Slow Jam su Deezer c'è solo dal vivo: versione sbagliata, si passa a YouTube
      const data = !tit ? [] : tit === 'Slow Jam'
        ? [{ id: 3, title: 'Slow Jam (Live)', artist: { name: 'Sunshine Band' }, duration: 320, preview: pv('live'), album: {} }]
        : [
          { id: 1, title: 'Altro pezzo', artist: { name: 'Nessuno' }, duration: 200, preview: pv('altro'), album: {} },
          { id: 4, title: tit + ' (Dub)', artist: { name: 'Sunshine Band' }, duration: 300, preview: pv('dub'), album: {} },
          { id: 2, title: tit, artist: { name: 'Sunshine Band' }, duration: 180, preview: pv(tit), album: { cover_medium: '' } },
        ];
      route.fulfill({ status: 200, contentType: 'application/javascript', body: `${u.searchParams.get('callback')}(${JSON.stringify({ data })})` });
    };
    await page.route('https://api.deezer.com/**', dz);
    await page.route('https://cdn-preview.test/**', (route) => route.fulfill({ status: 200, contentType: 'audio/wav', body: wav }));
    // IFrame API di YouTube simulata: il tempo del video corre 20 volte più veloce
    await page.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: `
      window.ytLoads = [];
      window.YT = { Player: class {
        constructor(el, o) {
          this.o = o; const d = document.getElementById(el); d.className = 'fake-yt'; d.textContent = 'video';
          this.load(o.videoId, o.playerVars.start || 0);
          setTimeout(() => o.events.onReady({ target: this }), 50);
        }
        load(id, start) { window.ytLoads.push({ id, start }); this.id = id; this.base = start; this.t0 = Date.now(); this.st = 1; }
        loadVideoById(x) { this.load(x.videoId, x.startSeconds || 0); }
        playVideo() { if (this.st !== 1) { this.t0 = Date.now(); this.st = 1; } this.o.events.onStateChange({ data: 1 }); }
        pauseVideo() { this.base = this.getCurrentTime(); this.st = 2; this.o.events.onStateChange({ data: 2 }); }
        stopVideo() { this.st = 5; }
        seekTo(t) { this.base = t; this.t0 = Date.now(); }
        getPlayerState() { return this.st; }
        getDuration() { return 190; }
        getCurrentTime() { return this.st === 1 ? this.base + (Date.now() - this.t0) / 50 : this.base; }
      } };
      window.onYouTubeIframeAPIReady();` }));
    const t1 = await page.textContent('#list .tune:nth-child(1) .title');
    const t2 = await page.textContent('#list .tune:nth-child(2) .title');
    check(t1 === 'Slow Jam', `primo pezzo della crate: ${t1}`);
    const yt0 = ytLog.length;
    await menu(t1, 'Ascolta');
    await page.waitForSelector('#player:not([hidden])');
    await page.waitForFunction(() => document.querySelector('#player .pl-t span').textContent.includes('YouTube'), null, { timeout: 8000 });
    check((await page.textContent('#player .pl-t span')).startsWith('1/2 · YouTube · Sunshine Band'), 'su Deezer solo la versione live: niente anteprima sbagliata, si passa a YouTube');
    check(dzQ[0].includes('track:"') && dzQ[0].includes('artist:"'), `cerca su Deezer per artista e titolo: ${dzQ[0]}`);
    const loads = await page.evaluate(() => window.ytLoads);
    check(loads[0].id === 'v7slowjamxx', `YouTube: sceglie la versione giusta (7", non il mix intero né la live): ${loads[0].id}`);
    check(loads[0].start === 63, `YouTube: i 30 secondi partono da un terzo del pezzo (63 s su 3:10), non dall'inizio: ${loads[0].start}`);
    check(await page.isVisible('#yt-box'), 'YouTube: il video si vede nel riquadro sopra la barra');
    await shot('41-lettore-youtube');
    await page.waitForFunction((t) => document.querySelector('#player .pl-t b').textContent === t, t2, { timeout: 8000 });
    await page.waitForFunction(() => document.querySelector('#player .pl-t span').textContent.includes('Deezer'));
    check(true, 'dopo 30 secondi di YouTube passa da solo al pezzo successivo');
    check(await page.isHidden('#yt-box'), 'con Deezer il riquadro del video sparisce');
    const src = await page.evaluate(() => player.audio.src);
    check(src.endsWith(`/${encodeURIComponent(t2)}.wav`), `Deezer: la versione uguale al disco, non il dub né un altro pezzo: ${src}`);
    await page.waitForFunction(() => document.querySelector('#player .pl-t span').textContent.includes('Fine della lista'), null, { timeout: 8000 });
    check(true, 'dopo l\'ultimo pezzo si ferma');
    check(await page.locator('#list .tune button:not(.grip)').count() === 0, 'con il lettore aperto le righe restano senza bottoni');
    await shot('40-lettore');
    await page.click('#player [data-p=prev]');
    await page.waitForFunction((t) => document.querySelector('#player .pl-t b').textContent === t && document.querySelector('#player .pl-t span').textContent.includes('YouTube'), t1);
    check(ytLog.slice(yt0).filter((x) => x.startsWith('search:')).length === 1, 'tornando al pezzo il video già trovato non si cerca di nuovo (le ricerche YouTube sono poche)');
    await page.click('#player [data-p=stop]');
    check(await page.isHidden('#player') && await page.isHidden('#yt-box'), '✕ chiude il lettore e il video');

    // Deezer non raggiungibile dal telefono: la ricerca passa dallo script (che qui non trova la versione giusta)
    await page.unroute('https://api.deezer.com/**', dz);
    await page.route('https://api.deezer.com/**', (route) => route.abort());
    await page.evaluate(() => player.found.clear()); // le anteprime già trovate non si cercano di nuovo
    const n0 = fetchLog.length;
    await menu(t2, 'Ascolta');
    await page.waitForFunction(() => document.querySelector('#player .pl-t span').textContent.includes('Non trovato'), null, { timeout: 20000 });
    check(fetchLog.slice(n0).some((u) => u.startsWith('https://api.deezer.com/search')), 'senza Deezer diretto la ricerca passa dallo script del foglio');
    check(true, 'pezzo che non c\'è né su Deezer né su YouTube: lo dice nel lettore');
    await page.click('#player [data-p=stop]');
    await page.unroute('https://api.deezer.com/**');
    ytLog.splice(yt0); // i controlli delle playlist più avanti contano le ricerche YouTube da qui
  }

  await longPress(rowOf('Slow Jam'));
  await page.waitForSelector('.modal.menu');
  const items = await page.$$eval('.modal.menu .menu-b', (e) => e.map((x) => x.textContent));
  check(JSON.stringify(items) === '["Ascolta","Seleziona","Aggiungi a crate","Testi","Togli dalla crate","Annulla"]', `pressione lunga in una crate manuale: menu ${items}`);
  await page.locator('.modal.menu .menu-b', { hasText: 'Togli dalla crate' }).click();
  await page.waitForFunction(() => document.querySelectorAll('#list .tune').length === 1);
  check(true, 'pezzo tolto dalla crate manuale');
  await shot('8-crate-manuale');

  console.log('Offline');
  {
    const saved = await page.evaluate(() => ({ cfg: localStorage.getItem('cd.cfg'), data: localStorage.getItem('cd.data') }));
    const c2 = await browser.newContext({ ...devices['Pixel 7'] });  // service worker attivo
    const p2 = await c2.newPage();
    p2.on('pageerror', (e) => errors.push('offline: ' + e.message));
    await p2.goto('http://localhost:8765/');
    await p2.evaluate((s) => { localStorage.setItem('cd.cfg', s.cfg); localStorage.setItem('cd.data', s.data); }, saved);
    await p2.evaluate(() => navigator.serviceWorker.ready);
    await p2.reload();
    await p2.evaluate(() => navigator.serviceWorker.ready);
    await c2.setOffline(true);
    await p2.goto('http://localhost:8765/#crates');
    await p2.waitForSelector('.crates li');
    check(await p2.locator('.crates li').count() === 2 && await p2.isVisible('#net'), 'senza rete l\'app si apre e mostra le crate (con badge "offline")');
    await p2.locator('.crates li').first().click();
    await p2.waitForSelector('.tune');
    check(await p2.locator('.tune').count() === 3, 'crate consultabile offline');
    await p2.screenshot({ path: `${OUT}/9-offline.png` });
    await c2.close();
  }

  console.log('Eliminazioni');
  await page.click('[data-tab=tunes]');
  await page.locator('.tune', { hasText: 'Funky Part' }).click();
  await page.click('.modal [data-a=del]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(SS.getSheetByName('Crate manuali').data.length === 1, 'eliminando un pezzo spariscono anche i suoi legami con le crate');
  await page.click('[data-tab=crates]');
  await page.locator('.crates li', { hasText: 'Warm up' }).click();
  await page.click('#del');
  await page.waitForFunction(() => location.hash === '#crates');
  check(!book.sheets.find((s) => s.name === 'Crate · Warm up'), 'eliminando la crate sparisce anche il suo tab');

  console.log('Aggiungi a crate dalla lista');
  const crateOf = (nome) => {
    const c = SS.getSheetByName('Crates').data.find((r) => r[1] === nome);
    const tunes = SS.getSheetByName('All Tunes').data;
    const title = (id) => (tunes.find((r) => r[0] === id) || [])[3];
    return c ? SS.getSheetByName('Crate manuali').data.filter((r) => r[0] === c[0]).map((r) => title(r[1])).sort() : null;
  };
  await page.click('[data-tab=tunes]');
  await page.waitForSelector('#list .tune');
  {
    const lt = rowOf('Love Train');
    const l1 = await lt.locator('.l1').textContent(), l2 = await lt.locator('.l2').textContent();
    check(l1.includes('Love Train') && !(await lt.locator('.l1 .pos').count()) && (await lt.locator('.l2 .pos').count()) === 1, `riga: titolo e artista sopra, lato sotto (${l1} / ${l2})`);
  }
  await menu('Love Train', 'Aggiungi a crate');
  await page.waitForSelector('.modal #nc');
  await page.fill('.modal #nc', 'Peak time');
  await shot('10-aggiungi-a-crate');
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(JSON.stringify(crateOf('Peak time')) === '["Love Train (Extended Mix)"]', 'nuova crate creata dal "+" di un pezzo, con dentro il pezzo');
  await menu('Slow Jam', 'Aggiungi a crate');
  await page.locator('.modal .pick-c label', { hasText: 'Peak time' }).click();
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(crateOf('Peak time').length === 2, 'pezzo aggiunto a una crate esistente');
  await menu('Love Train', 'Aggiungi a crate');
  await page.locator('.modal .pick-c label', { hasText: 'Peak time' }).click();
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(JSON.stringify(crateOf('Peak time')) === '["Slow Jam"]', 'togliendo la spunta il pezzo esce dalla crate');

  console.log('Selezione multipla (pressione lunga)');
  await longPress(rowOf('Slow Jam'));
  await page.waitForSelector('.modal.menu');
  await shot('19-menu-pezzo');
  await page.locator('.modal.menu .menu-b', { hasText: 'Seleziona' }).click();
  await page.waitForSelector('[data-sa=add]');
  check(!(await page.isVisible('.modal')) && (await page.textContent('[data-sa=add]')) === 'Aggiungi a crate (1)', 'pressione lunga → Seleziona: parte la selezione con il pezzo premuto (senza aprirne la scheda)');
  check((await page.textContent('[data-sa=del]')) === 'Elimina (1)', 'dopo la selezione si può anche eliminare');
  await page.click('#sel-all');
  check((await page.textContent('[data-sa=add]')) === 'Aggiungi a crate (3)', '"Tutti" seleziona tutti i pezzi visibili');
  await page.locator('#list .tune .title', { hasText: 'Night Fever' }).click();
  check((await page.textContent('[data-sa=add]')) === 'Aggiungi a crate (2)', 'toccando un pezzo lo si toglie dalla selezione');
  await page.locator('#list .tune .title', { hasText: 'Night Fever' }).click();
  await shot('11-selezione-multipla');
  await page.click('[data-sa=add]');
  await page.waitForSelector('.modal .pick-c');
  check((await page.locator('.modal .pick-c li', { hasText: 'Peak time' }).textContent()).includes('1 già dentro'), 'la scheda dice quanti pezzi sono già nella crate');
  await page.locator('.modal .pick-c label', { hasText: 'Peak time' }).click();
  await page.fill('.modal #nc', 'Tutto');
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(crateOf('Peak time').length === 3 && crateOf('Tutto').length === 3, 'più pezzi aggiunti in un colpo a una crate esistente e a una nuova');
  check(SS.getSheetByName('Crate manuali').data.length === 7, 'nessun doppione nelle crate manuali');
  check(!(await page.isVisible('[data-sa=add]')), 'dopo il salvataggio la selezione multipla si chiude');

  console.log('Controllo dei testi di pezzi già salvati');
  await longPress(rowOf('Slow Jam'));
  await page.waitForSelector('.modal.menu');
  check(await page.locator('.modal.menu .menu-b', { hasText: 'Testi' }).count() === 1, 'il controllo dei testi c\'è anche nel menu della pressione lunga');
  await page.locator('.modal.menu .menu-b', { hasText: 'Seleziona' }).click();
  await page.click('#sel-all');
  check((await page.textContent('[data-sa=lyr]')) === 'Testi (3)' && await page.locator('[data-sa=lyr] .ic-warn').count() === 1, 'selezione multipla: bottone "⚠ Testi"');
  await shot('27-selezione-testi');
  await page.click('[data-sa=lyr]');
  await page.waitForSelector('.modal .lchk');
  const lr = await page.$$eval('.modal .lchk li', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  const sj = lr.find((x) => x.startsWith('Slow Jam'));
  check(lr.length === 3 && sj.includes('omofobia → omofobiaviolenzavolgare') && lr.some((x) => x.startsWith('Night Fever (Dub)') && x.includes('nessuna modifica')), `elenco con cosa cambia per ogni pezzo: ${lr.join(' | ')}`);
  check(await page.locator('.modal .lchk input:checked').count() === 1 && (await page.textContent('.modal [data-a=ok]')) === 'Applica (1)', 'spuntati solo i pezzi da aggiornare');
  await shot('26-controllo-testi');
  await page.locator('.modal .lchk li', { hasText: 'Slow Jam' }).locator('[data-read]').click();
  await page.waitForSelector('.lyrics-modal .lyrics.excerpt mark');
  check(true, '"Leggi" apre il testo completo del pezzo');
  await page.click('.lyrics-modal [data-x=close]');
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  const at = SS.getSheetByName('All Tunes').data;
  check(at.find((r) => r[3] === 'Slow Jam')[at[0].indexOf('avvisi')] === 'omofobia, violenza, volgare', 'avvisi applicati al pezzo già salvato');
  check(!(await page.isVisible('[data-sa=add]')), 'dopo il controllo la selezione si chiude');

  console.log('Playlist su YouTube');
  await page.click('[data-tab=crates]');
  await page.locator('.crates li', { hasText: 'Sabato Disco' }).click();
  await page.waitForSelector('#pl');
  await shot('12-crate-playlist');
  const pick = async (t) => {
    const li = page.locator('.modal .pl-rows li', { hasText: t });
    return { sel: await li.locator('select').evaluate((s) => s.options[s.selectedIndex].text), warn: await li.evaluate((x) => x.classList.contains('warn')) };
  };
  await page.click('#pl');
  await page.waitForSelector('.modal .pl-rows');
  await shot('13-playlist-revisione');
  const ylt = await pick('Love Train');
  const ynf = await pick('Night Fever');
  const ysj = await pick('Slow Jam');
  check(ylt.sel.startsWith('Love Train (Extended Mix)'), `YouTube Love Train → ${ylt.sel}`);
  check(ynf.sel.startsWith('Night Fever (Dub)') && ynf.sel.includes('audio ufficiale') && ynf.sel.includes('HD'), `audio migliore: l'audio ufficiale HD batte il rip da vinile con la stessa versione (e durata più vicina di 1 s): ${ynf.sel}`);
  check((await page.locator('.modal .pl-rows li', { hasText: 'Night Fever' }).locator('option', { hasText: 'vinyl rip' }).textContent()).includes('rip'), 'la qualità è indicata anche nelle alternative');
  check(ylt.sel.includes('★') && !ylt.warn, 'versione extended con la durata del disco: ★');
  check(ysj.sel.startsWith('Slow Jam (7" Version)') && ysj.warn, `Slow Jam: va bene il 7" (non la live con la stessa durata del disco né il mix di un'ora), segnato da controllare: ${ysj.sel}`);
  check(ytLog.filter((x) => x.startsWith('search:')).length === 3, 'una ricerca YouTube per pezzo');
  // scelgo a mano la live per Slow Jam
  const sjSel = page.locator('.modal .pl-rows li', { hasText: 'Slow Jam' }).locator('select');
  await sjSel.selectOption({ label: await sjSel.locator('option', { hasText: 'Live At Wembley' }).textContent() });
  await page.fill('#pl-name', 'Sabato 21/12');
  check((await page.textContent('#pl-go')) === 'Crea playlist su YouTube (3)', 'scelta manuale di una versione');
  await page.click('#pl-go');
  await page.waitForSelector('#pl-open');
  await shot('14-playlist-creata');
  check(ytLog.includes('playlist:Sabato 21/12:unlisted') && JSON.stringify(ytLog.filter((x) => x.startsWith('item:'))) === '["item:v8slowjamxx","item:v4nightfeve","item:v2lovetrain"]', 'playlist YouTube non in elenco con i video nell\'ordine della crate');
  check((await page.getAttribute('#pl-open', 'href')) === 'https://www.youtube.com/playlist?list=PLtest1', 'link alla playlist YouTube');
  check(ytLog.filter((x) => x.startsWith('playlist:')).length === 1 && ytNow() === 'v8slowjamxx,v4nightfeve,v2lovetrain', 'anche se YouTube rifiuta i video per un po\' dopo la creazione, la prima volta la playlist si riempie (senza crearne un\'altra)');
  ytPL.slow = 1;
  check(JSON.parse(await page.evaluate(() => localStorage.getItem('cd.data'))).tunes.filter((t) => t.youtube).length === 3, 'video scelti salvati nel foglio');
  await page.click('.modal [data-a=cancel]');
  await page.waitForSelector('#pl-yt:not([hidden])');
  check((await page.textContent('#pl')) === 'Aggiorna' && (await page.textContent('#pl-yt')) === 'Apri' && (await page.textContent('#pl-st')) === 'sincronizzata', 'la crate ora è collegata alla playlist: bottoni "Aggiorna" e "Apri", stato sincronizzato');
  const crRow = SS.getSheetByName('Crates').data.find((r) => r[1] === 'Sabato Disco');
  check(crRow[5] === 'https://www.youtube.com/playlist?list=PLtest1' && crRow[6] === 'v8slowjamxx,v4nightfeve,v2lovetrain', 'playlist e video collegati alla crate nel foglio');
  await page.click('#pl');
  await page.waitForSelector('.modal .pl-rows');
  check(ytLog.filter((x) => x.startsWith('search:')).length === 3, 'la seconda volta niente ricerche: usa i video già scelti (le ricerche YouTube sono 100 al giorno)');
  check((await pick('Slow Jam')).sel.includes('Live At Wembley') && (await page.textContent('.modal .pl-rows')).includes('scelta salvata'), 'la scelta manuale viene riproposta');
  await page.click('.modal [data-a=cancel]');
  // cambiando titolo il link salvato si cancella e la playlist risulta da aggiornare
  await page.click('[data-tab=tunes]');
  await page.locator('.tune', { hasText: 'Slow Jam' }).click();
  await page.fill('.modal [data-k=titolo]', 'Slow Jam (Long Version)');
  await page.click('.modal [data-a=save]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  const ytCol = SS.getSheetByName('All Tunes').data[0].indexOf('youtube');
  check(SS.getSheetByName('All Tunes').data.find((r) => r[3].startsWith('Slow Jam'))[ytCol] === '', 'titolo cambiato: link YouTube salvato cancellato');

  console.log('Playlist tenuta in sincronia con la crate');
  ytPL.push({ id: 'manual1', videoId: 'vAggiuntoAmano' }); // un video aggiunto a mano su YouTube
  await page.click('[data-tab=crates]');
  await page.locator('.crates li', { hasText: 'Sabato Disco' }).click();
  await page.waitForSelector('#pl-st:not([hidden])');
  const stTxt = await page.textContent('#pl-st');
  check(stTxt.includes('−1') && stTxt.includes('1 senza video') && await page.locator('#pl.stale').count() === 1, `la crate segnala che la playlist è indietro: ${stTxt.replace(/\s+/g, ' ').trim()}`);
  await shot('15-playlist-da-aggiornare');
  await page.click('#pl');
  await page.waitForSelector('.modal .pl-rows');
  const sLog = ytLog.filter((x) => x.startsWith('search:'));
  check(sLog.length === 5 && sLog[3] === 'search:Sunshine Band Slow Jam (Long Version)' && sLog[4] === 'search:Slow Jam Sunshine Band The Groove', `cerca solo il pezzo senza video; la prima ricerca dà solo un mix di un'ora, la seconda (senza parentesi, artista completo) trova il pezzo: ${sLog.slice(3).join(' | ')}`);
  check((await page.textContent('#pl-go')) === 'Aggiorna playlist (3)' && !(await page.isVisible('#pl-name')), 'scheda di aggiornamento, senza nome da scegliere');
  const nBefore = ytLog.filter((x) => x.startsWith('playlist:')).length;
  await page.click('#pl-go');
  await page.waitForSelector('#pl-open');
  const res = await page.textContent('#pl-body');
  check(ytLog.filter((x) => x.startsWith('playlist:')).length === nBefore, 'nessuna playlist nuova: aggiorna quella collegata');
  check(ytNow() === 'v7slowjamxx,v4nightfeve,v2lovetrain', `playlist su YouTube = crate, in ordine di BPM (tolti la live e il video aggiunto a mano): ${ytNow()}`);
  check(res.includes('1 aggiunti') && res.includes('2 tolti'), `riepilogo: ${res.replace(/\s+/g, ' ').trim()}`);
  await page.click('.modal [data-a=cancel]');
  await page.waitForSelector('#pl-yt:not([hidden])');
  check((await page.textContent('#pl-st')) === 'sincronizzata' && await page.locator('#pl.stale').count() === 0, 'dopo l\'aggiornamento la crate è di nuovo sincronizzata');

  console.log('Ordine a mano');
  {
    const titles = () => page.$$eval('#list .tune .title', (e) => e.map((x) => x.textContent));
    const bpmOrder = await titles();
    check(await page.locator('#list .grip').count() === 3 && (await page.textContent('#list .sort')) === 'BPM' && await page.locator('#list .toolbar .btn').count() === 1, 'un solo bottone di ordinamento: BPM, con le maniglie già visibili');
    const sortBy = async (m) => { await page.click('#list .sort'); await page.click(`.modal.menu [data-m=${m}]`); };
    const saved = async (f) => { for (let i = 0; i < 60 && !f(); i++) await page.waitForTimeout(50); return f(); };
    await page.click('#list .sort');
    check((await page.$$eval('.modal.menu .menu-b', (e) => e.map((x) => x.textContent))).join() === 'BPM crescente,Manuale,Annulla', 'il bottone offre BPM crescente e Manuale');
    await shot('38-menu-ordinamento');
    await page.click('.modal.menu [data-m=mano]');
    await page.waitForSelector('#list .grip');
    const crSh = () => { const d = SS.getSheetByName('Crates').data; const r = d.find((x) => x[1] === 'Sabato Disco'); return { mode: r[d[0].indexOf('ordinamento')], ord: r[d[0].indexOf('ordine')], kept: r[d[0].indexOf('ordine_salvato')] || '' }; };
    check(await saved(() => crSh().mode === 'mano' && crSh().ord.split(',').length === 3) && JSON.stringify(await titles()) === JSON.stringify(bpmOrder), 'Manuale, la prima volta: si parte dall\'ordine per BPM, salvato nel foglio');
    check((await page.textContent('#list .sort')) === 'Manuale', 'il bottone dice Manuale');
    // trascino l'ultimo pezzo in cima dalla maniglia
    const from = await page.locator('#list .tune').nth(2).locator('.grip').boundingBox();
    const top = await page.locator('#list .tune').nth(0).boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, top.y + 4, { steps: 15 });
    await shot('30-trascina');
    await page.mouse.up();
    await page.waitForTimeout(500);
    const moved = await titles();
    check(JSON.stringify(moved) === JSON.stringify([bpmOrder[2], bpmOrder[0], bpmOrder[1]]), `trascinato in cima: ${moved.join(' | ')}`);
    check(!(await page.isVisible('.modal')), 'trascinare non apre la scheda del pezzo');
    await page.waitForFunction(() => true);
    await new Promise((r) => setTimeout(r, 300));
    const ids = await page.$$eval('#list .tune', (e) => e.map((x) => x.dataset.id));
    check(crSh().ord === ids.join(','), 'nuovo ordine salvato subito nel foglio, senza bottone Salva');
    check((await page.textContent('#pl-st')).includes('ordine cambiato'), 'la playlist segnala l\'ordine cambiato');
    await shot('31-ordine-a-mano');
    // la ricerca toglie le maniglie
    await page.fill('#list input[type=search]', 'love');
    check(await page.locator('#list .grip').count() === 0 && (await page.textContent('#list .count')).includes('togli ricerca'), 'con la ricerca attiva niente maniglie');
    await page.fill('#list input[type=search]', '');
    // ricaricando la pagina l'ordine resta
    await page.reload();
    await page.waitForSelector('#list .tune');
    check(JSON.stringify(await titles()) === JSON.stringify(moved), 'l\'ordine a mano resta dopo aver riaperto l\'app');
    // si torna ai BPM e poi di nuovo a Manuale: l'app ricorda l'ultimo ordine a mano
    await sortBy('bpm');
    check(await page.locator('#list .grip').count() === 3 && JSON.stringify(await titles()) === JSON.stringify(bpmOrder)
      && await saved(() => crSh().mode === '') && crSh().ord === ids.join(','), 'BPM crescente: le maniglie restano, l\'ordine a mano resta salvato');
    await sortBy('mano');
    check(JSON.stringify(await titles()) === JSON.stringify(moved), 'di nuovo Manuale: torna l\'ultimo ordine a mano');
    // rete lenta: sposto un pezzo e torno subito ai BPM prima che il server risponda; vince l'ultima scelta
    const slow = async (route) => { await new Promise((r) => setTimeout(r, 400)); await route.fallback(); };
    await page.route('**/exec', slow);
    const g2 = await page.locator('#list .tune').nth(0).locator('.grip').boundingBox();
    const low = await page.locator('#list .tune').nth(2).boundingBox();
    await page.mouse.move(g2.x + 8, g2.y + g2.height / 2);
    await page.mouse.down();
    await page.mouse.move(g2.x + 8, low.y + low.height - 4, { steps: 15 });
    await page.mouse.up();
    const last = await page.$$eval('#list .tune', (e) => e.map((x) => x.dataset.id));
    await page.waitForTimeout(450); // il click fantasma dopo il trascinamento viene scartato
    await sortBy('bpm');
    check(await saved(() => crSh().mode === '' && crSh().ord === last.join(',')) && last.join() !== ids.join(), 'rete lenta: spostamento e ritorno ai BPM salvati in ordine, nessuno perso');
    await page.waitForTimeout(500);
    check(crSh().mode === '', 'il salvataggio in ritardo non riporta la crate su Manuale');
    await page.unroute('**/exec', slow);

    // ordine salvato: lo salvo, torno ai BPM, trascino (diventa Manuale con un ordine nuovo), poi BPM e di nuovo Manuale
    const drag = async (a, b) => {
      const g = await page.locator('#list .tune').nth(a).locator('.grip').boundingBox();
      const t = await page.locator('#list .tune').nth(b).boundingBox();
      await page.mouse.move(g.x + 8, g.y + g.height / 2);
      await page.mouse.down();
      await page.mouse.move(g.x + 8, b > a ? t.y + t.height - 4 : t.y + 4, { steps: 15 });
      await page.mouse.up();
      await page.waitForTimeout(500);
    };
    await sortBy('mano');
    const keep = await titles();
    const keepIds = await page.$$eval('#list .tune', (e) => e.map((x) => x.dataset.id));
    await page.click('#list .sort');
    check((await page.$$eval('.modal.menu .menu-b .grow', (e) => e.map((x) => x.firstChild.textContent))).join() === "BPM crescente,Manuale,Salva quest'ordine", 'in Manuale il menu offre Salva quest\'ordine');
    await shot('39-salva-ordine');
    await page.click('.modal.menu [data-m=keep]');
    check(await saved(() => crSh().kept === keepIds.join(',')), 'ordine salvato nel foglio (colonna ordine_salvato)');
    await page.click('#list .sort');
    check(await page.locator('.modal.menu [data-m=keep]:disabled').count() === 1 && (await page.textContent('.modal.menu [data-m=keep]')).includes('Ordine salvato'), 'subito dopo: "Ordine salvato", niente da salvare');
    await page.click('.modal.menu [data-m=cancel]');
    await sortBy('bpm');
    check(JSON.stringify(await titles()) === JSON.stringify(bpmOrder), 'BPM crescente');
    await drag(0, 2);
    const fromBpm = [bpmOrder[1], bpmOrder[2], bpmOrder[0]];
    check(JSON.stringify(await titles()) === JSON.stringify(fromBpm) && (await page.textContent('#list .sort')) === 'Manuale'
      && await saved(() => crSh().mode === 'mano' && crSh().ord !== keepIds.join(',')) && crSh().kept === keepIds.join(','), `trascinando in BPM si passa a Manuale partendo dai BPM: ${(await titles()).join(' | ')}`);
    await page.click('#list .sort');
    check(await page.locator('.modal.menu [data-m=restore]').count() === 1, 'il menu offre Torna all\'ordine salvato');
    await page.click('.modal.menu [data-m=cancel]');
    await sortBy('bpm');
    await page.click('#list .sort');
    check((await page.textContent('.modal.menu [data-m=mano]')).includes('ordine salvato'), 'in BPM, Manuale dice che torna l\'ordine salvato');
    await page.click('.modal.menu [data-m=mano]');
    check(JSON.stringify(await titles()) === JSON.stringify(keep) && await saved(() => crSh().ord === keepIds.join(',')), 'di nuovo Manuale: torna l\'ordine salvato');
    await drag(0, 2);
    await sortBy('restore');
    check(JSON.stringify(await titles()) === JSON.stringify(keep), 'Torna all\'ordine salvato rimette quello salvato');
  }

  console.log('Modifica della crate dinamica dalla testata');
  {
    const n0 = await page.locator('#list .tune').count();
    check(/^\d+ · \d+ min\+? · Dinamica: disco$/.test(await page.textContent('#sub')) && (await page.textContent('#sub')).startsWith(n0 + ' · '), `sotto il titolo pezzi, tempo totale, tipo e regola: ${await page.textContent('#sub')}`);
    const tot = await page.evaluate(() => {
      const one = state.data.tunes.find((t) => tuneDur(t));
      return { one: one ? totDur([one]) : 'x', miss: one ? totDur([one, { disc_id: 'nessuno', posizione: 'Z9' }]) : 'x', none: totDur([{ disc_id: 'nessuno', posizione: 'Z9' }]), long: fmtTot(3900) };
    });
    check(/^\d+ min$/.test(tot.one) && tot.miss === tot.one + '+' && tot.none === '' && tot.long === '1h 05m', `tempo totale: pezzi senza durata danno "+", nessuna durata niente: ${JSON.stringify(tot)}`);
    await page.click('#edit');
    await page.waitForSelector('.modal #cgc');
    await page.click('.modal #cgc [data-g=funk]');
    const ruleOut = async () => (await page.textContent('.modal #cgr')).trim();
    check((await ruleOut()).startsWith('disco OR funk · '), `tocco un genere: si aggiunge alla regola (${await ruleOut()})`);
    await shot('33-modifica-crate');
    await page.click('.modal [data-a=ok]');
    await page.waitForFunction(() => !document.querySelector('.modal'));
    const tab = SS.getSheetByName('Crate · Sabato Disco');
    check((await page.textContent('#sub')).endsWith('Dinamica: disco OR funk') && tab.formulas.slice(-1)[0].includes('disco|funk'), 'regola salvata: la testata la mostra e la formula del tab si aggiorna');
    await page.click('#edit');
    await page.waitForSelector('.modal #cgc');
    // AND, poi NOT: regola, pezzi trovati, foglio e formula devono dire la stessa cosa
    const titles = () => page.$$eval('#list .tune .title', (e) => e.map((x) => x.textContent));
    const tuneGs = () => { const d = SS.getSheetByName('All Tunes').data; return d.slice(1).map((r) => ({ t: r[3], g: (r[5] + ',' + r[d[0].indexOf('tags')]).split(',').map((x) => x.trim()) })); };
    const expect = (f) => tuneGs().filter((x) => f(x.g)).map((x) => x.t).sort().join('|');
    const crRow2 = () => { const d = SS.getSheetByName('Crates').data; const r = d.find((x) => x[1] === 'Sabato Disco'); return [r[3], r[d[0].indexOf('operatore')]].join(' / '); };
    const save = async () => { await page.click('.modal [data-a=ok]'); await page.waitForFunction(() => !document.querySelector('.modal')); };
    const edit = async () => { await page.click('#edit'); await page.waitForSelector('.modal #cgc'); };
    await page.click('.modal [data-op=and]');
    check((await ruleOut()) === 'disco AND funk · 1 pezzo', `AND: ${await ruleOut()}`);
    await save();
    check((await titles()).sort().join('|') === expect((g) => g.includes('disco') && g.includes('funk')) && crRow2() === 'disco, funk / and', `disco AND funk: ${await titles()}`);
    check((tab.formulas.slice(-1)[0].match(/REGEXMATCH/g) || []).length === 2 && !tab.formulas.slice(-1)[0].includes('disco|funk'), 'AND nel foglio: una condizione per genere');
    await edit();
    await page.click('.modal #cgc [data-g=funk]');
    check((await ruleOut()).startsWith('disco AND NOT funk · 2 pezzi') && (await page.textContent('.modal #cgc .not')) === 'NOT funk', `secondo tocco = NOT: ${await ruleOut()}`);
    await shot('36-regola-not');
    await save();
    check((await titles()).sort().join('|') === expect((g) => g.includes('disco') && !g.includes('funk')) && crRow2() === 'disco, !funk / and', `disco AND NOT funk: ${await titles()}`);
    check(/,NOT\(REGEXMATCH\(.*",\(funk\),"\)\),7|,NOT\(REGEXMATCH\(.*,\(funk\),"\)\)\),7/.test(tab.formulas.slice(-1)[0]), 'NOT nel foglio: ' + tab.formulas.slice(-1)[0]);
    await edit();
    await page.click('.modal [data-op=or]');
    await page.click('.modal #cgc [data-g=soul]');
    check((await ruleOut()).startsWith('(disco OR soul) AND NOT funk · '), `con OR gli esclusi restano fuori: ${await ruleOut()}`);
    // solo NOT: tutto tranne quel genere, senza le righe vuote del foglio
    await page.click('.modal #cgc [data-g=soul]'); await page.click('.modal #cgc [data-g=soul]');
    await page.click('.modal #cgc [data-g=disco]'); await page.click('.modal #cgc [data-g=disco]');
    check((await ruleOut()).startsWith('NOT funk · '), `solo NOT: ${await ruleOut()}`);
    await save();
    check((await titles()).sort().join('|') === expect((g) => !g.includes('funk')) && tab.formulas.slice(-1)[0].includes("'All Tunes'!A2:A<>\"\""), `NOT funk: ${await titles()}`);
    // un genere scritto a mano diventa un chip con la virgola; poi si torna alla regola di partenza
    await edit();
    await page.click('.modal #cgc [data-g=funk]');
    await page.locator('.modal #cg').pressSequentially('nuovo genere, dis');
    check((await ruleOut()).startsWith('nuovo genere OR dis · ') && (await page.inputValue('.modal #cg')).trim() === 'dis', 'genere scritto a mano: con la virgola entra nella regola');
    check((await page.$$eval('.modal #cgc .chip', (e) => e.map((x) => x.textContent))).join() === 'disco,italo disco', 'scrivendo restano solo i generi che contengono il testo');
    await page.click('.modal #cgc [data-g=disco]');
    check((await ruleOut()).startsWith('nuovo genere OR disco · ') && await page.inputValue('.modal #cg') === '', `genere trovato e toccato: entra nella regola (${await ruleOut()})`);
    await page.click('.modal #cgc [data-g="nuovo genere"]'); await page.click('.modal #cgc [data-g="nuovo genere"]');
    await save();
    check(await page.locator('#list .tune').count() === n0 && (await page.textContent('#sub')).endsWith('Dinamica: disco') && crRow2() === 'disco / ', 'tolto il genere: la crate torna com\'era');
  }
  // un video che la ricerca non trova: si incolla il link
  await page.click('#pl');
  await page.waitForSelector('.modal .pl-rows');
  const sjRow = page.locator('.modal .pl-rows li', { hasText: 'Slow Jam' });
  await sjRow.locator('select').selectOption('-2');
  await sjRow.locator('.pl-paste input').fill('https://www.youtube.com/watch?v=v9nightfeve&t=10s');
  await sjRow.locator('[data-paste]').click();
  await page.waitForFunction(() => !document.querySelector('.pl-paste'));
  const pasted = await pick('Slow Jam');
  check(pasted.sel.startsWith('DJ Ospite - Night Fever (Dub) [vinyl rip]') && (await sjRow.textContent()).includes('scelto da te'), `link incollato a mano: il video diventa la scelta del pezzo (${pasted.sel})`);
  await shot('16-link-incollato');
  await page.click('.modal [data-a=cancel]');
  {
    const before = ytLog.length;
    const cid = crRow[0];
    // sposto i video su YouTube: l'aggiornamento rimette l'ordine della crate
    ytPL.reverse();
    const r = call(ctx, KEY, 'ytPlaylist', { crate_id: cid, ids: ['v7slowjamxx', 'v4nightfeve', 'v2lovetrain'] });
    check(r.ok && ytNow() === 'v7slowjamxx,v4nightfeve,v2lovetrain' && r.result.moved >= 1 && r.result.added === 0 && r.result.removed === 0, `ordine ripristinato spostando i video (${ytLog.slice(before).join(' ')})`);
    ytPL.gone = true; // playlist cancellata su YouTube
    const r2 = call(ctx, KEY, 'ytPlaylist', { crate_id: cid, title: 'Sabato Disco', ids: ['v4nightfeve'] });
    check(r2.ok && r2.result.created && r2.result.url.endsWith('PLtest' + (ytPL.n - 1)) && ytNow() === 'v4nightfeve', 'playlist cancellata su YouTube: ne crea una nuova e la collega alla crate');
    check(SS.getSheetByName('Crates').data.find((x) => x[0] === cid)[5] === r2.result.url, 'nuovo link salvato nella crate');
  }
  {
    const { ctx: c3 } = makeBackend({ sheets: [] }, { APP_KEY: 'k' }, false);
    c3.setup();
    const r = call(c3, 'k', 'ytSearch', { queries: ['x'] });
    check(!r.ok && r.error.includes('YouTube Data API v3'), 'senza il servizio YouTube nello script: messaggio che spiega cosa fare');
  }

  console.log('Swipe a sinistra = elimina');
  {
    const tunesN = () => SS.getSheetByName('All Tunes').data.length - 1;
    await page.click('[data-tab=crates]');
    await page.locator('.crates li', { hasText: 'Tutto' }).click();
    await page.waitForSelector('#list .tune');
    await swipeLeft(rowOf('Love Train'), 40);
    check(crateOf('Tutto').length === 3 && !(await page.isVisible('.modal')), 'uno swipe corto non fa nulla');
    await swipeLeft(rowOf('Love Train'));
    await page.waitForFunction(() => document.querySelectorAll('#list .tune').length === 2);
    check(lastDialogs.slice(-1)[0].includes('Togliere') && lastDialogs.slice(-1)[0].includes('Resta in All Tunes'), 'in una crate manuale lo swipe chiede conferma per togliere il pezzo dalla crate');
    check(crateOf('Tutto').length === 2 && tunesN() === 3, 'pezzo tolto dalla crate ma ancora in All Tunes');
    await menu('Night Fever', 'Seleziona');
    await page.waitForSelector('[data-sa=del]');
    await rowOf('Slow Jam').locator('.title').click();
    check((await page.textContent('[data-sa=del]')) === 'Togli dalla crate (2)', 'in una crate la selezione offre "Togli dalla crate"');
    await page.click('[data-sa=del]');
    await page.waitForFunction(() => !document.querySelector('#list .tune'));
    check(crateOf('Tutto').length === 0 && tunesN() === 3, 'più pezzi tolti dalla crate in un colpo');

    await page.click('[data-tab=crates]');
    await page.waitForSelector('.crates li');
    await longPress(page.locator('.crates li', { hasText: 'Tutto' }));
    await page.waitForSelector('#sel-del');
    check(await page.evaluate(() => location.hash) === '#crates', 'pressione lunga su una crate: selezione, non apertura');
    await page.locator('.crates li', { hasText: 'Peak time' }).click();
    check((await page.textContent('#sel-del')) === 'Elimina (2)', 'selezione multipla delle crate');
    await shot('17-selezione-crate');
    await page.click('#sel-del');
    await page.waitForFunction(() => document.querySelectorAll('.crates li').length === 1);
    check(!SS.getSheetByName('Crates').data.some((r) => r[1] === 'Tutto' || r[1] === 'Peak time') && tunesN() === 3, 'crate selezionate eliminate, i pezzi restano');

    await page.click('[data-tab=tunes]');
    await page.waitForSelector('#list .tune');
    dismissNext = true;
    await swipeLeft(rowOf('Slow Jam'));
    await page.waitForTimeout(200);
    check(tunesN() === 3 && await rowOf('Slow Jam').count() === 1, 'swipe con "Annulla" nella conferma: il pezzo resta');
    await swipeLeft(rowOf('Slow Jam'));
    await page.waitForFunction(() => document.querySelectorAll('#list .tune').length === 2);
    check(tunesN() === 2 && lastDialogs.slice(-1)[0].includes('Eliminare “Slow Jam'), 'in All Tunes lo swipe elimina il pezzo, dopo conferma');
    await menu('Love Train', 'Seleziona');
    await page.waitForSelector('[data-sa=del]');
    await page.click('#sel-all');
    await page.click('[data-sa=del]');
    await page.waitForFunction(() => !document.querySelector('#list .tune'));
    check(tunesN() === 0 && lastDialogs.slice(-1)[0].includes('Eliminare 2 pezzi'), 'selezione multipla → Elimina: pezzi eliminati da All Tunes');
  }

  console.log('Aggiungi disco partendo da una crate');
  {
    const tunesN = () => SS.getSheetByName('All Tunes').data.length - 1;
    const scanFrom = async () => {
      await page.click('#fab');
      // in una crate manuale il + chiede se aggiungere un disco o scegliere pezzi già in collezione
      await page.waitForFunction(() => location.hash === '#scan' || document.querySelector('.modal.menu'));
      if (await page.isVisible('.modal.menu')) await page.click('.modal.menu [data-m=disc]');
      await page.waitForFunction(() => location.hash === '#scan');
      await page.waitForSelector('.crate-ctx');
      await page.click('[data-m=barcode]');
      await page.fill('#sv', '5099749442726');
      await page.click('#sf button');
      await page.waitForSelector('.tracks');
    };
    const newCrate = async (nome, regola) => {
      await page.click('[data-tab=crates]');
      await page.click('#new');
      await page.fill('#cn', nome);
      if (regola) await page.fill('#cg', regola); else await page.click('[data-t=manuale]');
      await page.click('[data-a=ok]');
      await page.waitForSelector('#fab:not([hidden])');
    };
    await page.click('[data-tab=tunes]');
    check(await page.isVisible('#fab'), 'il + flottante c\'è in All Tunes');
    await page.click('#fab');
    await page.waitForSelector('#sv');
    check(!(await page.isVisible('#fab')) && !(await page.isVisible('.crate-ctx')), 'dal + di All Tunes: aggiunta normale, solo in All Tunes (e il + sparisce nella procedura)');
    await page.click('[data-tab=crates]');
    await page.waitForSelector('.crates li');
    check(await page.isVisible('#fab'), 'il + flottante c\'è anche nell\'elenco delle crate');
    await newCrate('Venerdì');
    await shot('19-crate-fab');
    await scanFrom();
    check((await page.textContent('.crate-ctx')).includes('Venerdì'), 'partendo da una crate, "Aggiungi disco" dice in quale crate finiranno i pezzi');
    await page.locator('.tracks li').nth(0).click();
    await page.locator('.tracks li').nth(1).click();
    await page.click('#next');
    await page.waitForSelector('.review');
    check((await page.textContent('#save')) === 'Salva in All Tunes e in “Venerdì” (2)', 'il bottone dice che salva anche nella crate');
    await shot('18-disco-da-crate');
    await page.click('#save');
    await page.waitForFunction(() => location.hash.startsWith('#crate/'));
    await page.waitForSelector('#list .tune');
    check(tunesN() === 2 && JSON.stringify(crateOf('Venerdì')) === '["Love Train (Extended Mix)","Night Fever Dub"]', 'pezzi salvati in All Tunes e nella crate manuale, poi si torna alla crate');
    check(await page.locator('#list .tune').count() === 2, 'la crate mostra i pezzi appena aggiunti');

    await newCrate('Domenica');
    await scanFrom();
    const b0 = await page.textContent('.tracks li:nth-child(1) .badge');
    check(b0.includes('va solo nella crate') && !(await page.isDisabled('.tracks li:nth-child(1) input')), 'un pezzo già in All Tunes si può mettere nella crate da cui si è partiti');
    await page.locator('.tracks li').nth(0).click();
    await page.click('#next');
    await page.waitForFunction(() => location.hash.startsWith('#crate/'));
    await page.waitForSelector('#list .tune');
    check(tunesN() === 2 && JSON.stringify(crateOf('Domenica')) === '["Love Train (Extended Mix)"]', 'solo pezzi già in All Tunes: vanno nella crate senza rifare la scheda, nessun doppione');
    await page.click('[data-tab=crates]');
    await page.locator('.crates li', { hasText: 'Venerdì' }).click();
    await scanFrom();
    check((await page.textContent('.tracks li:nth-child(1) .badge')).includes('già in questa crate') && await page.isDisabled('.tracks li:nth-child(1) input'), 'un pezzo già nella crate non si può scegliere');
    await page.click('#ctx-x');
    check(!(await page.isVisible('.crate-ctx')) && (await page.textContent('.tracks li:nth-child(1) .badge')).includes('già in All Tunes') && await page.isDisabled('.tracks li:nth-child(1) input'), '✕ toglie la crate: si torna all\'aggiunta normale');

    await newCrate('House', 'house');
    await scanFrom();
    check((await page.textContent('.crate-ctx')).includes('house'), 'crate dinamica: avvisa che aggiunge il genere della crate');
    await page.locator('.tracks li').nth(3).click();
    await page.click('#next');
    await page.waitForSelector('.review');
    check((await page.inputValue('.card[data-i="0"] [data-k=generi]')) === 'disco, funk, house', 'crate dinamica: il genere della crate è già nei generi del pezzo');
    await page.click('#save');
    await page.waitForFunction(() => location.hash.startsWith('#crate/'));
    await page.waitForSelector('#list .tune');
    check(tunesN() === 3 && (await page.textContent('#list .tune .title')) === 'Slow Jam', 'pezzo salvato in All Tunes e presente nella crate dinamica');
  }

  check(errors.length === 0, 'nessun errore JavaScript' + (errors.length ? ': ' + errors.join(' | ') : ''));
  check(!fetchLog.some((u) => u.includes('/track/999')), 'Deezer: un risultato di ricerca con titolo diverso non viene usato');
  console.log('Tab del foglio:', book.sheets.map((s) => s.name).join(', '));
  await browser.close();
  server.close();
  console.log(fails.length ? `\n${fails.length} CONTROLLI FALLITI` : '\nTUTTI I CONTROLLI OK');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
