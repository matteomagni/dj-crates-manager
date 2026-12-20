// Test end-to-end: Code.gs reale con servizi Google, Discogs, Deezer, Spotify e YouTube simulati + web app in Chromium (Pixel 7).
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
    throw new Error('host non previsto ' + url);
  },
};
// YouTube Data API (servizio avanzato di Apps Script) simulata
const ytLog = [];
const ytVideos = {
  v1lovetrain: { t: 'Sunshine Band - Love Train (Official Video)', ch: 'SunshineBandVEVO', d: 'PT3M45S' },
  v2lovetrain: { t: 'Love Train (Extended Mix)', ch: 'Sunshine Band - Topic', d: 'PT7M11S' },
  v3lovetrain: { t: 'Love Train - Sunshine Band | Karaoke Version', ch: 'KaraokeWorld', d: 'PT3M40S' },
  v4nightfeve: { t: 'Night Fever (Dub)', ch: 'DJ Ospite - Topic', d: 'PT6M02S' },
  v5nightfeve: { t: 'DJ Ospite - Night Fever (Radio Edit)', ch: 'DJ Ospite', d: 'PT3M20S' },
  v6slowjamxx: { t: 'Disco Classics 1979 Full Album Mix', ch: 'Mixes', d: 'PT58M00S' },
};
const YouTube = {
  Search: { list(part, o) {
    ytLog.push('search:' + o.q);
    const q = o.q.toLowerCase();
    const ids = q.includes('love train') ? ['v1lovetrain', 'v2lovetrain', 'v3lovetrain'] : q.includes('night fever') ? ['v5nightfeve', 'v4nightfeve'] : ['v6slowjamxx'];
    return { items: ids.map((id) => ({ id: { videoId: id } })) };
  } },
  Videos: { list(part, o) {
    ytLog.push('videos:' + o.id);
    return { items: o.id.split(',').filter((id) => ytVideos[id]).map((id) => ({ id, snippet: { title: ytVideos[id].t, channelTitle: ytVideos[id].ch, publishedAt: '2015-01-01T00:00:00Z' }, contentDetails: { duration: ytVideos[id].d } })) };
  } },
  Playlists: { insert(r) { ytLog.push('playlist:' + r.snippet.title + ':' + r.status.privacyStatus); return { id: 'PLtest' }; } },
  PlaylistItems: { insert(r) { ytLog.push('item:' + r.snippet.resourceId.videoId); return {}; } },
  Channels: { list() { return { items: [{ id: 'me' }] }; } },
};
/** Carica il vero Code.gs sopra un foglio simulato. */
function makeBackend(book, props, withYouTube = true) {
  const SS = makeSS(book);
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => SS, openById: () => SS },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: { getUuid: () => require('crypto').randomUUID() },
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
    mk('All Tunes', [OLD, ['t1', 'dg1', 'A1', 'Vecchio pezzo', 'Artista', 'Disco', 120, 'X – Y', '2026-12-01']]),
    mk('Crates', [['crate_id', 'nome', 'tipo', 'regola', 'tab'], ['c1', 'Old', 'dinamica', 'Disco', 'Crate · Old']]),
    mk('Crate manuali', [['crate_id', 'track_id']]),
    mk('Crate · Old', [OLD, ["=IFERROR(SORT(FILTER('All Tunes'!A2:I,TRUE),7,TRUE),\"Nessun pezzo\")"]]),
  ] };
  const { ctx: c2, SS: ss2 } = makeBackend(oldBook, { SHEET_ID: 'x', APP_KEY: 'k' });
  const r = call(c2, 'k', 'all');
  const tun = ss2.getSheetByName('All Tunes').data;
  check(r.ok && JSON.stringify(tun[0].slice(9)) === '["in","out","spotify","youtube"]', 'colonne IN, OUT, spotify, youtube aggiunte in fondo ad All Tunes');
  check(tun[1][3] === 'Vecchio pezzo' && tun[1][6] === 120, 'i pezzi esistenti restano intatti');
  check(tun[1][5] === 'disco' && ss2.getSheetByName('Crates').data[1][3] === 'disco', 'generi esistenti convertiti in minuscolo (pezzi e regole delle crate)');
  const f = ss2.getSheetByName('Crate · Old').formulas.slice(-1)[0] || '';
  check(f.includes("'All Tunes'!A2:M") && ss2.getSheetByName('Crate · Old').data[0].length === 13, 'formule dei tab crate aggiornate alle nuove colonne');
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
  page.on('dialog', (d) => d.accept());
  await page.route('https://script.google.com/**', (route) => {
    const out = ctx.doPost({ postData: { contents: route.request().postData() } });
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: out.text });
  });
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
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
  await page.click('#save');
  await page.waitForFunction(() => location.hash === '#tunes');
  await page.waitForSelector('.tune');
  const gs = SS.getSheetByName('All Tunes').data.map((r) => r[5]);
  check(gs.includes('funk') && gs.includes('soul, italo disco') && !gs.some((g) => /[A-Z]/.test(g.replace('generi', ''))), `generi scritti con maiuscole salvati in minuscolo: ${gs.slice(1).join(' / ')}`);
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
  check(!!tab && tab.formulas[0].includes('REGEXMATCH') && tab.formulas[0].includes(',(disco),') && tab.formulas[0].includes(',7,TRUE') && tab.formulas[0].includes("'All Tunes'!A2:M"), 'tab della crate creato con formula ordinata per BPM');
  console.log('    formula:', tab && tab.formulas[0]);
  await shot('6-crate-dinamica');
  // modifico un genere: la crate dinamica si aggiorna
  await page.click('[data-tab=tunes]');
  await page.locator('.tune', { hasText: 'Slow Jam' }).click();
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
  await page.waitForSelector('#add');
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
  await page.locator('#list .tune', { hasText: 'Slow Jam' }).locator('[data-act=rm]').click();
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
  const rowBtn = (t) => page.locator('#list .tune').filter({ has: page.locator('.title', { hasText: t }) }).locator('[data-act=crate]');
  await page.click('[data-tab=tunes]');
  await rowBtn('Love Train').click();
  await page.waitForSelector('.modal #nc');
  await page.fill('.modal #nc', 'Peak time');
  await shot('10-aggiungi-a-crate');
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(JSON.stringify(crateOf('Peak time')) === '["Love Train (Extended Mix)"]', 'nuova crate creata dal "+" di un pezzo, con dentro il pezzo');
  check((await rowBtn('Love Train').textContent()) === '✓1', 'il bottone mostra in quante crate è il pezzo');
  await rowBtn('Slow Jam').click();
  await page.locator('.modal .pick-c label', { hasText: 'Peak time' }).click();
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(crateOf('Peak time').length === 2, 'pezzo aggiunto a una crate esistente');
  await rowBtn('Love Train').click();
  await page.locator('.modal .pick-c label', { hasText: 'Peak time' }).click();
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(JSON.stringify(crateOf('Peak time')) === '["Slow Jam"]', 'togliendo la spunta il pezzo esce dalla crate');

  console.log('Selezione multipla');
  await page.click('#sel-on');
  await page.click('#sel-all');
  check((await page.textContent('#sel-add')) === 'Aggiungi a crate (3)', '"Tutti" seleziona tutti i pezzi visibili');
  await page.locator('#list .tune .title', { hasText: 'Night Fever' }).click();
  check((await page.textContent('#sel-add')) === 'Aggiungi a crate (2)', 'toccando un pezzo lo si toglie dalla selezione');
  await page.locator('#list .tune .title', { hasText: 'Night Fever' }).click();
  await shot('11-selezione-multipla');
  await page.click('#sel-add');
  await page.waitForSelector('.modal .pick-c');
  check((await page.locator('.modal .pick-c li', { hasText: 'Peak time' }).textContent()).includes('1 già dentro'), 'la scheda dice quanti pezzi sono già nella crate');
  await page.locator('.modal .pick-c label', { hasText: 'Peak time' }).click();
  await page.fill('.modal #nc', 'Tutto');
  await page.click('.modal [data-a=ok]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  check(crateOf('Peak time').length === 3 && crateOf('Tutto').length === 3, 'più pezzi aggiunti in un colpo a una crate esistente e a una nuova');
  check(SS.getSheetByName('Crate manuali').data.length === 7, 'nessun doppione nelle crate manuali');
  check(!(await page.isVisible('#sel-add')), 'dopo il salvataggio la selezione multipla si chiude');

  console.log('Playlist su Spotify');
  const spLog = [];
  let spItems = null;
  await page.route('https://accounts.spotify.com/**', (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/authorize') {
      spLog.push('authorize:' + u.searchParams.get('client_id') + ':' + u.searchParams.get('code_challenge_method') + ':' + u.searchParams.get('redirect_uri'));
      return route.fulfill({ status: 302, headers: { Location: `${u.searchParams.get('redirect_uri')}?code=CODE1&state=${u.searchParams.get('state')}` } });
    }
    const body = new URLSearchParams(route.request().postData());
    spLog.push('token:' + body.get('grant_type') + ':' + (body.get('code_verifier') || '').length);
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ access_token: 'AT', refresh_token: 'RT', expires_in: 3600 }) });
  });
  const spT = (id, name, ms, artist = 'Sunshine Band', year = '1979') => ({ id: id.padEnd(22, 'x'), uri: 'spotify:track:' + id.padEnd(22, 'x'), name, duration_ms: ms, artists: [{ name: artist }], album: { name: 'Album', release_date: year + '-01-01' }, external_urls: { spotify: 'https://open.spotify.com/track/' + id.padEnd(22, 'x') } });
  await page.route('https://api.spotify.com/**', (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const ok = (o) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    if (req.headers().authorization !== 'Bearer AT') return route.fulfill({ status: 401, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
    if (u.pathname === '/v1/search') {
      const q = u.searchParams.get('q').toLowerCase();
      spLog.push('search:' + q);
      if (q.includes('love train')) return ok({ tracks: { items: [spT('radio', 'Love Train - Radio Edit', 210000), spT('live', 'Love Train - Live', 450000), spT('extended', 'Love Train - Extended Mix', 431000), spT('karaoke', 'Love Train (Karaoke Version)', 200000, 'Karaoke Stars')] } });
      if (q.includes('night fever')) return ok({ tracks: { items: [spT('single', 'Night Fever', 215000, 'DJ Ospite'), spT('dub', 'Night Fever - Dub Version', 360000, 'DJ Ospite')] } });
      return ok({ tracks: { items: [spT('other', 'Completely Different', 200000, 'Someone'), spT('seven', 'Slow Jam - 7" Version', 190000), spT('slowlive', 'Slow Jam - Live At Wembley', 300000)] } });
    }
    if (u.pathname === '/v1/me/playlists' && req.method() === 'POST') { spLog.push('create:' + JSON.parse(req.postData()).name + ':' + JSON.parse(req.postData()).public); return ok({ id: 'PL1', external_urls: { spotify: 'https://open.spotify.com/playlist/PL1' } }); }
    if (u.pathname === '/v1/playlists/PL1/items') { spItems = JSON.parse(req.postData()).uris; return ok({ snapshot_id: 's' }); }
    route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
  });
  await page.click('[data-tab=settings]');
  await page.fill('#sid', 'spclient123');
  await page.click('#save');
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Collegato'));
  await page.click('[data-tab=crates]');
  await page.locator('.crates li', { hasText: 'Sabato Disco' }).click();
  await page.waitForSelector('#pl');
  const crateHash = await page.evaluate(() => location.hash);
  await shot('12-crate-playlist');
  await page.click('#pl');
  await page.click('.modal [data-svc=spotify]');
  await page.waitForSelector('.modal .pl-rows');
  check(spLog[0] === 'authorize:spclient123:S256:http://localhost:8765/' && spLog[1] === 'token:authorization_code:64', 'accesso a Spotify con PKCE (nessun segreto nella web app)');
  check(await page.evaluate(() => location.hash) === crateHash && !(await page.evaluate(() => location.search)), 'dopo l\'accesso torna sulla crate, senza il codice nell\'indirizzo');
  const pick = async (t) => {
    const li = page.locator('.modal .pl-rows li', { hasText: t });
    return { sel: await li.locator('select').evaluate((s) => s.options[s.selectedIndex].text), warn: await li.evaluate((x) => x.classList.contains('warn')) };
  };
  const lt = await pick('Love Train');
  const nf = await pick('Night Fever');
  const sj = await pick('Slow Jam');
  check(lt.sel.startsWith('Love Train - Extended Mix') && lt.sel.includes('★') && !lt.warn, `Love Train (Extended Mix, 7:12 sul disco) → ${lt.sel}`);
  check(nf.sel.startsWith('Night Fever - Dub Version'), `Night Fever (Dub) → la versione dub, non il singolo: ${nf.sel}`);
  check(sj.sel.startsWith('Slow Jam - 7" Version') && sj.warn, `Slow Jam: la versione 7" va bene (meglio della live), ma durata diversa dal disco → da controllare (${sj.sel})`);
  check((await page.textContent('#pl-go')) === 'Crea playlist su Spotify (3)', 'bottone con il numero di pezzi');
  await shot('13-playlist-revisione');
  await page.fill('#pl-name', 'Sabato 21/12');
  await page.click('#pl-go');
  await page.waitForSelector('#pl-open');
  check(spLog.includes('create:Sabato 21/12:false'), 'playlist privata creata con il nome scelto');
  check(JSON.stringify(spItems) === JSON.stringify(['spotify:track:' + 'seven'.padEnd(22, 'x'), 'spotify:track:' + 'dub'.padEnd(22, 'x'), 'spotify:track:' + 'extended'.padEnd(22, 'x')]), 'brani aggiunti nell\'ordine della crate (BPM crescente)');
  check((await page.getAttribute('#pl-open', 'href')) === 'https://open.spotify.com/playlist/PL1', 'link alla playlist');
  await shot('14-playlist-creata');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('cd.data')).tunes.some((t) => t.spotify));
  const tunesNow = SS.getSheetByName('All Tunes').data;
  const spCol = tunesNow[0].indexOf('spotify');
  check(tunesNow.find((r) => r[3].startsWith('Love Train'))[spCol] === 'https://open.spotify.com/track/' + 'extended'.padEnd(22, 'x'), 'versione scelta salvata nel foglio (colonna spotify)');
  await page.click('.modal [data-a=cancel]');

  console.log('Playlist su YouTube');
  await page.click('#pl');
  await page.click('.modal [data-svc=youtube]');
  await page.waitForSelector('.modal .pl-rows');
  const ylt = await pick('Love Train');
  const ynf = await pick('Night Fever');
  const ysj = await pick('Slow Jam');
  check(ylt.sel.startsWith('Love Train (Extended Mix)'), `YouTube Love Train → ${ylt.sel}`);
  check(ynf.sel.startsWith('Night Fever (Dub)'), `YouTube Night Fever → ${ynf.sel}`);
  check(ysj.sel.includes('non mettere'), 'YouTube: un mix di un\'ora non passa per Slow Jam');
  check(ytLog.filter((x) => x.startsWith('search:')).length === 3, 'una ricerca YouTube per pezzo');
  // scelgo a mano un video per Slow Jam
  await page.locator('.modal .pl-rows li', { hasText: 'Slow Jam' }).locator('select').selectOption('0');
  check((await page.textContent('#pl-go')) === 'Crea playlist su YouTube (3)', 'scelta manuale di una versione');
  await page.click('#pl-go');
  await page.waitForSelector('#pl-open');
  check(ytLog.includes('playlist:Sabato Disco:private') && JSON.stringify(ytLog.filter((x) => x.startsWith('item:'))) === '["item:v6slowjamxx","item:v4nightfeve","item:v2lovetrain"]', 'playlist YouTube privata con i video nell\'ordine della crate');
  check((await page.getAttribute('#pl-open', 'href')) === 'https://www.youtube.com/playlist?list=PLtest', 'link alla playlist YouTube');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('cd.data')).tunes.filter((t) => t.youtube).length === 3);
  await page.click('.modal [data-a=cancel]');
  await page.click('#pl');
  await page.click('.modal [data-svc=youtube]');
  await page.waitForSelector('.modal .pl-rows');
  check(ytLog.filter((x) => x.startsWith('search:')).length === 3, 'la seconda volta niente ricerche: usa i video già scelti (le ricerche YouTube sono 100 al giorno)');
  check((await pick('Slow Jam')).sel.startsWith('Disco Classics') && (await page.textContent('.modal .pl-rows')).includes('scelta salvata'), 'la scelta manuale viene riproposta');
  await page.click('.modal [data-a=cancel]');
  // cambiando titolo il link salvato si cancella
  await page.click('[data-tab=tunes]');
  await page.locator('.tune', { hasText: 'Slow Jam' }).click();
  await page.fill('.modal [data-k=titolo]', 'Slow Jam (Long Version)');
  await page.click('.modal [data-a=save]');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  const ytCol = SS.getSheetByName('All Tunes').data[0].indexOf('youtube');
  check(SS.getSheetByName('All Tunes').data.find((r) => r[3].startsWith('Slow Jam'))[ytCol] === '', 'titolo cambiato: link YouTube salvato cancellato');
  {
    const { ctx: c3 } = makeBackend({ sheets: [] }, { APP_KEY: 'k' }, false);
    c3.setup();
    const r = call(c3, 'k', 'ytSearch', { queries: ['x'] });
    check(!r.ok && r.error.includes('YouTube Data API v3'), 'senza il servizio YouTube nello script: messaggio che spiega cosa fare');
  }

  check(errors.length === 0, 'nessun errore JavaScript' + (errors.length ? ': ' + errors.join(' | ') : ''));
  check(!fetchLog.some((u) => u.includes('/track/999')), 'Deezer: un risultato di ricerca con titolo diverso non viene usato');
  console.log('Tab del foglio:', book.sheets.map((s) => s.name).join(', '));
  await browser.close();
  server.close();
  console.log(fails.length ? `\n${fails.length} CONTROLLI FALLITI` : '\nTUTTI I CONTROLLI OK');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
