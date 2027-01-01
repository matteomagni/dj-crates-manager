/**
 * DJ Crates Manager – backend su Google Apps Script.
 *
 * Il foglio Google è il database. Questo script:
 *  - legge e scrive i tab Dischi, All Tunes, Crates, Crate manuali;
 *  - crea un tab per ogni crate, con una formula che si aggiorna da sola;
 *  - fa da intermediario verso Discogs (metadati), Deezer (BPM), LRCLIB e lyrics.ovh (testi),
 *    così il token Discogs non finisce mai nel codice della web app;
 *  - cerca i video e crea le playlist su YouTube, con il tuo account Google
 *    (serve il servizio avanzato "YouTube Data API v3", vedi README).
 *
 * Proprietà dello script (Impostazioni progetto > Proprietà script):
 *  - DISCOGS_TOKEN  il tuo token personale Discogs (da inserire a mano)
 *  - APP_KEY        chiave condivisa con la web app (la genera setup())
 *  - SHEET_ID       id del foglio (lo salva setup())
 *  - ANTHROPIC_API_KEY  facoltativa: se c'è, i testi dei pezzi li valuta Claude
 *                   invece dell'elenco di parole (vedi README, "Testi")
 */

var SHEETS = {
  discs: {
    name: 'Dischi',
    headers: ['disc_id', 'discogs_id', 'barcode', 'artista', 'titolo', 'etichetta', 'catno',
              'anno', 'copertina', 'stili', 'tracklist_json', 'aggiunto'],
  },
  tunes: {
    name: 'All Tunes',
    // nuove colonne sempre in fondo: il BPM deve restare in G (7ª colonna) per le formule delle crate
    headers: ['track_id', 'disc_id', 'posizione', 'titolo', 'artista', 'generi', 'bpm', 'disco', 'aggiunto', 'in', 'out', 'youtube', 'avvisi', 'testo', 'tags'],
  },
  crates: {
    name: 'Crates',
    // ordinamento: 'mano' se i pezzi seguono l'ordine scelto a mano, vuoto = per BPM
    // ordine: track_id separati da virgola, nell'ordine scelto a mano (resta salvato anche tornando ai BPM)
    // ordine_salvato: l'ordine a mano salvato con "Salva quest'ordine", che torna scegliendo Manuale
    // regola: generi/tag separati da virgola, con ! davanti a quelli esclusi (NOT), es. "soul, !funk"
    // operatore: 'and' = servono tutti i generi, vuoto = ne basta uno (OR); gli esclusi valgono sempre
    headers: ['crate_id', 'nome', 'tipo', 'regola', 'tab', 'youtube_playlist', 'youtube_videos', 'ordinamento', 'ordine', 'operatore', 'ordine_salvato'],
  },
  manual: {
    name: 'Crate manuali',
    headers: ['crate_id', 'track_id'],
  },
  words: {
    name: 'Parole',
    headers: ['categoria', 'parola'],
  },
};

var EDITABLE = ['titolo', 'artista', 'generi', 'in', 'out', 'avvisi', 'testo', 'tags'];

// ---------------------------------------------------------------- setup

/** Da eseguire una volta dall'editor: crea i tab e genera la APP_KEY. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());
  if (!props.getProperty('APP_KEY')) {
    props.setProperty('APP_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 20));
  }
  Object.keys(SHEETS).forEach(function (k) { table_(k); });
  ['Foglio1', 'Sheet1', 'Foglio 1'].forEach(function (n) {
    var s = ss.getSheetByName(n);
    if (s && ss.getSheets().length > 1 && s.getLastRow() === 0) ss.deleteSheet(s);
  });
  Logger.log('APP_KEY da copiare nella web app: ' + props.getProperty('APP_KEY'));
  if (!props.getProperty('DISCOGS_TOKEN')) {
    Logger.log('ATTENZIONE: aggiungi DISCOGS_TOKEN nelle proprietà dello script.');
  }
}

/** Da eseguire una volta dall'editor dopo aver attivato il servizio YouTube: chiede il permesso. */
function autorizzaYouTube() {
  youtube_().Channels.list('id', { mine: true });
  Logger.log('YouTube collegato: ora crea una nuova versione del deployment.');
}

/** Ricrea le formule di tutti i tab delle crate (se le hai rotte a mano). */
function rebuildCrateTabs() {
  rows_('crates').forEach(buildCrateTab_);
}

// ---------------------------------------------------------------- HTTP

function doGet() {
  return json_({ ok: true, result: 'DJ Crates Manager backend attivo' });
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents);
    if (!req.key || req.key !== prop_('APP_KEY')) throw new Error('Chiave non valida');
    var fn = ACTIONS[req.action];
    if (!fn) throw new Error('Azione sconosciuta: ' + req.action);
    out = { ok: true, result: fn(req) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(out);
}

var ACTIONS = {
  all: function () { return all_(); },
  search: search_,
  release: release_,
  bpm: bpm_,
  dzSearch: function (req) { return deezer_('/search?limit=10&q=' + encodeURIComponent(String(req.q || ''))); },
  lyrics: lyrics_,
  saveWords: function (req) { return withLock_(function () { return saveWords_(req); }); },
  saveDisc: function (req) { return withLock_(function () { return saveDisc_(req); }); },
  updateTune: function (req) { return withLock_(function () { return updateTune_(req); }); },
  deleteTune: function (req) { return withLock_(function () { return deleteTune_(req); }); },
  createCrate: function (req) { return withLock_(function () { return createCrate_(req); }); },
  deleteCrate: function (req) { return withLock_(function () { return deleteCrate_(req); }); },
  addToCrate: function (req) { return withLock_(function () { return addToCrate_(req); }); },
  removeFromCrate: function (req) { return withLock_(function () { return removeFromCrate_(req); }); },
  updateCrate: function (req) { return withLock_(function () { return updateCrate_(req); }); },
  setCrateOrder: function (req) { return withLock_(function () { return setCrateOrder_(req); }); },
  saveLinks: function (req) { return withLock_(function () { return saveLinks_(req); }); },
  ytSearch: ytSearch_,
  ytVideos: ytVideos_,
  ytPlaylist: ytPlaylist_,
};

