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

Le librerie già aggiunte restano registrate in data/library.sqlite e possono essere riscansionate anche dopo il riavvio senza argomenti. La rimozione dal catalogo cancella i metadati associati dopo conferma. I file restano sul disco. Stato online verificato all’avvio e al rescan. I cambi di dispositivo/inode possono richiedere una futura procedura di riassociazione. Non usare il prototipo come unica copia di metadati importanti.

In Soggetti, la copertina viene letta dalla cartella del soggetto nella libreria. Usa cover.jpg, cover.jpeg, cover.png o cover.webp. Se il disco rimontato risulta offline, verifica il percorso e usa Ricollega in Librerie solo se il contenuto è quello originale.

In Home, **Video del giorno** propone un video disponibile, esclusi i «Non mi piace». **Mostra un altro** compare quando ci sono alternative. La scelta è condivisa da tutto il catalogo e resta salvata fino alla mezzanotte locale, salvo rimozione, indisponibilità o voto negativo.

Il catalogo legge nomi, dimensioni e date. Il lettore usa i codec del browser, senza conversioni. I file vuoti della demo non sono riproducibili. I riquadri del catalogo sono segnaposto. Accesso LAN e cestino fisico non disponibili. Privacy Mode (Alt+P) nasconde la vista del dispositivo. L’avvio in privacy è configurabile in Librerie. Pulsante IT/EN per la lingua.

## Modalità Disegnatore

Apri **Disegnatore** dal menu per cambiare video a ogni posa, oppure da una scheda per restare su quel video. Puoi anche cercare un video nelle impostazioni. Il sorteggio esclude i video non disponibili e i «Non mi piace». Se possibile evita di ripetere il video precedente.

Scegli da 1 a 86400 secondi e premi **Inizia**. Il fotogramma casuale resta fermo e senza audio per disegnare su carta. Puoi mettere in pausa, passare alla posa successiva con la freccia destra o tornare alle impostazioni. Durante il conto alla rovescia viene precaricata una sola posa successiva. Se il caricamento richiede più tempo, la posa corrente resta visibile fino al cambio. Premi **▶ Apri video** in alto oppure fai clic sul fotogramma per avviare il filmato dal momento mostrato. Con **Torna alla posa** ritrovi il fotogramma di riferimento e con **Riprendi** riavvii il timer dal tempo rimasto. La sessione continua fino alla chiusura. Cambiare scheda mette il timer in pausa. Nessun fotogramma viene salvato.

## Modalità Scatti

Apri **Modalità Scatti** sotto il video del giorno o da una scheda del catalogo. Il video deve essere disponibile e riproducibile nel browser. **Scatta ora** aggiunge il fotogramma corrente alla galleria. Per estrarre più immagini usa una delle tre modalità.

- **Casuale** distribuisce il numero di scatti scelto lungo la porzione indicata, scegliendo un istante casuale per ogni segmento.
- **Intervallo** parte da **Da** e avanza del numero di secondi scelto fino a **A** escluso. Lascia vuoto il termine per arrivare alla fine del video.
- **Manuale** accetta tempi separati da virgole, ad esempio `00:05, 02:15, 01:04:30`. Sono ammessi secondi, minuti e secondi oppure ore, minuti e secondi.

La galleria contiene fino a 120 immagini JPEG con lato lungo fino a 4096 pixel. In modalità casuale, **Preferisci fotogrammi nitidi** confronta fino a tre fotogrammi a distanza di 150 ms nella stessa porzione. Disattiva questa opzione per velocizzare la generazione. **Rigenera e sostituisci** rimpiazza la galleria al primo nuovo scatto riuscito. **Interrompi** conserva quanto già generato. Apri una miniatura e usa le frecce o premi sul minutaggio per tornare al video. Seleziona le immagini e premi **Scarica** per ottenere un JPEG o uno ZIP. L’app non salva automaticamente gli scatti. Chiudere la modalità, cambiare video o attivare Privacy Mode cancella la galleria.

## Sviluppo

Le [idee per ViceVault](docs/idee.md) raccolgono le proposte da riprendere.

La cartella .git è in sola lettura in questo ambiente. La cronologia locale del progetto è in `.vicevault-git/` e si consulta dalla radice con `./git-local status` e `./git-local log --oneline`. Per le prossime modifiche usare `./git-local add` sui file interessati e `./git-local commit` dopo le verifiche.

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
