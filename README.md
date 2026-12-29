# ViceVault · catalogo locale in sviluppo

## Avvio rapido

Su Linux amd64 con Go ≥ 1.24, GCC, libc e libsqlite3.so.0 (pacchetto Debian libsqlite3-0). Avviare da utente normale.

```sh
./start.sh --demo
```

Aprire **http://127.0.0.1:8080**. Accesso diretto senza password per gli utenti del PC. In **Librerie** premere **Aggiungi** accanto a footage. Il profilo demo usa .cache/demo con database separato e sette file vuoti. Arresto con Ctrl+C. Non eseguire due istanze sulla stessa porta.

Per il catalogo normale avviare con `./start.sh`. Le nuove radici vanno autorizzate localmente passando percorsi assoluti come argomenti allo script. Esempio:

```sh
./start.sh "/mnt/disco1/video" "/mnt/disco2/video"
```

Le librerie già aggiunte restano registrate in data/library.sqlite e possono essere riscansionate anche dopo il riavvio senza argomenti. La rimozione dal catalogo cancella i metadati associati dopo conferma. I file restano sul disco. Con la pagina attiva, ViceVault controlla ogni 10 secondi se le librerie sono raggiungibili. I video e i soggetti dei dischi scollegati spariscono dal catalogo e tornano quando viene riconosciuta la stessa cartella. In **Librerie** restano visibili i percorsi offline. Se il nuovo disco usa lo stesso percorso, verifica che sia la stessa libreria prima di usare **Ricollega**. Non usare il prototipo come unica copia di metadati importanti.

**Migrare una libreria a un percorso diverso**

1. A ViceVault spento, salva una copia di `data/library.sqlite`. Copia tutta la cartella sul nuovo disco, comprese le immagini dei soggetti, mantenendo nomi e sottocartelle. Verifica la copia prima di eliminare gli originali.
2. Avvia con `./start.sh "/mnt/disco2/video"` indicando la nuova radice. Lascia la vecchia libreria nel catalogo anche se offline. Evita di premere **Aggiungi** per la destinazione.
3. In **Librerie**, apri **Migra libreria** sulla vecchia voce e premi **Confronta** accanto alla nuova cartella. Il confronto usa percorso relativo e dimensione in byte. Due file diversi della stessa dimensione allo stesso percorso risultano identici. Le date possono cambiare.
4. Controlla il riepilogo. Un file rinominato risulta mancante al vecchio percorso e nuovo al nuovo percorso. I file mancanti conservano i metadati e diventano indisponibili. I nuovi ricevono nuovi ID. Un file allo stesso percorso con dimensione diversa o l’assenza di corrispondenze impedisce la conferma.
5. Con **Conferma migrazione** ViceVault ripete il confronto e aggiorna solo il catalogo. I video riconosciuti conservano ID, voti, tag, momenti e cronologia. Se la copia cambia, ripeti il confronto.

In **Soggetti**, apri un profilo e usa **Carica foto** o **Carica banner**. ViceVault salva le immagini come `cover.jpg` e `banner.jpg` direttamente nella cartella del soggetto sul disco della libreria. Un nuovo caricamento sostituisce il JPEG omonimo. Il disco deve essere collegato e la cartella scrivibile. Senza personalizzazioni, ViceVault cerca `cover` e `banner` nella cartella originale del soggetto con estensione .jpg, .jpeg, .png o .webp. Se il disco rimontato risulta offline, verifica il percorso e usa Ricollega in Librerie solo se il contenuto è quello originale.

In Home, **Video del giorno** propone un video disponibile, esclusi i «Non mi piace». **Mostra un altro** compare quando ci sono alternative. La scelta è condivisa da tutto il catalogo e resta salvata fino alla mezzanotte locale, salvo rimozione, indisponibilità o voto negativo.