// ---------------------------------------------------------------- dati

function all_() {
  return {
    tunes: rows_('tunes').map(strip_),
    discs: rows_('discs').map(function (d) {
      d = strip_(d);
      try { d.tracks = JSON.parse(d.tracklist_json || '[]'); } catch (e) { d.tracks = []; }
      delete d.tracklist_json;
      return d;
    }),
    crates: rows_('crates').map(strip_),
    manual: rows_('manual').map(strip_),
    words: rows_('words').map(function (w) { return { categoria: String(w.categoria), parola: String(w.parola) }; }),
  };
}

function saveDisc_(req) {
  var d = req.disc || {};
  if (!d.discogs_id) throw new Error('Disco senza id Discogs');
  var discId = 'dg' + d.discogs_id;
  var discs = rows_('discs');
  if (!discs.some(function (x) { return String(x.disc_id) === discId; })) {
    append_('discs', {
      disc_id: discId,
      discogs_id: String(d.discogs_id),
      barcode: String(d.barcode || ''),
      artista: d.artista || '',
      titolo: d.titolo || '',
      etichetta: d.etichetta || '',
      catno: d.catno || '',
      anno: String(d.anno || ''),
      copertina: d.copertina || '',
      stili: cleanGenres_((d.stili || []).join(',')),
      tracklist_json: JSON.stringify(d.tracks || []),
      aggiunto: today_(),
    });
  }
  var tunes = rows_('tunes');
  (req.tracks || []).forEach(function (t) {
    var dup = tunes.some(function (x) {
      return x.disc_id === discId && String(x.posizione) === String(t.posizione);
    });
    if (dup) return;
    append_('tunes', {
      track_id: newId_('t'),
      disc_id: discId,
      posizione: String(t.posizione || ''),
      titolo: String(t.titolo || ''),
      artista: String(t.artista || ''),
      generi: cleanGenres_(t.generi),
      bpm: num_(t.bpm),
      in: String(t.in || ''),
      out: String(t.out || ''),
      avvisi: cleanGenres_(t.avvisi),
      testo: String(t.testo || '').slice(0, 40000), // solo i testi incollati a mano
      tags: cleanGenres_(t.tags),
      disco: (d.artista || '') + ' – ' + (d.titolo || ''),
      aggiunto: today_(),
    });
  });
  return all_();
}

function updateTune_(req) {
  var t = req.tune || {};
  var row = find_('tunes', 'track_id', t.track_id);
  if (!row) throw new Error('Pezzo non trovato');
  // titolo o artista cambiati: il video salvato non vale più
  var renamed = (t.titolo != null && String(t.titolo) !== String(row.titolo)) ||
                (t.artista != null && String(t.artista) !== String(row.artista));
  var vals = SHEETS.tunes.headers.map(function (h) {
    if (h === 'bpm') return num_(t.bpm);
    if (h === 'youtube' && renamed) return '';
    if ((h === 'tags' || h === 'testo') && t[h] == null) return row[h]; // chi non lo manda non lo cancella
    if (h === 'generi' || h === 'avvisi' || h === 'tags') return cleanGenres_(t[h]);
    if (EDITABLE.indexOf(h) >= 0) return String(t[h] == null ? '' : t[h]);
    return row[h];
  });
  table_('tunes').getRange(row._row, 1, 1, vals.length).setValues([vals]);
  if (req.crate_ids) setTuneCrates_(t.track_id, req.crate_ids);
  return all_();
}

/** Salva il video scelto per ogni pezzo: links = [{track_id, youtube}] (URL). */
function saveLinks_(req) {
  var sh = table_('tunes');
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var byId = {};
  rows_('tunes').forEach(function (r) { byId[r.track_id] = r._row; });
  (req.links || []).forEach(function (l) {
    var row = byId[l.track_id];
    if (!row) return;
    var col = head.indexOf('youtube') + 1;
    if (col && l.youtube != null) sh.getRange(row, col, 1, 1).setValues([[String(l.youtube)]]);
  });
  return all_();
}

function deleteTune_(req) {
  var row = find_('tunes', 'track_id', req.track_id);
  if (row) table_('tunes').deleteRow(row._row);
  deleteWhere_('manual', function (m) { return m.track_id === req.track_id; });
  return all_();
}

function setTuneCrates_(trackId, crateIds) {
  var manualCrates = rows_('crates')
    .filter(function (c) { return c.tipo === 'manuale'; })
    .map(function (c) { return c.crate_id; });
  var wanted = crateIds.filter(function (id) { return manualCrates.indexOf(id) >= 0; });
  deleteWhere_('manual', function (m) {
    return m.track_id === trackId && wanted.indexOf(m.crate_id) < 0;
  });
  var have = rows_('manual')
    .filter(function (m) { return m.track_id === trackId; })
    .map(function (m) { return m.crate_id; });
  wanted.forEach(function (id) {
    if (have.indexOf(id) < 0) append_('manual', { crate_id: id, track_id: trackId });
  });
}

function createCrate_(req) {
  var name = String(req.nome || '').trim();
  if (!name) throw new Error('Dai un nome alla crate');
  var tipo = req.tipo === 'manuale' ? 'manuale' : 'dinamica';
  var regola = tipo === 'dinamica' ? cleanGenres_(req.regola) : '';
  if (tipo === 'dinamica' && !regola) throw new Error('Indica almeno un genere');
  var crate = { crate_id: newId_('c'), nome: name, tipo: tipo, regola: regola, tab: uniqueTab_('Crate · ' + name),
    operatore: tipo === 'dinamica' && req.operatore === 'and' ? 'and' : '' };
  append_('crates', crate);
  buildCrateTab_(crate);
  if (tipo === 'manuale' && req.track_ids) {
    req.track_ids.forEach(function (id) { append_('manual', { crate_id: crate.crate_id, track_id: id }); });
  }
  var out = all_();
  out.created = crate.crate_id;
  return out;
}

