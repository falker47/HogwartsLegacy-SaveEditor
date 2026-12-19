# Trova-collezionabili: design

Data: 16/12/2026 · Stato: approvato da falker47 il 19/12 ("fai tutto"), costruito nel ramo `feat/collectibles-finder` · Base del lavoro: `origin/main` (`bee8592`, release 1.0.8)

## Perché

Su Nexus i giocatori chiedono di continuo come completare pagine della Guida,
prove di Merlino, manici, farfalle; l'editor oggi sblocca solo in blocco
alcune categorie di `CollectionDynamic`. Legilimens (mod 556, 25.660 download,
fermo dal 03/2023, licenza MIT) ha un catalogo di 699 collezionabili con la
chiave nel salvataggio, la regione e il punto esatto di un video guida, ma
legge soltanto. Obiettivo: che il giocatore **veda cosa gli manca, dove si
trova, e lo possa aggiungere**, dentro il nostro editor.

## Obiettivi

- Pagina **Collectibles** nell'editor: conteggi per tipo, elenco per regione,
  filtro "solo mancanti", link al video guida al secondo giusto.
- **Aggiungere** elementi mancanti, uno per uno o tutti quelli di un tipo,
  **solo per i tipi con ricetta verificata in gioco**.
- "Aggiunto" significa **segnato come trovato** (conta nella Guida, sparisce
  dalla mappa). Ricompense solo dove la verifica è semplice (es. lune dei
  Demiguise nell'inventario). Deciso con falker47.
- Uno **script di confronto** tra due salvataggi, per ricavare ogni ricetta
  da una presa reale in gioco.

## Non obiettivi

- Ricompense complesse: XP, punti talento, slot dell'inventario delle prove di
  Merlino, bottino dei forzieri.
- Annullare per singolo elemento: per tornare indietro c'è il backup automatico
  che il manager fa prima di scrivere (deciso con falker47).
- Conteggio sulle schede dei salvataggi nel manager (strada 3): possibile dopo,
  riusando lo stesso catalogo.
- Missioni bloccate, achievement di Steam, salvataggi Game Pass.

## Anti-obiettivi (fallimento anche se "funziona")

- Un pulsante che scrive una ricetta non verificata, o che cambia righe oltre
  a quelle della ricetta.
- Un salvataggio che dopo l'aggiunta non si carica, perde progressi o rompe una
  missione o una sfida.
- Dati personali (salvataggi reali, nomi, percorsi) nel repository o nei test.

## Vincoli

- La **lettura** usa il database primario (`RawDatabaseImage`), lo stesso delle
  altre pagine (`SaveGameData.primaryDB` → `SaveGameDB`, sql.js). Legilimens legge
  lo stesso database: verificato su due salvataggi reali locali.
- La **scrittura** riproduce esattamente quello che il gioco cambia nel confronto,
  nel database in cui lo cambia: primario, secondario (`RawExclusiveImage`) o
  entrambi. `generateSaveFile(db1, db2)` accetta già i due database; serve un
  secondo `SaveGameDB` per il secondario quando una ricetta lo tocca. Niente
  sincronizzazione generica tra i due: `docs/merlin-butterflies-research.md` ha
  trovato stati Merlin diversi tra DB1 e DB2 in 135 chiavi, e non si sa quale
  copia il gioco consideri vera. Se il gioco cambia anche byte fuori dai due
  database (metadati GVAS), quel tipo resta in sola lettura.
- Esiste già lavoro su cui costruire: `docs/merlin-butterflies-research.md`
  (protocollo di cattura, limiti noti su Merlin e farfalle) e
  `scripts/inspect_activity_state.py` (lettore anonimo di stati e catalogo, sola
  lettura). Si estendono quelli invece di crearne di paralleli.
- La scrittura passa **solo** dal percorso esistente: modifica nel DB in memoria →
  Download → `editor_bridge.js` → `EditorApi.save_edited_file` → backup e
  ricompressione. Nessun nuovo percorso di scrittura.
- Stessa linea di sicurezza dell'audit `docs/nexus-residuals-audit.md`: ogni
  richiesta validata per intero prima di scrivere, transazione con rollback,
  nessuna scrittura "per sicurezza" su tabelle non previste.
- Repository: il `main` locale è fermo alla 1.0.5 e il ramo
  `feat/game-like-save-browser` non è unito. Ramo nuovo da `origin/main`.
- Crediti: Legilimens, MIT, © 2023 Malin001, in `CREDITS.md` e
  `THIRD_PARTY_NOTICES.md`. I video sono link a YouTube, non inclusi.

## Approcci considerati

1. **Tutto nell'editor** (scelto da falker47). Pagina Vue che legge e scrive
   con sql.js come le altre pagine; un solo percorso di scrittura, già
   collaudato; test nella suite node esistente. Contro: il conteggio si vede
   solo aprendo il salvataggio.
2. Tutto nel manager Python. Conteggio subito sulle schede, ma secondo percorso
   di scrittura e CustomTkinter scomodo per 700 voci con link. Scartato.
3. Editor più conteggio sulle schede del manager. Più comodo, circa un terzo di
   lavoro in più e due letture da tenere allineate. Rimandato: il catalogo
   separato lo rende facile in seguito.

## Design

### 1. Catalogo

- Generato una volta da `collectibles.cpp` di Legilimens con uno script nel
  repository; il commit sorgente di Legilimens è fissato nel file generato.
- Contenuto per elemento: tipo, chiave nel salvataggio, regione, numero nella
  regione, video (ID YouTube) e secondo. 699 voci, 21 tipi, 26 video.
- Conteggi per tipo: Revelio 147, pagine in volo 39, falene 20, bracieri 15,
  statue 15, chiavi di Dedalo 16, lune dei Demiguise 30, palloncini 32,
  piattaforme 20, prove di Merlino 95, tavoli di astronomia 15, punti di magia
  antica 20, nemici famigerati 18, forzieri: farfalle 15, Vivarium 12,
  manici 37, conjurations 32, aritmanzia 12, sotterranei 25, accampamenti 50;
  Finishing Touches 34.

### 2. Lettura: trovato / mancante / non rilevabile

Regole di Legilimens, controllate su due salvataggi reali (chiavi presenti per
20 tipi su 21):

| Tipi | Tabella | Trovato quando |
|---|---|---|
| Revelio | `CollectionDynamic` | `ItemID` = chiave e `ItemState='Obtained'` |
| Volo, Demiguise, palloncini, piattaforme, astronomia, magia antica, nemici, forzieri manici/conjurations/aritmanzia/sotterranei/accampamenti | `MapLocationDataDynamic` | `MapLocationID` = chiave e `State=11` |
| Falene, bracieri, statue, chiavi di Dedalo | `MiscDataDynamic` | `DataName` = chiave e `DataValue='1'` |
| Prove di Merlino | `SphinxPuzzleDynamic` | `SphinxPuzzleGUID` = chiave e `EInteractiveState=34` |
| Forzieri delle farfalle | `EconomicExpiryDynamic` | esiste una riga con `UniqueID` = chiave |
| Forzieri dei Vivarium | `LootDropComponentDynamic` | **non rilevabili**: nessuna riga `VIVARIUM_*` nei salvataggi controllati |
| Finishing Touches | `AchievementDynamic` (`PFA_43`) | la chiave è nell'elenco separato da virgole di `OneOfEach` |

Un tipo che non si può leggere (tabella o colonna assente, come i Vivarium)
appare come **non rilevabile**, mai come "mancante".

### 3. Aggiunta: ricette verificate

- Una ricetta per tipo, scritta come dati: database di destinazione, operazioni
  SQL esplicite e parametrizzate sulla chiave, precondizioni (tabelle e colonne
  presenti) e un campo `verified` con la prova (data, tipo di confronto,
  controllo in gioco).
- **Una variante per stato di partenza.** Lo stesso elemento mancante può non
  avere righe, o averne una in uno stato diverso (per la mappa ci sono 2, 3, 4,
  8, 9, 10). Ogni variante viene da una cattura che parte da quello stato.
  "Aggiungi" si offre solo per gli elementi il cui stato attuale ha una variante
  verificata; gli altri restano visibili con "non ancora aggiungibile".
- Prima cattura di ogni tipo: da un elemento **mai avvicinato** (salvataggio
  lontano, si va a prenderlo, salvataggio). Copre il caso più chiesto, cioè gli
  elementi che il giocatore non trova. Altre catture solo per gli stati che
  restano scoperti.
- **All'inizio nessun tipo è verificato**: la pagina mostra conteggi e "dove",
  senza pulsanti. Un tipo si abilita solo dopo: (a) confronto prima/dopo di una
  presa reale; (b) controllo in gioco del salvataggio modificato (conteggio
  nella Guida, icona sparita dalla mappa, salva e ricarica ok). Il controllo lo
  fa Claude in gioco con computer use (deciso da falker47 il 17/12).
- Revelio passa dalla stessa cattura degli altri tipi: la verifica del 2026
  riguardava lo sblocco in blocco di tutte le `LORE_*`, non la singola pagina.
  Il pulsante in blocco di Collections resta com'è.
- Esecuzione: tutta la richiesta validata prima; una transazione; in caso di
  errore rollback e nessuna modifica; scritte solo le righe della ricetta.
- Ordine di verifica (dalle richieste su Nexus): pagine in volo, falene, bracieri,
  statue → prove di Merlino → lune dei Demiguise (con la luna nell'inventario,
  se il confronto mostra un semplice incremento) → gli altri tipi.
- Un tipo che non supera la verifica resta in sola lettura.

#### Catture fatte

**Braciere, Ala della Torre Campanaria n. 1** (`PageCollected23662196952726`),
19/12/2026, profilo 01, da mai avvicinato. Confronto HL-01-07 → HL-01-08 con
rumore di base HL-01-06/07. Passi (a) e (b) fatti; manca la tabella pagina ↔
mappa (vedi sotto).

- DB1 `MiscDataDynamic`: due righe nuove, `DataOwner='Player'`,
  `PageSpawned<id>='1'` e `PageCollected<id>='1'`.
- DB1 `MapLocationDataDynamic`:
  `Collect_HW_IncendioDragon_SUB_GroundsQ_TECH_X=340395 Y=-475759 Z=-85426`,
  `State` 3 → 11.
- DB1 `WorldObjectDynamic`: riga nuova `IncendioBrazier` /
  `BP_Brazier_Incendio_Dragon8`, `EInteractiveState=32`, stesse coordinate.
- Effetti collaterali da non copiare: contatori `HOMEWORK_SpellCast_*`, beacon
  della metropolvere, un `S_Container`, rumore di tempo (EconomicExpiry,
  WorldEvents, Nurturing, SpawnCount, Mission).
- DB2 invariato; fuori dai DB cambiano solo intestazione e coda, come nel rumore
  di base.
- Passo (b), in gioco su copie di HL-01-07 scritte come fa `generateSaveFile`:
  - solo le due righe di `MiscDataDynamic`: il salvataggio si carica, ma il
    conteggio dell'area resta 24/34. **Non basta.**
  - due righe più `MapLocationDataDynamic.State` 3 → 11: il conteggio passa a
    25/34. Il gioco risalva (HL-01-09) e mantiene le righe; nel confronto
    cambia solo il rumore. **Ricetta valida.**
  - La riga del braciere in `WorldObjectDynamic` non serve al conteggio. Il
    salvataggio era stato ricaricato lontano dal castello, quindi l'oggetto
    non si è aggiornato (vedi sotto).
- Solo `MapLocationDataDynamic.State` 3 → 11, senza righe della pagina:
  conteggio 25/34. Caricata la zona del braciere, il gioco aggiunge una seconda
  riga del braciere con `EInteractiveState=33`, non aggiunge le righe della
  pagina e lascia la mappa a 11.
- Stato 33 visto in gioco (19/12): 33 è lo stato del rompicapo non risolto. Era
  già nel salvataggio di partenza (mappa a 3), e in tutti i salvataggi i 15
  bracieri hanno 33 dove la mappa è a 3 e 32 dove è a 11. Ogni braciere sta
  alle coordinate del suo punto sulla mappa (scarto ≤ 1 unità). Con la sola
  mappa a 11 il braciere resta spento e Incendio lo colpisce senza accenderlo
  (il gioco conta 4 lanci in `HOMEWORK_SpellCast_Incendio`, nient'altro cambia).
  Sulla torre non compare la pagina. Il rompicapo non si può rifare e la pagina
  non si può prendere una seconda volta: niente doppioni. Resta solo una
  differenza visiva, il braciere spento.

#### Collegamento pagina ↔ punto sulla mappa (ricerca 19/12/2026)

Riguarda i 50 elementi di falene, bracieri e statue (15 + 15 + 20 punti sulla
mappa, stessi numeri del catalogo). Le pagine di volo non ne hanno bisogno:
nel catalogo la chiave è già l'id della mappa.

- Nei salvataggi reali (25 file di 3 profili più la presa) pagine prese e punti
  fatti sono sempre in numero uguale, ma i profili sono quasi tutti a 0, 41 o 50
  pagine: il confronto stato per stato collega con certezza solo 6 elementi.
- Le falene di Hogsmeade hanno nell'id della pagina le coordinate arrotondate
  della cornice (`PageCollected38305951291183548` ↔ `X=383058 Y=-512911
  Z=-83548`): 4 su 5 collegate così. Nel castello no: le coordinate sono
  relative a un livello o a un oggetto genitore che il salvataggio non riporta
  (`WorldObjectDynamic` ha `ParentUID`, ma i genitori non ci sono).
- hogwarts.th.gl ha gli stessi id della mappa del salvataggio, senza id delle
  pagine. Nessun altro strumento pubblico trovato ha la tabella.
- Collegati con certezza: 8 su 50.

Proposta: per falene, bracieri e statue usare come chiave l'id della mappa,
come già per le pagine di volo. Il trova-collezionabili legge lo `State` (che
è quello che il gioco conta) e "Aggiungi" scrive `State=11`; le righe della
pagina si aggiungono solo per gli 8 elementi collegati. Lo stato 33 è stato
controllato in gioco (vedi sopra): con la sola mappa a 11 non ci sono doppioni.
Riga del braciere a 32, provata in gioco (19/12):
- La riga che il gioco usa ha lo stesso `WorldObjectUID` in profili diversi
  (Dragon8: -815693791 nel profilo 01 e nel 03). Il profilo 01 ha anche una
  riga vecchia (-1128796727) alle stesse coordinate, che il gioco non aggiorna
  mai.
- Riga presente, 33 → 32: il gioco la tiene quando risalva.
- Riga assente (zona mai caricata), inserita a 32 con i valori della presa: il
  gioco carica la zona, la tiene e non aggiunge una riga a 33. Il salvataggio
  diventa uguale alla presa vera, tranne le righe della pagina.
- A vista non c'è differenza: in tutti i casi la ciotola ha la stessa
  fiammella. Il fuoco grande compare solo al momento di Incendio.
- Per l'editor: i 15 bracieri hanno ognuno una riga a 32 in HL-03-00
  (salvataggio al 100%), da usare come tabella (UID, ParentUID, coordinate,
  ZRot). "Aggiungi" porta a 32 la riga, o la inserisce se manca. Non serve al
  conteggio, ma rende il salvataggio uguale a una presa vera: scelta di Claude,
  da confermare con il design.
- Statue e falene, controllate dai salvataggi (19/12, senza prove in gioco):
  stesso schema dei bracieri. Ogni punto della mappa ha un oggetto alle sue
  coordinate; le statue sono a 33 dove la mappa è a 3 e a 32 dove è a 11; le
  falene a 33 dove la mappa è a 3 e a 32 o 34 dove è a 11. 88 oggetti su 91
  hanno lo stesso UID in due profili diversi. Le pagine in volo hanno un
  oggetto solo dopo la presa (32).

### 4. Script di confronto

- Estende `scripts/inspect_activity_state.py` con una modalità di confronto solo
  locale: dati due salvataggi (`.sav` decompressi con `hlsaves.exe` già presente,
  oppure `.decomp`), confronta **entrambi i database** tabella per tabella (righe
  aggiunte, tolte, cambiate) e segnala se sono cambiati byte fuori dai database.
  La modalità anonima esistente resta com'è.
- Prima di ogni sessione di cattura, copia della cartella dei salvataggi: le
  catture si fanno sul gioco vero di falker47.
- Procedura per falker47: salva subito prima di prendere un elemento, prendilo,
  salva subito dopo. Rumore atteso (tempo di gioco, posizione, statistiche): lo
  script permette di escludere tabelle o colonne.
- Solo uso locale: nessun salvataggio o risultato reale nel repository.

### 5. Pagina

```
Collectibles                               612 / 699 found
[All types ▾]  [All regions ▾]  [✓ Missing only]

▾ Field Guide pages: Flying                   37 / 39
    ☐ Forbidden Forest  #12        ▶ Where
    ☐ Hogsmeade Valley  #3         ▶ Where
▸ Merlin Trials                               85 / 95
▸ Demiguise Moons                             30 / 30 ✓
▸ Vivarium chests          can't be detected in this save

[Add selected (2)]    [Add all missing of this type]
Unverified types: list only. Changes are written when you Download.
```

- Voce nel menu accanto a **Collections**. Interfaccia in inglese, come il resto
  dell'editor (scelta di Claude).
- Nomi degli elementi: "regione #numero", come Legilimens (il catalogo non ha nomi).
- **Where** apre il browser predefinito sul video al secondo giusto, tramite un
  nuovo metodo del bridge Python che accetta solo ID video del catalogo e un
  numero di secondi, e costruisce lui l'URL YouTube. Nessun URL libero.
- Dopo l'aggiunta i conteggi si aggiornano; il file cambia solo con Download,
  come nelle altre pagine.

### 6. Test

- Node (`HLSE-src/tests`, stesso loader dei test esistenti, database sintetici):
  integrità del catalogo (699 voci, chiavi uniche per tipo, video validi);
  lettura per ogni tipo, compreso "non rilevabile"; aggiunta per i tipi
  verificati che cambia esattamente le righe previste; rifiuto senza modifiche
  per i tipi non verificati; rollback su errore.
- Python: validazione del metodo che apre il video; script di confronto su
  database sintetici.
- Controllo manuale in gioco per ogni tipo abilitato (lista nel documento di
  verifica del tipo).

## Costruito (19/12/2026)

Piano breve, eseguito nel ramo `feat/collectibles-finder` (falker47: "fai
tutto", senza fermarsi a ogni passo e con poche prove in gioco):

- `scripts/generate_collectibles_catalog.py` genera
  `HLSE-src/src/client/resources/collectibles/catalog.ts` e
  `src/guide_videos.py` da Legilimens (commit fissato) e da un salvataggio di
  riferimento con le pagine della Guida prese, che resta in locale. Falene,
  bracieri e statue hanno come chiave il punto sulla mappa e come nome il posto
  letto dall'id ("Clock Tower"); regione e video solo per gli 8 collegati.
- Lettura: le regole della sezione 2, tranne falene, bracieri e statue, che si
  leggono dalla mappa (`State=11`), come le pagine in volo.
- "Aggiungi" solo per le pagine della Guida: Revelio (`ItemState='Obtained'`
  sulla sola chiave) e pagine in volo, falene, bracieri e statue (mappa a 11,
  riga dell'oggetto portata allo stato "presa" o inserita dalla tabella, righe
  della pagina per gli 8 collegati). Tutti gli altri tipi in sola lettura.
- Prova in gioco finale (19/12, 01:20): sull'ultimo salvataggio del profilo 01
  il codice dell'editor (`addCollectibles` + `generateSaveFile`) ha aggiunto
  le 10 pagine mancanti (2 in volo, 4 falene, 2 bracieri, 2 statue). Nel
  confronto cambiano solo le righe della ricetta. Il gioco lo carica e lo
  risalva tenendo tutto: 89/89 punti pagina a 11, stati degli oggetti e righe
  delle pagine invariati. Il contatore dell'area non si è potuto leggere a
  schermo (finestra del gioco più grande dello schermo catturato); che il
  contatore segua la mappa a 11 era già provato con il braciere.
- Rimandato: lo script di confronto (sezione 4) e le altre ricette.

## Deciso con falker47

- Aggiungere i collezionabili, non solo trovarli.
- "Aggiunto" = segnato come trovato; ricompense solo dove la verifica è facile.
- Pagina come nello schizzo; ordine dei tipi; tipi non verificati in sola
  lettura; niente annulla per elemento, basta il backup; crediti a Legilimens.
- Strada 1: tutto nell'editor.

## Scelte di Claude (da controllare)

- Interfaccia in inglese; nomi "regione #numero".
- Catalogo generato con uno script e commit di Legilimens fissato.
- Ricette come dati con campo `verified`, una variante per stato di partenza.
- Scrittura nel database (o nei database) che il gioco stesso cambia; tipi con
  cambi fuori dai database in sola lettura.
- Revelio verificato come gli altri tipi, senza eccezioni.
- Confronto costruito estendendo `scripts/inspect_activity_state.py`.
- Link ai video tramite metodo del bridge con ID validati.

## Rischi e punti aperti

- Forzieri dei Vivarium non rilevabili: restano "non rilevabili" finché un
  confronto non mostra dove il gioco li registra.
- Il catalogo è del 2023: contenuti aggiunti dopo non ci sono.
- Ogni tipo richiede qualche minuto di gioco di falker47 per il confronto e il
  controllo; senza quello il tipo resta in sola lettura.
- Segnare come trovato senza ricompensa potrebbe non bastare per alcune sfide del
  gioco: lo dirà il controllo in gioco, tipo per tipo.