Nel lettore premi **★ Salva momento** per conservare la posizione corrente. In **Momenti** puoi cercare le scene per nome o tag, riaprirle dalla miniatura e rimuoverle singolarmente. La raccolta è indipendente dai voti sui video. Il catalogo salva il minutaggio in millisecondi e rigenera le miniature in memoria. I momenti restano elencati con il disco offline. Seguono il percorso del video nella libreria, quindi dopo una rinomina non vengono trasferiti automaticamente e un file sostitutivo allo stesso percorso li eredita. Rimuovere una libreria dal catalogo cancella anche i suoi momenti.

In **Esplora** scorri i fotogrammi casuali dei video disponibili, esclusi i «Non mi piace». Seleziona un fotogramma per riprodurre il video da quel punto. Chiudi il lettore con Esc o **Chiudi** per tornare alla griglia. **Rimescola** riparte da zero. Le miniature restano in memoria finché rimani nella vista. Servono file riproducibili dal browser.

Il catalogo legge nomi, dimensioni e date. Il lettore usa i codec del browser, senza conversioni. I file vuoti della demo non sono riproducibili. I riquadri del catalogo sono segnaposto. Accesso LAN e cestino fisico non disponibili. Privacy Mode (Alt+P) nasconde la vista del dispositivo. L’avvio in privacy è configurabile in Librerie. Pulsante IT/EN per la lingua.

## Riscopri il tuo archivio

In Home trovi **Soggetto del giorno** e fino a dieci video casuali. **Rimescola** cambia i suggerimenti. Il soggetto resta lo stesso fino alla mezzanotte locale se ha ancora video disponibili. I suggerimenti escludono video offline e «Non mi piace».

In **Librerie → Cronologia di visione**, attiva **Registra le visualizzazioni** per vedere anche queste sezioni quando ci sono risultati.

- **Continua a guardare** riparte dall’ultima posizione se hai visto meno del 95% del video secondo la barra di avanzamento.
- **Mai guardati** mostra i video senza riproduzioni registrate.
- **Dimenticati da tempo** propone video che non apri da almeno 30 giorni.
- **Preferiti che non guardi da mesi** propone i video con voto positivo che non apri da almeno 90 giorni.

La cronologia è disattivata inizialmente. Quando è attiva, il catalogo locale conserva per ogni video soltanto data e ora dell’ultima visione, posizione e durata. Chi accede al catalogo può consultarle. Il lettore aggiorna la posizione ogni 10 secondi, alla pausa e alla chiusura. Le anteprime, le pose, la griglia Video Wall e la rotazione automatica di Roulette sono escluse. In Roulette la registrazione inizia con **Resta qui**.

Disattivare la cronologia nasconde le sezioni personali e sospende le registrazioni. **Cancella cronologia** elimina i progressi dell’intero catalogo senza modificare voti, Momenti o file. La cancellazione lascia invariata l’impostazione di registrazione.

## Video Wall

Apri **Video Wall** per vedere quattro video in loop, senza audio, da punti casuali. Sono esclusi i video offline e i «Non mi piace». Se i file riproducibili sono pochi, lo stesso video può comparire più volte. **Rimescola** riparte da una nuova griglia 2 × 2. Un clic apre il lettore al punto scelto, con l’audio inizialmente disattivato. La griglia si ferma mentre guardi il video o cambi scheda.

Dopo tre secondi di riproduzione fluida si abilita la griglia 3 × 3. Una nuova verifica su nove video permette di selezionare 4 × 4. Il browser misura la frequenza di aggiornamento dell’interfaccia e i fotogrammi persi, oppure l’avanzamento dei video quando i contatori non sono disponibili. Dopo due verifiche insufficienti consecutive o 20 secondi di caricamento incompleto, le griglie grandi si riducono di un livello.

## Roulette

Scegli **Roulette** nel menu, imposta 15, 30 o 60 secondi e premi **Avvia Roulette**. Il lettore sceglie un punto casuale di un video disponibile, esclude i «Non mi piace» e privilegia un video diverso dal precedente. Se il browser blocca l’avvio automatico, premi ▶.

