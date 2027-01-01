# DJ Crates Manager

Web app per catalogare i dischi e preparare le crate per le serate.
I dati stanno in un foglio Google, la web app si installa sul telefono Android.

```
docs/           la web app (pubblicata con GitHub Pages)
apps-script/    Code.gs, il "backend" da incollare nel foglio Google
tests/e2e.js    test automatico con Google, Discogs, Deezer, YouTube, testi e Claude simulati
```

## 1. Token Discogs (2 minuti)

1. Accedi a discogs.com → **Impostazioni → Sviluppatori**.
2. Premi **Genera nuovo token** e copialo.

## 2. Foglio Google + Apps Script (10 minuti)

1. Crea un nuovo foglio Google vuoto (es. "DJ Crates Manager").
2. Menu **Estensioni → Apps Script**.
3. Cancella il contenuto di `Codice.gs` e incolla tutto `apps-script/Code.gs`. Salva.
4. A sinistra, **Impostazioni progetto** (ingranaggio) → **Proprietà script** → **Aggiungi proprietà**:
   - proprietà `DISCOGS_TOKEN`, valore: il token del punto 1.
5. Torna nell'editor, scegli la funzione **`setup`** in alto e premi **Esegui**.
   Google chiede le autorizzazioni: accetta (vedrai "app non verificata" perché lo script è tuo:
   **Avanzate → Vai a … (non sicuro)**).
6. Apri **Log di esecuzione**: copia il valore di **APP_KEY**.
   Nel foglio ora ci sono i tab *Dischi, All Tunes, Crates, Crate manuali*.
7. **Esegui il deployment → Nuovo deployment** → tipo **App web**:
   - Esegui come: **Me**
   - Chi ha accesso: **Chiunque**
   - Premi **Esegui il deployment** e copia l'**URL** (finisce con `/exec`).

"Chiunque" serve perché la web app possa chiamare lo script; senza la APP_KEY lo script rifiuta ogni richiesta.

> Se modifichi `Code.gs` in futuro: **Esegui il deployment → Gestisci deployment → modifica (matita) → Versione: Nuova versione**. L'URL resta lo stesso.

## 3. Pubblicare la web app (2 minuti)

La fotocamera funziona solo su un sito **https**. Con GitHub Pages:

1. Nel repository: **Settings → Pages**.
2. In *Build and deployment*: Source **Deploy from a branch**, branch **master**, cartella **/docs** → **Save**.
3. Dopo un minuto l'app è su **https://matteomagni.github.io/dj-crates-manager/**.

Ogni modifica pubblicata in `docs/` sul branch master aggiorna l'app.

## 4. Sul telefono

1. Apri https://matteomagni.github.io/dj-crates-manager/ con **Chrome** su Android.
2. **Impostazioni** dell'app: incolla URL dello script e APP_KEY → **Salva e collega**.
3. Menu di Chrome (⋮) → **Aggiungi a schermata Home / Installa app**.

## Come si usa

- **Aggiungi**: scansiona il codice a barre (o cerca per n° di catalogo / testo) → scegli la stampa →
  spunta solo i pezzi che suonerai → correggi titolo, artista, generi, BPM (tap tempo) → salva.
- **All Tunes**: tutti i pezzi, ricerca testuale, ordinati per BPM crescente (tocca "BPM ↑" per invertire).
  Tocca un pezzo per modificarlo, eliminarlo, metterlo in crate manuali o riaprire il suo disco.
  - **+** accanto a ogni pezzo: lo metti in una o più crate manuali, o in una crate nuova creata al volo.
    Se il pezzo è già in qualche crate il bottone mostra quante (es. ✓2); togli la spunta per toglierlo.
  - **Chips dei generi** sopra la lista: toccane uno o più per vedere solo i pezzi con almeno uno di quei generi
    (si combina con la ricerca e con "Tutti" della selezione); **✕ tutti** toglie il filtro.
    Ci sono anche nella pagina di ogni crate, con i soli generi dei suoi pezzi.