function deleteCrate_(req) {
  var c = find_('crates', 'crate_id', req.crate_id);
  if (!c) return all_();
  var sh = ss_().getSheetByName(c.tab);
  if (sh) ss_().deleteSheet(sh);
  table_('crates').deleteRow(c._row);
  deleteWhere_('manual', function (m) { return m.crate_id === req.crate_id; });
  return all_();
}

function addToCrate_(req) {
  var have = rows_('manual')
    .filter(function (m) { return m.crate_id === req.crate_id; })
    .map(function (m) { return m.track_id; });
  (req.track_ids || []).forEach(function (id) {
    if (have.indexOf(id) < 0) append_('manual', { crate_id: req.crate_id, track_id: id });
  });
  return all_();
}

function removeFromCrate_(req) {
  deleteWhere_('manual', function (m) {
    return m.crate_id === req.crate_id && m.track_id === req.track_id;
  });
  return all_();
}

/** Cambia nome e (crate dinamica) generi di una crate; il suo tab si rinomina e la formula si rifà. */
function updateCrate_(req) {
  var c = find_('crates', 'crate_id', req.crate_id);
  if (!c) throw new Error('Crate non trovata');
  var name = String(req.nome || '').trim();
  if (!name) throw new Error('Dai un nome alla crate');
  var regola = c.tipo === 'dinamica' ? cleanGenres_(req.regola) : '';
  if (c.tipo === 'dinamica' && !regola) throw new Error('Indica almeno un genere');
  var obj = { nome: name, regola: regola, operatore: c.tipo === 'dinamica' && req.operatore === 'and' ? 'and' : '' };
  var sh = ss_().getSheetByName(c.tab);
  if (name !== String(c.nome)) {
    var tab = uniqueTab_('Crate · ' + name);
    if (sh) sh.setName(tab);
    obj.tab = tab;
  }
  setCells_('crates', req.crate_id, obj);
  buildCrateTab_(find_('crates', 'crate_id', req.crate_id));
  return all_();
}

/** Ordine a mano di una crate: ordinamento 'mano' o '' (BPM) e, se c'è, la sequenza dei pezzi. */
function setCrateOrder_(req) {
  if (!find_('crates', 'crate_id', req.crate_id)) throw new Error('Crate non trovata');
  var obj = { ordinamento: req.ordinamento === 'mano' ? 'mano' : '' };
  if (req.ordine) obj.ordine = (req.ordine || []).map(String).filter(String).join(',');
  if (req.ordine_salvato) obj.ordine_salvato = (req.ordine_salvato || []).map(String).filter(String).join(',');
  setCells_('crates', req.crate_id, obj);
  return all_();
}

// ---------------------------------------------------------------- tab delle crate

function buildCrateTab_(c) {
  var ss = ss_();
  var sh = ss.getSheetByName(c.tab) || ss.insertSheet(c.tab);
  sh.clear();
  sh.getRange(1, 1, 1, SHEETS.tunes.headers.length)
    .setValues([SHEETS.tunes.headers]).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.getRange('A2').setFormula(crateFormula_(c));
}