Il conto alla rovescia avanza con il video. Le pause e i salti nella timeline non consumano l’intervallo. Se il video termina prima, la rotazione passa subito al successivo. **Successivo** cambia subito scena. **Resta qui** lascia proseguire il video senza altri cambi e permette di aprire Modalità Scatti. **Riprendi rotazione** riavvia l’intervallo dal punto corrente. Puoi salvare un momento anche durante la rotazione.

## Modalità Disegnatore

Apri **Disegnatore** dal menu per cambiare video a ogni posa, oppure da una scheda per restare su quel video. Puoi anche cercare un video nelle impostazioni. Il sorteggio esclude i video non disponibili e i «Non mi piace». Se possibile evita di ripetere il video precedente.

Prima di iniziare, apri **Filtro soggetti** e seleziona uno o più nomi. Puoi cercare per soggetto o percorso della libreria. Senza selezione, il sorteggio comprende anche i video privi di soggetto. Se hai aperto il Disegnatore da un singolo video, premi **Usa video casuali** per mostrare il filtro. Con **Azzera filtro** puoi tornare alla scelta di un video fisso.

**Avvisi sonori** è disattivato all’apertura. Puoi attivarlo e silenziarlo sia nelle impostazioni sia durante la sessione. Nelle fasi più lunghe di 5 secondi, un tono breve avverte quando ne restano 5. Due note ascendenti segnalano la nuova posa, il cambio di fase in Memoria o la fine della Scuola di disegno. Gli avvisi usano l’audio del browser e i video delle pose restano muti.

Scegli un esercizio. Per Libera e Memoria premi **Inizia**. Per la Scuola di disegno premi **Anteprima delle 18 pose**.

- **Libera** ripete pose da 1 a 86400 secondi fino alla chiusura.
- **Scuola di disegno** propone 18 pose in 35 minuti di disegno, escluse pause e caricamenti. Le prime 10 durano 30 secondi ciascuna, le successive 5 durano 2 minuti, poi 2 da 5 minuti e una finale da 10 minuti. Al termine puoi ancora consultare la cronologia e salvare i riferimenti.
- **Memoria** mostra una posa per 15 secondi e la nasconde per 60 secondi. Poi riappare la stessa immagine per il confronto, senza limite di tempo. Premi **Successiva** quando hai finito. La freccia destra anticipa il passaggio alla fase seguente.

Il fotogramma casuale resta fermo e senza audio per disegnare su carta. Puoi mettere in pausa, passare alla posa successiva con la freccia destra o tornare alle impostazioni. Durante il conto alla rovescia viene precaricata una sola posa successiva. Se il caricamento richiede più tempo, la posa corrente resta visibile fino al cambio. Premi **▶ Apri video** in alto oppure fai clic sul fotogramma per avviare il filmato dal momento mostrato. Con **Torna alla posa** ritrovi il fotogramma di riferimento e con **Riprendi** riavvii il timer dal tempo rimasto. Cambiare scheda mette il timer in pausa. La cronologia dura fino alla chiusura della sessione o al ritorno alle impostazioni.

### Anteprima della Scuola di disegno

Controlla le 18 foto prima di partire. Ogni riquadro indica numero della posa e durata. Fai clic per ingrandire, usa ← e → per sfogliare e **Tieni** per passare alla foto seguente. Le foto che lasci nella griglia sono già confermate. **Sostituisci** cambia solo quella posa, rispettando la scelta del video o dei soggetti. Se la sostituzione fallisce resta la foto precedente. **Riprova mancanti** cerca le anteprime non ancora disponibili.

Quando tutte le foto sono pronte, **Inizia sessione** avvia il timer. La sequenza usa i video e i minutaggi scelti nello stesso ordine. Le miniature sono temporanee. Tornando alle impostazioni si scarta la selezione.