- **Ascolta** (pressione lunga su un pezzo, in All Tunes o in una crate): 30 secondi del pezzo, poi i successivi
  della lista, nell'ordine in cui li vedi (con ricerca e filtri). La barra in basso ha ⏮ ⏯ ⏭ e ✕; toccando il titolo
  si apre la scheda del pezzo. Fonti, in ordine:
  - **Deezer**, solo se titolo, artista e versione tornano (stesso controllo delle playlist: un dub, una live o un
    remix non valgono per l'originale). È un normale audio: continua a schermo spento, con i comandi nella schermata di blocco.
  - altrimenti **YouTube**: il video già scelto per il pezzo o il migliore della ricerca (che resta salvato sul telefono:
    le ricerche sono 100 al giorno). 30 secondi da un terzo del pezzo, dopo l'intro, in un riquadro sopra la barra
    (YouTube lo vuole visibile). Senza Premium si ferma a schermo spento.
  - se non c'è né l'uno né l'altro lo dice e passa al pezzo dopo.
  Se il telefono non raggiunge Deezer, la ricerca passa dallo script (serve la versione di `Code.gs` con `dzSearch`).
- **Crates**:
  - *dinamica*: tutti i pezzi che rispettano la regola, anche quelli aggiunti in futuro. La regola è fatta di generi e tag:
    **OR** (ne basta uno) o **AND** (servono tutti); toccando di nuovo un genere lo escludi (**NOT**). Gli esclusi restano
    fuori sempre, anche con OR: `(soul OR disco) AND NOT funk`. Sotto vedi la regola scritta e quanti pezzi trova.
    Nel tab Crates del foglio: `regola` = `soul, !funk`, `operatore` = `and` oppure vuoto (OR);
  - *manuale*: oltre al + flottante, puoi scegliere pezzi già in collezione con "+ Scegli pezzi da All Tunes".
  - In alto nella crate: **‹** torna all'elenco, sotto il nome numero di pezzi, tempo totale e tipo
    (es. "16 · 1h 12m · Manuale"; lo stesso tempo è anche nell'elenco delle crate). Il tempo somma le durate della
    tracklist di Discogs: se a qualche pezzo manca, il totale finisce con **+** (es. "1h 12m+"), cioè è il minimo.
    Con ricerca o filtri attivi conta solo i pezzi mostrati. Con **✎** cambi nome e,
    nelle dinamiche, i generi/tag della regola (il tab del foglio si aggiorna). **🗑** elimina la crate.
    Il **+** flottante in una crate manuale chiede se aggiungere un disco o scegliere pezzi da All Tunes.
    La riga con il logo YouTube dice se la playlist è sincronizzata o cosa è cambiato (`+2 −1` = 2 pezzi da aggiungere,
    1 da togliere), con **Aggiorna** e **Apri**; se non c'è ancora, **Crea**.
  - **Ordinamento** (crate manuali e dinamiche): il bottone accanto alla ricerca offre **BPM crescente** e **Manuale**.
    Su ogni pezzo c'è sempre una maniglia: trascinala per spostarlo e la crate passa da sola a Manuale (se eri in BPM,
    si parte dall'ordine per BPM). Ogni spostamento resta anche riaprendo l'app; i pezzi che entrano dopo vanno in fondo.
    Con una ricerca o un filtro per genere attivi le maniglie spariscono.
    In Manuale il menu offre **Salva quest'ordine**: tornando a Manuale dai BPM ritrovi l'ordine salvato (senza ordine
    salvato, l'ultimo ordine a mano), e **Torna all'ordine salvato** annulla gli spostamenti fatti dopo.
    La playlist YouTube segue l'ordinamento scelto.
- **+ flottante** (in basso a destra in All Tunes, Crates e nella pagina di ogni crate): apre l'aggiunta di un disco.
  Da All Tunes o dall'elenco delle crate i pezzi vanno solo in All Tunes; dalla pagina di una crate vanno
  in All Tunes **e in quella crate**, e alla fine si torna alla crate.
  - crate manuale: puoi spuntare anche i pezzi del disco già in All Tunes, che vengono solo messi nella crate;
  - crate dinamica: ai pezzi viene aggiunto il genere della crate (il primo della regola) se non ne hanno già uno,
    così ci entrano; se lo togli nella revisione restano solo in All Tunes.
  - Il riquadro arancione in alto dice in quale crate andranno; **✕** lo toglie e torni all'aggiunta normale.

### Gesti sulle liste (All Tunes, una crate, l'elenco delle crate)
- **Scorri a sinistra** una riga per eliminarla. Chiede sempre conferma.
  - in All Tunes il pezzo sparisce dalla collezione e da tutte le crate;
  - in una crate *manuale* il pezzo esce solo da quella crate e resta in All Tunes;
  - in una crate *dinamica* (per genere) non si può togliere un singolo pezzo, quindi lo swipe lo elimina da All Tunes:
    la conferma lo dice; per toglierlo dalla crate cambia invece il suo genere;
  - nell'elenco Crates elimina la crate (i pezzi restano in All Tunes).
- **Tieni premuto** una riga per iniziare la selezione multipla, poi tocca le altre (o "Tutti", che segue la ricerca).
  In fondo compaiono **Aggiungi a crate** ed **Elimina** (in una crate manuale: **Togli dalla crate**). "Fine" chiude la selezione.
- Nel foglio ogni crate ha il suo tab, che si aggiorna da solo (è una formula: non scriverci dentro). Il tab resta
  sempre in ordine di BPM; l'ordine a mano è nelle colonne `ordinamento`, `ordine` e `ordine_salvato` del tab Crates.

### IN e OUT
Due note libere accanto al BPM: come entra il pezzo (IN, es. "16 battute di cassa") e come esce
(OUT, es. "break a 6:30, poi sfuma"). Compaiono sotto ogni pezzo nelle liste, la ricerca testuale
le trova, e nel foglio sono le colonne `in` e `out` in fondo ad All Tunes.

### Aggiornare lo script dopo una nuova versione
Quando `apps-script/Code.gs` cambia:
1. incolla il nuovo codice nell'editor di Apps Script e salva;
2. **Esegui il deployment → Gestisci deployment → matita → Versione: Nuova versione → Esegui il deployment**.

L'URL resta lo stesso. Alla prima richiesta lo script aggiunge da solo al foglio le colonne nuove
e aggiorna le formule dei tab crate; i dati esistenti non vengono toccati.

### Tags
Sotto i generi, nella revisione e nella scheda del pezzo: tocca un tag per accenderlo o spegnerlo, scrivine uno nuovo
in **+ tag** (Invio). Già pronti: **conscious** (giallo, lo accende anche il controllo dei testi), **uplifting** (azzurro) e **ganja tune** (verde); i tag che usi
vengono proposti anche negli altri pezzi. Nelle liste i tag hanno il bordo, i generi lo sfondo pieno.
I tag funzionano come i generi nei filtri sopra le liste, nella ricerca e nelle **crate dinamiche**
(una crate con regola `uplifting` prende i pezzi con quel tag). Nel foglio sono la colonna `tags` di All Tunes.
Aggiornando lo script, i pezzi che avevano "conscious" tra i generi lo ritrovano tra i tag.

### Generi
Più generi per pezzo, separati da virgola: `disco, funk`. I generi sono **sempre in minuscolo**:
se scrivi `Disco` diventa `disco`, e lo script converte anche quelli già presenti nel foglio.
Il confronto ignora gli spazi (`italo disco` = `italodisco`), ma è esatto: una crate "disco" **non** include "italo-disco".
Per includerli entrambi, crea la crate con `disco` e `italo-disco` in OR.

### BPM
L'app prova a prenderli da Deezer (prima per codice a barre, poi per artista + titolo, accettando solo
titoli che corrispondono). Spesso non ci sono, soprattutto per i vinili: il tap tempo è il metodo affidabile.
Batti almeno 8 colpi; ÷2 e ×2 correggono se hai battuto a metà o al doppio.

### Testi: avvisi e "conscious"
Quando scegli i pezzi di un disco, dopo i BPM l'app cerca il testo di ogni pezzo e lo confronta con un **elenco di parole**:
- **⚠ Possibile: omofobia / violenza / volgare** sotto la scheda del pezzo. È un *suggerimento*: tocca **Leggi il testo**
  per vedere le righe con le parole trovate, evidenziate (rosso omofobia, arancio violenza, giallo volgare,
  verde conscious); **Apri il testo completo** mostra tutto il testo. Poi decidi tu: **Ignora** toglie l'avviso; dal testo puoi anche rimetterlo.
  Gli avvisi si salvano nella colonna `avvisi` di All Tunes e compaiono in rosso sotto il pezzo nelle liste
  (la ricerca li trova: cerca "omofobia"). Si correggono dalla scheda del pezzo.
- etichetta verde **conscious** in cima alla scheda se il testo parla di giustizia sociale, diritti, uguaglianza, antirazzismo o pace:
  il tag **conscious** si accende da solo (vedi **Tags** più sotto; puoi spegnerlo). Un pezzo con parole omofobe non è mai conscious.
- "Testo non trovato online" o "Strumentale" quando non c'è niente da valutare: **Incolla il testo** e lo copi tu
  (da Shazam, dal libretto del disco…). Il testo incollato viene controllato come gli altri e resta salvato nel foglio
  (colonna `testo` di All Tunes), così i controlli successivi lo usano senza cercarlo di nuovo.

**Pezzi già in collezione:** nella scheda di un pezzo, **Testo** apre il testo completo (o, se non si trova, **Incolla il testo**)
e **Usa questi avvisi** li copia nella scheda (poi Salva). Per più pezzi: tieni premuto un pezzo → Seleziona (o "Tutti") → **⚠ Testi**: vedi per ogni pezzo
cosa cambierebbe (avvisi di prima → nuovi, + conscious), apri il testo con **Leggi** e applichi solo quelli spuntati.

**L'elenco di parole** è nel tab **Parole** del foglio e si modifica dall'app: **Impostazioni → ⚠ Parole da segnalare nei testi**.
Aggiungi o togli parole per categoria; sotto, **Prova su un testo** mostra subito cosa viene segnalato con l'elenco
che stai modificando (parte dall'ultimo testo che hai aperto). Poi **Salva elenco**; **Ripristina quelle di base** torna all'elenco iniziale.
- `*` vuol dire qualsiasi finale: `kill*` trova kill, killer, killing; spazi e trattini sono uguali (`chi chi man` = `chi-chi man`).
- Quante parole servono: omofobia 1; violenza almeno 4 (anche ripetute: un pezzo contro la guerra nomina le armi una volta o due);
  volgare almeno 2; conscious almeno 3 parole diverse.
- Le parole non capiscono il contesto: "Murderer" di Buju Banton o "Police and Thieves" condannano la violenza ma
  vengono segnalati. Per questo il ⚠ è solo un suggerimento.

I testi vengono da **LRCLIB** (lrclib.net) e, se lì non c'è, da **lyrics.ovh**: entrambi gratuiti e senza chiave.
Cerca il titolo senza le parentesi (`Love Train (Extended Mix)` → `Love Train`), prima con l'artista completo e poi con il primo.
Su 50 pezzi reggae e dancehall provati ne ha trovati 40; mancano soprattutto dancehall più recenti
(Vybz Kartel, "Grudge Me" di General Levy, "Ruff Ryder" di Mr. Vegas). Per quelli: Incolla il testo. Per dub, version e strumentali spesso non trova niente, ed è normale.

Facoltativo: con la proprietà dello script **`ANTHROPIC_API_KEY`** (una chiave API di Claude, a pagamento, separata
dall'abbonamento Claude) il giudizio lo dà Claude invece dell'elenco di parole. I testi vengono mandati ad Anthropic,
che per questo modello li conserva fino a 30 giorni.

Dopo l'aggiornamento di `Code.gs` la colonna `avvisi` e il tab `Parole` (con l'elenco di base) vengono creati da soli.

### Playlist su YouTube
In ogni crate, **Crea** accanto al logo YouTube: per ogni pezzo l'app cerca la versione del tuo disco
e ti mostra cosa ha trovato prima di creare la playlist (non in elenco: la vede solo chi ha il link; nell'ordine della crate, sul tuo account YouTube).

Come sceglie la versione:
- titolo e artista devono corrispondere;
- se sul disco c'è scritta una versione (`Extended Mix`, `Dub`, `12" Version`, `Larry Levan Mix`…) cerca quella;
- se non c'è scritto niente preferisce le versioni lunghe (extended, 12", club, disco mix), ma accetta
  anche radio edit e 7"; scarta live, cover, karaoke e mix lunghi (album interi, DJ mix);
- se Discogs conosce la durata del pezzo, vince il video con la durata più vicina (la prova più affidabile);
- tra video con la versione giusta vince l'**audio migliore**: prima l'audio ufficiale delle etichette
  (canali "… - Topic", quelli di YouTube Music), poi i canali ufficiali dell'artista o VEVO, gli upload in HD
  e quelli rimasterizzati; perdono i rip da vinile o cassetta e soprattutto le registrazioni col telefono.
  Nel menu accanto a ogni video vedi "audio ufficiale", "HD", "rip" o "audio scarso".

Se la prima ricerca non trova niente di buono ne fa una seconda più larga (titolo senza parentesi, artista completo).
Se il video giusto non salta fuori comunque, scegli **Incolla un link YouTube…** nel menu del pezzo e incolla il link:
diventa la scelta del pezzo e resta salvato.

Accanto a ogni pezzo puoi cambiare video dal menu (★ = molto probabile, righe gialle = da controllare,
▶ per ascoltare). Il video scelto resta nel foglio (colonna `youtube` di All Tunes) e viene riproposto
la volta dopo; se cambi titolo o artista del pezzo il link si cancella.

**La playlist resta collegata alla crate.** Dopo la prima volta il bottone diventa
**Aggiorna** e accanto al logo c'è lo stato (es. "+2 · −1" = 2 da aggiungere, 1 da togliere; il bordo giallo vuol dire
che la playlist è indietro). Aggiornando, la stessa playlist viene messa uguale alla crate: aggiunge i pezzi nuovi,
toglie quelli usciti (anche i video aggiunti a mano su YouTube) e rimette l'ordine della crate.
Se la cancelli da YouTube, al prossimo aggiornamento ne crea una nuova. Il collegamento è nel tab Crates
(colonne `youtube_playlist` e `youtube_videos`). Ogni video aggiunto, tolto o spostato costa 50 unità di quota.

Da fare una volta (3 minuti):
1. Aggiorna `Code.gs` come al solito (incolla e salva).
2. Nell'editor di Apps Script, a sinistra **Servizi (+)** → **YouTube Data API v3** → **Aggiungi**.
3. Scegli la funzione **`autorizzaYouTube`** in alto e premi **Esegui**, accetta i permessi.
4. **Esegui il deployment → Gestisci deployment → matita → Versione: Nuova versione**.

YouTube permette **100 ricerche al giorno** (una per pezzo) e circa 200 video aggiunti a playlist al giorno.
I pezzi già cercati una volta non vengono più cercati, quindi dalla seconda playlist in poi costa poco.

### Offline
Le crate e All Tunes si consultano anche senza rete (copia salvata sul telefono).
Aggiungere o modificare richiede la connessione.

### Test
```bash
npm install playwright && npx playwright install chromium
node tests/e2e.js
```

### Attenzione modificando il foglio a mano
Puoi correggere titoli, artisti, generi e BPM direttamente nel foglio. Non modificare le colonne
`track_id`, `disc_id`, `crate_id`: collegano pezzi, dischi e crate. Se rompi la formula di un tab crate,
esegui `rebuildCrateTabs` dall'editor di Apps Script.