/** Formula (sintassi inglese, come vuole setFormula) che filtra All Tunes e ordina per BPM. */
function crateFormula_(c) {
  var src = "'All Tunes'!A2:" + colLetter_(SHEETS.tunes.headers.length);
  var cond;
  if (c.tipo === 'dinamica') {
    var yes = [], no = [];
    normGenres_(c.regola).forEach(function (g) {
      var not = g.charAt(0) === '!';
      var re = g.replace(/^!+/, '').replace(/"/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (re) (not ? no : yes).push(re);
    });
    var tg = colLetter_(SHEETS.tunes.headers.indexOf('tags') + 1); // la regola vale per generi e tag
    var has = function (re) {
      return 'REGEXMATCH(","&LOWER(SUBSTITUTE(\'All Tunes\'!F2:F&","&\'All Tunes\'!' + tg + '2:' + tg + '," ",""))&",", ",(' + re + '),")';
    };
    var conds = []; // FILTER tiene le righe che rispettano tutte le condizioni
    if (yes.length) conds = c.operatore === 'and' ? yes.map(has) : [has(yes.join('|'))];
    else conds.push("'All Tunes'!A2:A<>\"\""); // solo esclusi: non prendere le righe vuote del foglio
    if (no.length) conds.push('NOT(' + has(no.join('|')) + ')');
    cond = conds.join(',');
  } else {
    cond = "COUNTIFS('Crate manuali'!A2:A,\"" + c.crate_id + "\",'Crate manuali'!B2:B,'All Tunes'!A2:A)>0";
  }
  return '=IFERROR(SORT(FILTER(' + src + ',' + cond + '),7,TRUE),"Nessun pezzo")';
}

function uniqueTab_(base) {
  base = base.replace(/[\[\]\*\?\/\\:']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  var name = base, i = 2;
  while (ss_().getSheetByName(name)) name = base + ' (' + (i++) + ')';
  return name;
}

// ---------------------------------------------------------------- Discogs

function discogs_(path) {
  var token = prop_('DISCOGS_TOKEN');
  if (!token) throw new Error('Manca DISCOGS_TOKEN nelle proprietà dello script');
  var r = UrlFetchApp.fetch('https://api.discogs.com' + path, {
    headers: { Authorization: 'Discogs token=' + token, 'User-Agent': 'DJCratesManager/0.1' },
    muteHttpExceptions: true,
  });
  var code = r.getResponseCode();
  if (code === 404) throw new Error('Disco non trovato su Discogs');
  if (code === 429) throw new Error('Troppe richieste a Discogs, riprova tra un minuto');
  if (code !== 200) throw new Error('Discogs ' + code + ': ' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}

function search_(req) {
  var v = String(req.value || '').trim();
  if (!v) throw new Error('Scrivi cosa cercare');
  var p = { type: 'release', per_page: 30 };
  if (req.mode === 'barcode') p.barcode = v.replace(/\D/g, '');
  else if (req.mode === 'catno') p.catno = v;
  else p.q = v;
  var j = discogs_('/database/search?' + qs_(p));
  return (j.results || []).map(function (r) {
    return {
      id: r.id,
      title: r.title || '',
      year: r.year || '',
      country: r.country || '',
      format: (r.format || []).join(', '),
      label: (r.label || [])[0] || '',
      catno: r.catno || '',
      thumb: r.thumb || '',
    };
  });
}

function release_(req) {
  var r = discogs_('/releases/' + Number(req.id));
  var artist = artists_(r.artists);
  var tracks = [];
  var push = function (t) {
    tracks.push({
      posizione: t.position || '',
      titolo: t.title || '',
      artista: t.artists && t.artists.length ? artists_(t.artists) : artist,
      durata: t.duration || '',
    });
  };
  (r.tracklist || []).forEach(function (t) {
    if (t.type_ === 'heading') return;
    if (t.type_ === 'index') (t.sub_tracks || []).forEach(push);
    else push(t);
  });
  var barcode = (r.identifiers || [])
    .filter(function (i) { return i.type === 'Barcode'; })
    .map(function (i) { return String(i.value).replace(/\D/g, ''); })
    .filter(String)[0] || '';
  var label = (r.labels || [])[0] || {};
  return {
    discogs_id: r.id,
    artista: artist,
    titolo: r.title || '',
    etichetta: cleanName_(label.name || ''),
    catno: label.catno || '',
    anno: r.year || '',
    copertina: (r.images && r.images[0] && r.images[0].uri) || r.thumb || '',
    stili: (r.styles && r.styles.length) ? r.styles : (r.genres || []),
    barcode: barcode,
    formato: (r.formats || []).map(function (f) {
      return f.name + (f.descriptions ? ' ' + f.descriptions.join(' ') : '');
    }).join(', '),
    tracks: tracks,
  };
}

function artists_(list) {
  list = list || [];
  return list.map(function (a, i) {
    var name = a.anv || cleanName_(a.name || '');
    if (i === list.length - 1) return name;
    var j = (a.join || '').trim();
    return name + (!j || j === ',' ? ', ' : ' ' + j + ' ');
  }).join('');
}

/** Discogs distingue gli omonimi con "(2)", "(3)"… : li togliamo. */
function cleanName_(s) {
  return String(s).replace(/\s\(\d+\)$/, '');
}

// ---------------------------------------------------------------- BPM (Deezer)

function deezer_(path) {
  var r = UrlFetchApp.fetch('https://api.deezer.com' + path, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  var j = JSON.parse(r.getContentText());
  return j && j.error ? null : j;
}

/** Per ogni pezzo scelto prova a ricavare il BPM da Deezer. Restituisce {bpm, fonte} o null. */
function bpm_(req) {
  var tracks = req.tracks || [];
  var res = tracks.map(function () { return null; });
  var album = null;
  var bc = String(req.barcode || '').replace(/\D/g, '');
  if (bc) {
    var cands = [bc];
    if (bc.length === 12) cands.push('0' + bc);
    if (bc.length === 13 && bc.charAt(0) === '0') cands.push(bc.slice(1));
    for (var i = 0; i < cands.length && !album; i++) {
      var a = deezer_('/album/upc:' + cands[i]);
      if (a && a.id) album = a;
    }
  }
  var albumTracks = album && album.tracks ? album.tracks.data || [] : [];
  tracks.forEach(function (t, i) {
    var match = albumTracks.filter(function (x) { return sameTitle_(x.title, t.titolo); })[0];
    if (!match) {
      var q = 'artist:"' + String(t.artista || '').replace(/"/g, '') + '" track:"' +
              String(t.titolo || '').replace(/"/g, '') + '"';
      var s = deezer_('/search?limit=5&q=' + encodeURIComponent(q));
      if (s && s.data) match = s.data.filter(function (x) { return sameTitle_(x.title, t.titolo); })[0];
    }
    if (!match) return;
    var d = deezer_('/track/' + match.id);
    if (d && d.bpm > 0) res[i] = { bpm: Math.round(d.bpm * 10) / 10, fonte: 'Deezer' };
  });
  return res;
}

function sameTitle_(a, b) {
  var n = function (s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9]/g, '');
  };
  var x = n(a), y = n(b);
  return !!x && !!y && (x === y || x.indexOf(y) === 0 || y.indexOf(x) === 0);
}

// ---------------------------------------------------------------- Testi (LRCLIB, lyrics.ovh, Claude)
// Per ogni pezzo scelto cerca il testo e lo restituisce alla web app, che lo confronta con
// l'elenco di parole del tab "Parole" (modificabile dall'app): avvisi per violenza, omofobia
// e volgarità, "conscious" se parla di giustizia sociale, diritti o pace.
// Con la proprietà ANTHROPIC_API_KEY il giudizio lo dà invece Claude.

var LYRICS_UA_ = 'DJCratesManager/0.1';

/** Toglie dal titolo le parti che non sono nel testo: "(Extended Mix)", "[Dub]", "- Radio Edit". */
function lyricTitle_(s) {
  return String(s || '').replace(/\(.*?\)|\[.*?\]/g, '').replace(/\s[-–]\s.*$/, '').replace(/\s+/g, ' ').trim();
}

/** "Sunshine Band & The Groove", "X feat. Y" → prima il nome completo, poi il solo primo artista. */
function lyricArtists_(s) {
  var full = String(s || '').replace(/\s+/g, ' ').trim();
  var first = full.split(/\s+(?:&|and|feat\.?|ft\.?|featuring|vs\.?|x)\s+|,\s*/i)[0].trim();
  return first && first !== full ? [full, first] : [full];
}

function getJson_(url, headers) {
  try {
    var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: headers || {} });
    if (r.getResponseCode() !== 200) return null;
    return JSON.parse(r.getContentText());
  } catch (e) {
    return null; // sito irraggiungibile: il pezzo resta senza testo
  }
}

/** Il testo di un pezzo: { testo, fonte } oppure { strumentale: true } oppure null. */
function findLyrics_(t) {
  var title = lyricTitle_(t.titolo);
  if (!title) return null;
  var arts = lyricArtists_(t.artista);
  for (var i = 0; i < arts.length; i++) {
    var j = getJson_('https://lrclib.net/api/search?' + qs_({ track_name: title, artist_name: arts[i] }),
                     { 'User-Agent': LYRICS_UA_ });
    var hit = (j || []).filter(function (x) { return sameTitle_(x.trackName, title); })[0];
    if (hit && hit.instrumental) return { strumentale: true, fonte: 'LRCLIB' };
    if (hit && hit.plainLyrics) return { testo: String(hit.plainLyrics), fonte: 'LRCLIB' };
  }
  for (var k = 0; k < arts.length; k++) {
    var o = getJson_('https://api.lyrics.ovh/v1/' + encodeURIComponent(arts[k]) + '/' + encodeURIComponent(title));
    if (o && o.lyrics && String(o.lyrics).trim()) return { testo: String(o.lyrics), fonte: 'lyrics.ovh' };
  }
  return null;
}

/**
 * Per ogni pezzo: { stato: 'trovato'|'strumentale'|'non trovato', fonte, testo }.
 * Con Claude anche { avvisi: [...], conscious, motivo, metodo: 'Claude' }; senza, valuta la web app.
 */
function lyrics_(req) {
  var tracks = (req.tracks || []).slice(0, 30);
  var found = tracks.map(findLyrics_);
  var res = found.map(function (f) {
    if (!f) return { stato: 'non trovato' };
    if (f.strumentale) return { stato: 'strumentale', fonte: f.fonte };
    return { stato: 'trovato', fonte: f.fonte, testo: f.testo };
  });
  var ai = prop_('ANTHROPIC_API_KEY') ? claudeJudge_(tracks, found) : [];
  ai.forEach(function (v, i) {
    if (!v) return;
    res[i].avvisi = v.avvisi;
    res[i].conscious = v.conscious;
    res[i].motivo = v.motivo;
    res[i].metodo = v.metodo;
  });
  return res;
}

// --- elenco di parole (tab "Parole": categoria, parola)
// "*" = qualsiasi finale (kill* trova kill, killer, killing); spazi e trattini sono intercambiabili.

var WORD_CATS_ = ['omofobia', 'violenza', 'volgare', 'conscious'];

var DEFAULT_WORDS_ = {
  omofobia: ['batty bwoy', 'batty boy', 'batty man', 'battyman', 'batty hole', 'chi chi man', 'chichi man',
    'chi chi bwoy', 'boom bye bye', 'bun batty', 'bun chi chi', 'faggot*', 'fag', 'fags', 'sodomite*', 'dyke*',
    'frocio', 'froci', 'finocchio', 'finocchi', 'ricchione', 'ricchioni', 'culattone', 'culattoni'],
  violenza: ['kill*', 'murd*', 'shoot*', 'gun', 'guns', 'gunshot*', 'gunman', 'gunmen', 'bullet*', 'glock*',
    'matic', 'automatic', 'rifle*', 'ak47', 'm16', 'stab*', 'machete', 'duppy', 'body bag*', 'uccid*', 'ammazz*',
    'sparare', 'sparo', 'spara', 'sparano', 'pistol*'],
  volgare: ['fuck*', 'shit', 'shits', 'shitty', 'bullshit', 'pussy', 'bitch*', 'cunt*', 'cock', 'cocks', 'dick',
    'dicks', 'pum pum', 'punani', 'bloodclaat', 'bloodclat', 'bumboclaat', 'bumbo claat', 'rassclaat',
    'rass claat', 'pussyclaat', 'cazz*', 'fica', 'figa', 'troia', 'troie', 'puttan*', 'vaffanculo', 'stronz*',
    'merda', 'merde'],
  conscious: ['justice', 'injustice', 'equal rights', 'human rights', 'rights', 'equality', 'freedom',
    'liberat*', 'oppress*', 'downtrodden', 'babylon', 'shitstem', 'poverty', 'sufferer*', 'unity',
    'revolution*', 'struggle', 'apartheid', 'racis*', 'slavery', 'slave', 'slaves', 'peace', 'war', 'stand up',
    'one love', 'ghetto youth*', 'giustizia', 'libertà', 'uguaglianza', 'razzism*', 'povertà', 'pace', 'diritti'],
};

function cleanWord_(w) {
  return String(w || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Riempie il tab "Parole" con l'elenco di base (alla creazione, o con "Ripristina"). */
function seedWords_(sh) {
  var rows = [];
  WORD_CATS_.forEach(function (c) { DEFAULT_WORDS_[c].forEach(function (w) { rows.push([c, w]); }); });
  sh.getRange(2, 1, rows.length, 2).setValues(rows);
}

/** Sostituisce tutto l'elenco: words = [{categoria, parola}]. Con reset: true torna a quello di base. */
function saveWords_(req) {
  var sh = table_('words');
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, 2).clearContent();
  if (req.reset) {
    seedWords_(sh);
    return all_();
  }
  var seen = {}, rows = [];
  (req.words || []).forEach(function (w) {
    var c = String(w.categoria || ''), p = cleanWord_(w.parola);
    if (WORD_CATS_.indexOf(c) < 0 || !p || seen[c + '|' + p]) return;
    seen[c + '|' + p] = true;
    rows.push([c, p]);
  });
  if (rows.length) sh.getRange(2, 1, rows.length, 2).setValues(rows);
  return all_();
}

// --- valutazione con Claude (se c'è ANTHROPIC_API_KEY)

var CLAUDE_PROMPT_ = [
  'You review song lyrics for a DJ who plays reggae, dancehall, soul and disco and wants to know',
  'what a track says before playing it. Read the lyrics (they may be in English, Jamaican patois,',
  'Italian or other languages; patois slang counts) and answer with these fields:',
  '- violenza: true if the lyrics glorify, threaten or incite violence (gun talk, murder, revenge).',
  '  A song that condemns violence or describes it to denounce it is NOT violenza.',
  '- omofobia: true if the lyrics insult, threaten or incite hatred against gay, lesbian or trans people',
  '  (e.g. "batty bwoy", "chi chi man", "boom bye bye", calls to burn or kill them).',
  '- volgare: true if the lyrics are sexually explicit or full of swear words (slackness counts).',
  '- conscious: true if the main message is social justice, rights, equality, anti-racism, anti-poverty,',
  '  resistance to oppression ("Babylon system"), unity or peace. Never true when omofobia is true.',
  '- motivo: one short sentence in Italian explaining the verdict, quoting at most a few words.',
  'Judge only what the lyrics say. If the lyrics are unrelated to the given title, set every flag to false',
  'and say so in motivo.',
].join('\n');

var CLAUDE_SCHEMA_ = {
  type: 'object',
  properties: {
    violenza: { type: 'boolean' }, omofobia: { type: 'boolean' }, volgare: { type: 'boolean' },
    conscious: { type: 'boolean' }, motivo: { type: 'string' },
  },
  required: ['violenza', 'omofobia', 'volgare', 'conscious', 'motivo'],
  additionalProperties: false,
};

/** Una richiesta per pezzo, tutte in parallelo. Se una non va a buon fine quel pezzo usa l'elenco di parole. */
function claudeJudge_(tracks, found) {
  var idx = [], reqs = [];
  found.forEach(function (f, i) {
    if (!f || !f.testo) return;
    idx.push(i);
    reqs.push({
      url: 'https://api.anthropic.com/v1/messages',
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      headers: {
        'x-api-key': prop_('ANTHROPIC_API_KEY'),
        'anthropic-version': '2026-10-21',
        'anthropic-beta': 'server-side-fallback-2026-07-01',
      },
      payload: JSON.stringify({
        model: 'claude-opus-5-6',
        max_tokens: 4000,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: CLAUDE_SCHEMA_ } },
        fallbacks: 'default',
        system: CLAUDE_PROMPT_,
        messages: [{ role: 'user', content:
          'Title: ' + tracks[i].titolo + '\nArtist: ' + tracks[i].artista + '\n\n<lyrics>\n' + f.testo + '\n</lyrics>' }],
      }),
    });
  });
  var out = [];
  if (!reqs.length) return out;
  var resps;
  try { resps = UrlFetchApp.fetchAll(reqs); } catch (e) { return out; }
  resps.forEach(function (r, k) {
    try {
      if (r.getResponseCode() !== 200) return;
      var j = JSON.parse(r.getContentText());
      if (j.stop_reason !== 'end_turn') return; // refusal, max_tokens, schema non rispettato
      var txt = (j.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('');
      var v = JSON.parse(txt);
      var avvisi = ['violenza', 'omofobia', 'volgare'].filter(function (x) { return v[x] === true; });
      out[idx[k]] = { avvisi: avvisi, conscious: v.conscious === true && !v.omofobia, motivo: String(v.motivo || ''), metodo: 'Claude' };
    } catch (e) { /* risposta non valida: resta l'elenco di parole */ }
  });
  return out;
}

// ---------------------------------------------------------------- YouTube
// Quote giornaliere di default: 100 ricerche, 10.000 unità per il resto
// (crea playlist e aggiungi video: 50 unità l'uno, durate dei video: 1 unità ogni 50).

function youtube_() {
  if (typeof YouTube === 'undefined') {
    throw new Error('YouTube non attivo nello script: in Apps Script aggiungi il servizio ' +
      '"YouTube Data API v3", esegui autorizzaYouTube e crea una nuova versione del deployment');
  }
  return YouTube;
}

function ytError_(e) {
  var m = String((e && e.message) || e);
  if (/quota/i.test(m)) return 'Quota giornaliera di YouTube finita: riprova domani (si azzera alle 9 italiane)';
  return 'YouTube: ' + m.slice(0, 200);
}

function isoSecs_(d) {
  var m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(String(d || ''));
  return m ? (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
}

function ytInfo_(ids) {
  var out = {};
  for (var i = 0; i < ids.length; i += 50) {
    var r = youtube_().Videos.list('snippet,contentDetails', { id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    (r.items || []).forEach(function (v) {
      out[v.id] = {
        id: v.id,
        title: v.snippet.title,
        channel: v.snippet.channelTitle,
        // segnali di qualità dell'audio
        hd: v.contentDetails.definition === 'hd',
        licensed: !!v.contentDetails.licensedContent,
        art: /^Provided to YouTube by /.test(String(v.snippet.description || '')), // audio ufficiale delle etichette
        year: String(v.snippet.publishedAt || '').slice(0, 4),
        dur: isoSecs_(v.contentDetails.duration),
        url: 'https://www.youtube.com/watch?v=' + v.id,
      };
    });
  }
  return out;
}

/** Per ogni ricerca (queries = [testo]) restituisce {cands:[video]} oppure {error}. */
function ytSearch_(req) {
  var qs = req.queries || [];
  var res = [];
  var stop = null;
  qs.forEach(function (q) {
    if (stop) return res.push({ error: stop });
    try {
      var r = youtube_().Search.list('id', { q: String(q), type: 'video', maxResults: 15 });
      res.push({ ids: (r.items || []).map(function (x) { return x.id.videoId; }).filter(String) });
    } catch (e) {
      if (/YouTube non attivo/.test(String(e.message))) throw e;
      stop = ytError_(e);
      res.push({ error: stop });
    }
  });
  var all = [];
  res.forEach(function (r) { if (r.ids) all = all.concat(r.ids); });
  var info = all.length ? ytInfo_(all) : {};
  return res.map(function (r) {
    if (r.error) return { error: r.error };
    return { cands: r.ids.map(function (id) { return info[id]; }).filter(Boolean) };
  });
}

/** Dettagli (titolo, canale, durata) dei video già scelti in passato. */
function ytVideos_(req) {
  var info = ytInfo_((req.ids || []).map(String));
  return (req.ids || []).map(function (id) { return info[id] || null; });
}

/**
 * Crea la playlist della crate, o aggiorna quella già collegata: aggiunge i video nuovi,
 * toglie quelli usciti dalla crate e rimette l'ordine. Poi ricorda nel foglio la playlist
 * (tab Crates) e i video scelti per ogni pezzo (All Tunes, colonna youtube).
 * req: {crate_id, title, description, ids: [videoId], links: [{track_id, youtube}]}
 */
function ytPlaylist_(req) {
  var ids = [];
  (req.ids || []).map(String).forEach(function (id) { if (id && ids.indexOf(id) < 0) ids.push(id); });
  var crate = req.crate_id ? find_('crates', 'crate_id', req.crate_id) : null;
  var plId = crate ? ytPlaylistId_(crate.youtube_playlist) : '';
  var out = { added: 0, removed: 0, moved: 0, total: ids.length, error: '', created: false };
  var items = null;
  if (plId) {
    try {
      // appena creata (req.fresh): YouTube può non "vederla" ancora, si aspetta invece di crearne un'altra
      items = req.fresh ? ytRetry_(function () { return ytItems_(plId); }, true) : ytItems_(plId);
    } catch (e) {
      if (/YouTube non attivo/.test(String(e.message))) throw e;
      if (req.fresh || !/not ?found|404/i.test(String(e.message))) throw new Error(ytError_(e));
      plId = ''; // playlist cancellata su YouTube: se ne crea una nuova
    }
  }
  if (!plId) {
    if (!ids.length) throw new Error('Nessun video da mettere nella playlist');
    try {
      plId = youtube_().Playlists.insert({
        snippet: { title: String(req.title || 'Crate').slice(0, 150), description: String(req.description || '').slice(0, 4900) },
        status: { privacyStatus: 'unlisted' }, // non in elenco: le playlist private a volte restavano vuote
      }, 'snippet,status').id;
    } catch (e) {
      if (/YouTube non attivo/.test(String(e.message))) throw e;
      throw new Error(ytError_(e));
    }
    items = [];
    out.created = true;
  }
  try {
    // 1. via i video non più nella crate (e i doppioni)
    var keep = [];
    items.forEach(function (it) {
      if (ids.indexOf(it.videoId) >= 0 && !keep.some(function (k) { return k.videoId === it.videoId; })) keep.push(it);
      else { youtube_().PlaylistItems.remove(it.id); out.removed++; }
    });
    // 2. aggiunte e spostamenti, posizione per posizione
    ids.forEach(function (vid, i) {
      if (keep[i] && keep[i].videoId === vid) return;
      var j = -1;
      keep.forEach(function (k, n) { if (k.videoId === vid) j = n; });
      var res = { kind: 'youtube#video', videoId: vid };
      if (j >= 0) {
        ytRetry_(function () {
          youtube_().PlaylistItems.update({ id: keep[j].id, snippet: { playlistId: plId, resourceId: res, position: i } }, 'snippet');
        });
        var it = keep.splice(j, 1)[0];
        keep.splice(i, 0, it);
        out.moved++;
      } else {
        // finché la playlist nuova non ha ancora un video, YouTube può rifiutare le aggiunte: si aspetta di più
        var r = ytInsert_(plId, res, i, i === keep.length, out.created && out.added === 0);
        keep.splice(i, 0, { id: r.id, videoId: vid });
        out.added++;
      }
    });
  } catch (e) {
    out.error = ytError_(e);
  }
  out.url = 'https://www.youtube.com/playlist?list=' + plId;
  var synced = out.error ? (items || []).map(function (x) { return x.videoId; }).join(',') + ',?' : ids.join(',');
  out.data = withLock_(function () {
    if (crate) setCells_('crates', crate.crate_id, { youtube_playlist: out.url, youtube_videos: synced });
    return saveLinks_({ links: req.links || [] });
  });
  return out;
}

/**
 * Aggiunge un video alla playlist. In fondo (append) senza indicare la posizione:
 * su una playlist appena creata YouTube a volte rifiuta "position" (manualSortRequired).
 */
function ytInsert_(plId, res, pos, append, fresh) {
  var snippet = { playlistId: plId, resourceId: res };
  if (!append) snippet.position = pos;
  try {
    return ytRetry_(function () { return youtube_().PlaylistItems.insert({ snippet: snippet }, 'snippet'); }, fresh);
  } catch (e) {
    if (append || !/manualSortRequired|position/i.test(String(e.message))) throw e;
    delete snippet.position; // la playlist non accetta posizioni: lo mette in fondo
    return ytRetry_(function () { return youtube_().PlaylistItems.insert({ snippet: snippet }, 'snippet'); });
  }
}

/**
 * Riprova le chiamate a YouTube che falliscono per poco: subito dopo la creazione la playlist
 * può risultare "non trovata" per qualche secondo, e ogni tanto il servizio risponde 409/500/503.
 */
function ytRetry_(fn, fresh) {
  // playlist appena creata: qualsiasi errore (tranne la quota) può voler dire "non ancora pronta",
  // e YouTube non lo dice sempre con le stesse parole; si riprova più a lungo (circa 30 s in tutto)
  var max = fresh ? 7 : 4;
  for (var t = 0; ; t++) {
    try { return fn(); } catch (e) {
      var m = String((e && e.message) || e);
      var transient = /playlistNotFound|not ?found|cannot be found|404|409|SERVICE_UNAVAILABLE|backendError|500|503|internal/i.test(m);
      if (t >= max || /quota|YouTube non attivo/i.test(m) || (!fresh && !transient)) throw e;
      Utilities.sleep(fresh ? 1500 * (t + 1) : 1000 * (t + 1));
    }
  }
}

function ytPlaylistId_(url) {
  var m = /list=([\w-]+)/.exec(String(url || ''));
  return m ? m[1] : '';
}

/** Video della playlist, nell'ordine attuale: [{id (elemento), videoId}]. */
function ytItems_(plId) {
  var out = [], token = '';
  do {
    var r = youtube_().PlaylistItems.list('snippet', { playlistId: plId, maxResults: 50, pageToken: token });
    (r.items || []).forEach(function (it) { out.push({ id: it.id, videoId: it.snippet.resourceId.videoId }); });
    token = r.nextPageToken || '';
  } while (token);
  return out;
}

/** Scrive alcune colonne di una riga, trovata per id (prima colonna). */
function setCells_(key, id, obj) {
  var sh = table_(key);
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var row = find_(key, SHEETS[key].headers[0], id);
  if (!row) return;
  Object.keys(obj).forEach(function (k) {
    var col = head.indexOf(k) + 1;
    if (col) sh.getRange(row._row, col, 1, 1).setValues([[String(obj[k])]]);
  });
}

// ---------------------------------------------------------------- utilità foglio

function ss_() {
  var id = prop_('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function table_(key) {
  var def = SHEETS[key];
  var ss = ss_();
  var sh = ss.getSheetByName(def.name);
  if (!sh) {
    sh = ss.insertSheet(def.name);
    // tutto come testo (così i codici a barre non perdono gli zeri), tranne il BPM
    sh.getRange(1, 1, sh.getMaxRows(), def.headers.length).setNumberFormat('@');
    if (key === 'tunes') sh.getRange('G:G').setNumberFormat('0.0');
    sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    if (key === 'words') seedWords_(sh);
  } else if (!CHECKED_[key]) {
    migrate_(key, sh);
  }
  CHECKED_[key] = true;
  return sh;
}

var CHECKED_ = {};

/** Fogli creati con una versione precedente: li porta al formato attuale. */
function migrate_(key, sh) {
  CHECKED_[key] = true;
  var added = addMissingColumns_(key, sh) || [];
  if (GENRE_COL_[key]) lowerGenres_(sh, GENRE_COL_[key]);
  if (key === 'tunes' && added.indexOf('tags') >= 0) consciousToTags_(sh);
}

/** "conscious" era un genere: con la colonna tags passa tra i tag (una volta sola). */
function consciousToTags_(sh) {
  var last = sh.getLastRow();
  if (last < 2) return;
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var gc = head.indexOf('generi') + 1, tc = head.indexOf('tags') + 1;
  if (!gc || !tc) return;
  var g = sh.getRange(2, gc, last - 1, 1).getValues(), t = sh.getRange(2, tc, last - 1, 1).getValues();
  var changed = false;
  g.forEach(function (r, i) {
    var gs = String(r[0]).split(',').map(function (x) { return x.trim(); }).filter(String);
    if (gs.indexOf('conscious') < 0) return;
    r[0] = gs.filter(function (x) { return x !== 'conscious'; }).join(', ');
    t[i][0] = cleanGenres_([t[i][0], 'conscious'].filter(String).join(','));
    changed = true;
  });
  if (!changed) return;
  sh.getRange(2, gc, last - 1, 1).setValues(g);
  sh.getRange(2, tc, last - 1, 1).setValues(t);
}

/** Colonne che contengono generi: vanno sempre in minuscolo. */
var GENRE_COL_ = { tunes: 'generi', crates: 'regola', discs: 'stili' };

function lowerGenres_(sh, header) {
  var last = sh.getLastRow();
  if (last < 2) return;
  var head = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);
  var col = head.indexOf(header) + 1;
  if (!col) return;
  var range = sh.getRange(2, col, last - 1, 1);
  var changed = false;
  var out = range.getValues().map(function (r) {
    var v = cleanGenres_(r[0]);
    if (v !== String(r[0])) changed = true;
    return [v];
  });
  if (changed) range.setValues(out);
}

/** Aggiunge in fondo le colonne introdotte da versioni più recenti. */
function addMissingColumns_(key, sh) {
  var def = SHEETS[key];
  var width = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, width).getValues()[0].map(String);
  var missing = def.headers.filter(function (h) { return head.indexOf(h) < 0; });
  if (!missing.length) return [];
  var first = def.headers.indexOf(missing[0]) + 1;
  if (first !== head.filter(String).length + 1) {
    throw new Error('Intestazioni del tab "' + def.name + '" modificate a mano: ripristinale');
  }
  sh.getRange(1, first, sh.getMaxRows(), missing.length).setNumberFormat('@');
  sh.getRange(1, first, 1, missing.length).setValues([missing]).setFontWeight('bold');
  if (key === 'tunes') rebuildCrateTabs(); // le formule devono includere le nuove colonne
  return missing;
}

function colLetter_(n) { return String.fromCharCode(64 + n); }

function rows_(key) {
  var values = table_(key).getDataRange().getValues();
  var head = values.shift() || [];
  var out = [];
  values.forEach(function (r, i) {
    if (r[0] === '' || r[0] == null) return;
    var o = { _row: i + 2 };
    head.forEach(function (h, j) { o[h] = r[j] instanceof Date ? r[j].toISOString().slice(0, 10) : r[j]; });
    out.push(o);
  });
  return out;
}

function append_(key, obj) {
  table_(key).appendRow(SHEETS[key].headers.map(function (h) { return obj[h] == null ? '' : obj[h]; }));
}

function find_(key, field, value) {
  return rows_(key).filter(function (r) { return String(r[field]) === String(value); })[0] || null;
}

function deleteWhere_(key, pred) {
  var sh = table_(key);
  rows_(key).filter(pred).map(function (r) { return r._row; })
    .sort(function (a, b) { return b - a; })
    .forEach(function (n) { sh.deleteRow(n); });
}

function strip_(o) {
  var c = {};
  Object.keys(o).forEach(function (k) { if (k !== '_row') c[k] = o[k]; });
  return c;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function normGenres_(s) {
  return String(s || '').toLowerCase().split(',')
    .map(function (x) { return x.replace(/\s+/g, ''); })
    .filter(String);
}

/** Generi puliti: sempre minuscoli, senza doppioni né spazi in eccesso. */
function cleanGenres_(s) {
  var seen = {};
  return String(s || '').split(',').map(function (x) { return x.trim().replace(/\s+/g, ' ').toLowerCase(); })
    .filter(function (x) {
      var k = x.toLowerCase().replace(/\s+/g, '');
      if (!k || seen[k]) return false;
      seen[k] = true;
      return true;
    }).join(', ');
}

function num_(v) {
  var n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
  return isNaN(n) || n <= 0 ? '' : Math.round(n * 10) / 10;
}

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function newId_(p) { return p + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function today_() { return new Date().toISOString().slice(0, 10); }
function qs_(p) {
  return Object.keys(p).map(function (k) {
    return encodeURIComponent(k) + '=' + encodeURIComponent(p[k]);
  }).join('&');
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