### Strumenti per le pose

Premi **B** o **Bianco e nero** per alternare colore e scala di grigi senza fermare il timer. La scelta vale per tutte le pose della sessione, inclusa la cronologia. Il lettore e i JPEG mantengono i colori originali.

Premi **S** o **Silhouette** per ridurre la posa a due toni. Il Disegnatore stima la soglia di luminosità per ogni fotogramma e usa i bordi per scegliere il colore di sfondo. Regola **Soglia** per cambiare la separazione, **Inverti** per scambiare bianco e nero e **Auto** per azzerare le correzioni. Il filtro distingue le zone chiare da quelle scure, quindi può includere elementi dello sfondo. Premi di nuovo **S** per tornare alla vista precedente. Le regolazioni durano per la sessione e non modificano i JPEG.

Premi **G** o **Griglia** per sovrapporre una guida alla posa. Scegli **3 × 3**, **4 × 4** o **8 × 8** per dividere i lati in parti uguali. **Quadretti** mantiene le celle quadrate anche nei video verticali. Regola **Opacità** per attenuare le linee. La guida si può combinare con Bianco e nero e Silhouette. Scompare durante il disegno a memoria e non compare nei JPEG.

Premi **M** o **Specchio** per ribaltare orizzontalmente la posa. Premi di nuovo per tornare alla vista originale. La scelta vale anche per le pose successive e per la cronologia della sessione. Il lettore e i JPEG conservano l’orientamento originale.

Per ingrandire fino a **8×**, usa la rotella sul dettaglio, allarga due dita sulla posa oppure premi **+** e **−**. Trascina per spostarti. Premi **0** o fai clic sulla percentuale per tornare alla vista intera. Un clic semplice apre ancora il video. La griglia segue lo zoom. Ogni cambio di posa ripristina la vista intera. Lo zoom lascia invariati i JPEG e il timer.

Usa **Precedente**, **Successiva**, le frecce ← e → o il menu delle pose per rivedere i riferimenti. Il timer si ferma mentre sfogli la cronologia. **Torna alla posa** riporta alla posa più recente, poi **Riprendi** fa ripartire il conto alla rovescia.

**★ Salva riferimento** aggiunge video e minutaggio a **Momenti**. Per conservare una copia del fotogramma anche senza il video originale, premi **↓ JPEG**. Il download mette in pausa il timer.

## Fotografo

Nel lettore o in Modalità Scatti premi **F** o **Fotografo**. In Roulette scegli prima **Resta qui**. Il video va in pausa e la galleria riceve fino a 11 scatti in ordine cronologico, uno ogni 100 ms da mezzo secondo prima a mezzo secondo dopo il punto scelto. Vicino agli estremi del video la raffica è più breve.

Le stelle numerate indicano i tre scatti con la maggiore nitidezza stimata dal contrasto dei dettagli. A parità di punteggio ha la precedenza lo scatto più vicino al momento scelto. Sono già selezionati per il download. Puoi cambiare la selezione o ripetere la raffica. Gli scatti precedenti e le loro selezioni rimangono nella galleria temporanea fino al limite di 120 immagini.

## Modalità Scatti

Apri **Modalità Scatti** sotto il video del giorno o da una scheda del catalogo. Il video deve essere disponibile e riproducibile nel browser. **Scatta ora** aggiunge il fotogramma corrente alla galleria. Per estrarre più immagini usa una delle tre modalità.

- **Casuale** distribuisce il numero di scatti scelto lungo la porzione indicata, scegliendo un istante casuale per ogni segmento.
- **Intervallo** parte da **Da** e avanza del numero di secondi scelto fino a **A** escluso. Lascia vuoto il termine per arrivare alla fine del video.
- **Manuale** accetta tempi separati da virgole, ad esempio `00:05, 02:15, 01:04:30`. Sono ammessi secondi, minuti e secondi oppure ore, minuti e secondi.

