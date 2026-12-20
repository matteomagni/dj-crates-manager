# DJ Crates Manager

Web app per catalogare i dischi e preparare le crate per le serate.
I dati stanno in un foglio Google, la web app si installa sul telefono Android.

```
docs/           la web app (pubblicata con GitHub Pages)
apps-script/    Code.gs, il "backend" da incollare nel foglio Google
tests/e2e.js    test automatico con Google, Discogs e Deezer simulati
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
  - **☑ Seleziona**: tocca più pezzi (o "Tutti", che segue la ricerca) e poi **Aggiungi a crate**
    per metterli tutti insieme in una crate esistente o nuova.
- **Crates**:
  - *dinamica*: tutti i pezzi con almeno uno dei generi indicati, anche quelli aggiunti in futuro;
  - *manuale*: aggiungi i pezzi uno a uno con "+ Pezzi".
- Nel foglio ogni crate ha il suo tab, che si aggiorna da solo (è una formula: non scriverci dentro).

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

### Generi
Più generi per pezzo, separati da virgola: `disco, funk`. I generi sono **sempre in minuscolo**:
se scrivi `Disco` diventa `disco`, e lo script converte anche quelli già presenti nel foglio.
Il confronto ignora gli spazi (`italo disco` = `italodisco`), ma è esatto: una crate "disco" **non** include "italo-disco".
Per includerli entrambi, crea la crate con `disco, italo-disco`.

### BPM
L'app prova a prenderli da Deezer (prima per codice a barre, poi per artista + titolo, accettando solo
titoli che corrispondono). Spesso non ci sono, soprattutto per i vinili: il tap tempo è il metodo affidabile.
Batti almeno 8 colpi; ÷2 e ×2 correggono se hai battuto a metà o al doppio.

### Playlist su Spotify e YouTube
In ogni crate, **♫ Crea playlist su Spotify o YouTube**: per ogni pezzo l'app cerca la versione del tuo disco
e ti mostra cosa ha trovato prima di creare la playlist (privata, nell'ordine della crate).

Come sceglie la versione:
- titolo e artista devono corrispondere;
- se sul disco c'è scritta una versione (`Extended Mix`, `Dub`, `12" Version`, `Larry Levan Mix`…) cerca quella;
- se non c'è scritto niente preferisce le versioni lunghe (extended, 12", club, disco mix), ma accetta
  anche radio edit e 7"; scarta live, cover, karaoke e mix lunghi (album interi, DJ mix);
- se Discogs conosce la durata del pezzo, vince il risultato con la durata più vicina (la prova più affidabile).

Accanto a ogni pezzo puoi cambiare versione dal menu (★ = molto probabile, righe gialle = da controllare,
▶ per ascoltare). La versione scelta resta nel foglio (colonne `spotify` e `youtube` di All Tunes) e viene
riproposta la volta dopo; se cambi titolo o artista del pezzo il link si cancella.

**Spotify** (una volta, 5 minuti; serve un account **Premium**, è una regola di Spotify per le app personali):
1. Vai su developer.spotify.com → **Dashboard → Create app**.
2. Nome a piacere; **Redirect URI**: `https://matteomagni.github.io/dj-crates-manager/` (la trovi anche
   in Impostazioni nell'app); API: **Web API**. Salva.
3. Copia il **Client ID** e incollalo in **Impostazioni** dell'app → Salva e collega.
4. La prima volta che crei una playlist Spotify ti chiede l'accesso; poi resta collegato.

**YouTube** (una volta, 3 minuti; usa l'account Google del foglio):
1. Nell'editor di Apps Script, a sinistra **Servizi (+)** → **YouTube Data API v3** → **Aggiungi**.
2. Scegli la funzione **`autorizzaYouTube`** in alto e premi **Esegui**, accetta i permessi.
3. **Esegui il deployment → Gestisci deployment → matita → Versione: Nuova versione**.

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