La galleria contiene fino a 120 immagini JPEG con lato lungo fino a 4096 pixel. In modalità casuale, **Preferisci fotogrammi nitidi** confronta fino a tre fotogrammi a distanza di 150 ms nella stessa porzione. Disattiva questa opzione per velocizzare la generazione. **Rigenera e sostituisci** rimpiazza la galleria al primo nuovo scatto riuscito. **Interrompi** conserva quanto già generato. Apri una miniatura e usa le frecce o premi sul minutaggio per tornare al video. Seleziona le immagini e premi **Scarica** per ottenere un JPEG o uno ZIP. L’app non salva automaticamente gli scatti. Chiudere la modalità, cambiare video o attivare Privacy Mode cancella la galleria.

## Sviluppo

Le [idee per ViceVault](docs/idee.md) raccolgono le proposte da riprendere.

### Git locale

La cronologia è in `.vicevault-git/`. Dalla radice del progetto puoi consultarla anche quando `.git` è in sola lettura.

```sh
./git-local status
./git-local log --oneline --graph --decorate
./git-local show --stat HEAD
```

Per usare anche `git status` e gli strumenti che cercano `.git`, esegui una volta questi comandi dalla radice del progetto nel terminale del PC. Se `.git` è assente, viene creato un file che punta alla cronologia esistente. Se il percorso è già occupato, resta intatto e puoi continuare a usare `./git-local`.

```sh
if [ -f .vicevault-git/HEAD ] && [ ! -e .git ] && [ ! -L .git ]; then
    (set -C; printf '%s\n' 'gitdir: .vicevault-git' > .git)
fi
git status
```

Per ogni attività che modifica il progetto, crea un commit dedicato dopo le verifiche, come indicato in [AGENTS.md](AGENTS.md).

`make test` compila e verifica Go. React e ReactDOM 17.0.2 UMD sono inclusi con licenza MIT in cmd/vicevault/public. Il bundle è già pronto. Per ricompilare dopo modifiche TSX eseguire `cd web && npm install && npm run build` con Node e accesso al registro npm. esbuild traspila senza controllo statico completo dei tipi. Nessuna dipendenza npm a runtime. Con Node 22.18 o successivo eseguire `node web/frames.test.mjs` per i test della modalità Scatti.

Il laboratorio M0 è separato dal server web. [API](docs/catalog-api.md) · [Sicurezza](SECURITY.md) · [Roadmap](ROADMAP.md)

## Verifica su Debian e Parrot

Servono Go 1.24 o successivo, Make, GCC per il race detector, Podman locale rootless, crun, uidmap, intervalli subuid e subgid, cgroup v2 con delega CPU, memoria e PID, seccomp e un profilo AppArmor in enforcement se abilitato. Usare una sessione utente ordinaria senza sudo. Nessuna libreria da configurare.

Su host con AppArmor attivo, caricare il profilo dedicato prima del collaudo. Solo il caricamento nel kernel richiede privilegi amministrativi. Il profilo rimane caricato fino al riavvio o alla rimozione manuale. Ripetere dopo ogni modifica al profilo.

```sh
sudo /usr/sbin/apparmor_parser -r -T containers/media-worker/profiles/vicevault-m0
```

Eseguire poi come utente normale.

```sh
make test && make image && make check
```

- `make test` compila i due comandi, esegue vet e test Go con race detector. Non usa la rete.
- `make doctor` controlla il runtime. È incluso in `make image`.
- `make image` richiede accesso a Docker Hub e ai repository Debian per la prima preparazione. Il contesto di build contiene solo Containerfile e binario statico. L'ID locale viene salvato in runtime/worker.id.
- `make check` usa solo l'immagine locale identificata dall'ID, con pull disattivato. È ripetibile offline. Non eseguire il binario worker direttamente sull'host.

Un esito positivo riporta `PASS synthetic_ms=...` e lo stato del requisito AppArmor. Il tempo misura la codifica di due secondi sintetici a 720p, senza startup del container o probe. Non misura lo streaming HLS.

Se compare BLOCKED, consultare [SECURITY.md](SECURITY.md). Non passare a Podman rootful e non disabilitare filtri o profili. Conservare l'output degli errori senza pubblicare dettagli privati.

[Architettura](ARCHITECTURE.md) · [Piano](ROADMAP.md) · [Registro delle prove](docs/verification.md)

### Diagnosi del profilo

Se la scrittura in attr/apparmor/exec restituisce ENOENT, verificare il caricamento del profilo con il comando apparmor_parser indicato sopra e lanciare `make check-profile` come utente normale. Il target usa sudo soltanto per cercare il nome esatto nella lista dei profili del kernel. Se la verifica riesce, esegue il test rootless con l'immagine esistente. Se ENOENT persiste, distinguere la visibilità del profilo dal contesto del worker rispetto al contesto host prima di modificare la policy.

## Collaudo esteso M0 con AppArmor

Con il profilo vicevault-m0 già caricato, dalla radice del progetto e senza sudo:

```sh
make image && make audit
```

Dopo la prima build è sufficiente ripetere `make audit`. Il target esegue il test multimediale normale e poi avvia un secondo worker su dati sintetici. Il secondo processo conferma i controlli interni e attende 30 secondi senza avviare decoder. Podman deve terminarlo dopo 6 secondi. Il test esige il segnale di disponibilità, uscita 137 o 255 (conmon), durata complessiva fra 5 e 9 secondi, scomparsa del PID osservato tramite procfs, scomparsa del container identificato dal suo ID completo e contenuto della fixture invariato. Un avvio molto lento può far fallire la finestra temporale.

Il test legge anche podman inspect mentre il container è in esecuzione. Il rapporto descrive la configurazione di Podman. Non sostituisce una verifica di connettività o dei dispositivi effettivi nel namespace del kernel. Nessun comando di pulizia globale viene eseguito.

## Carico e profilo persistente

Il profilo aggiornato consente la lettura di cpu.stat e memory.current. Ricaricarlo prima di eseguire il test. Per installarlo in modo persistente usare da utente normale:

```sh
make install-profile && make image && make load
```

L'installer usa sudo per installare solo /etc/apparmor.d/vicevault-m0 e caricarlo. Richiede il servizio AppArmor abilitato e rifiuta di sovrascrivere un profilo diverso. Controllare con make check-profile al prossimo avvio senza ricaricarlo manualmente. Per una prova temporanea usare invece il comando apparmor_parser della sezione iniziale, poi make image && make load.

Il test avvia quattro attività CPU per tre secondi e mantiene 64 MiB di pagine in memoria. Misura l'aumento di nr_throttled e legge memory.current dell'intero cgroup. Su una macchina già satura o limitata a un core il throttling potrebbe non essere osservabile. Non induce OOM né esaurimento dei PID.

## Verifica combinata M0 (Linux amd64)

Con il profilo aggiornato già attivo, eseguire `make verify-m0` senza sudo. In sequenza esegue test Go, build immagine, prova di sostituzione del percorso via pipe, collaudo multimediale, timeout e carico. Si ferma al primo errore. Per ripetere soltanto la prova di trasporto dopo la build usare `make pipe-test`.

La prova apre un campione casuale di 64 KiB mediante openat2, lo rinomina e sostituisce il percorso con un link simbolico a un campione diverso. Il runner legge il descrittore originale e invia tramite stdin una sezione limitata. Il worker controlla che il segnaposto /input/media sia vuoto e restituisce il digest dei byte ricevuti. Non sono accettati file scelti dall'utente. Il digest riguarda esclusivamente la fixture. La prova non include il seeking né l'analisi multimediale della pipe.
