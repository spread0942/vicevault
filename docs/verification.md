# Registro M0 — 24 dicembre 2026

Ambiente osservato nella sessione di sviluppo, Parrot 7.4, Linux amd64, Go 1.24.4, Podman 5.4.2, crun 1.21. Cgroup v2 e AppArmor presenti. Node e npm assenti dal PATH. La directory .git è esposta in sola lettura e non viene riconosciuta da Git. Per compilare il laboratorio è disattivata l'inclusione dei metadati VCS.

| Prova | Risultato |
|---|---|
| Compilazione statica Go e go vet | Superati |
| go test -race ./... | Superato per entrambi i pacchetti |
| Rifiuto provider indisponibile, validazione argomenti, limite risposta e parser stato processo | Superati con dati sintetici |
| Sintassi shell script build | Superata |
| make doctor e make check | Bloccati prima della creazione dei job. Podman non può creare /run/user/1000/libpod |
| Podman con storage VFS e runtime temporanei | newuidmap non può scrivere uid_map. NoNewPrivs attivo nella sessione |
| Build OCI, prove interne e benchmark FFmpeg | Non eseguiti |

Nessuna conclusione sull'effettiva configurazione rootless del desktop esterno. Ripetere la sequenza del README nella sessione destinata al runner. Annotare versione runtime, ID immagine, profilo AppArmor effettivo, esito di ogni prova e tempi di almeno tre esecuzioni. Non usare dati personali.

## Prova dal terminale desktop

Il controllo JSON dei prerequisiti e la build OCI sono riusciti (immagine 1494256d4ae0). Podman ha rifiutato la combinazione di --dns=none e --network=none prima di avviare il worker. Rimossa l'opzione DNS nel runner, aggiunto un test di regressione. Ripetere solo `make check`.

Il tentativo successivo ha raggiunto il runtime OCI, che ha negato l’esecuzione di vv-worker. Riprodotto il modo 0700 nella directory di build con umask 077. Lo script ora imposta 0555 solo sul binario e il Containerfile verifica esecuzione e assenza di scrittura come UID 65532. Serve una nuova build.

La build 825090c5b6db ha superato la verifica dei permessi. Il worker è partito e ha rifiutato il controllo AppArmor prima di FFprobe. Il messaggio precedente non indicava il profilo effettivo. Il nuovo profilo vicevault-m0 è stato compilato offline con apparmor_parser -Q -T. Caricamento e verifica runtime ancora da eseguire.

La build 917075b7d11f è riuscita ma Podman rootless ha rifiutato il parametro apparmor prima dell'avvio (125). Il nuovo bootstrap richiede al kernel la transizione al prossimo exec. Da verificare sul desktop con profilo caricato.

Immagine 1fb1ccf806b0 sul desktop. Il bootstrap ha aperto attr/apparmor/exec ma la scrittura del nome ha restituito ENOENT. Visibilità del profilo da verificare. Nessuna prova di elaborazione completata.

## Primo collaudo riuscito sul desktop

Risultato comunicato dall'utente dopo il caricamento manuale del profilo e make check-profile, senza nuova build. Host e worker hanno confermato vicevault-m0 (enforce). PASS synthetic_ms=961 apparmor_required= true.

Il worker ha verificato UID/GID 65532, capability azzerate, seccomp in modalità filtro, NoNewPrivs, assenza di interfacce diverse da loopback, valori cgroup (1 CPU, 512 MiB, swap 0, 64 PID), assenza dei percorsi sentinella e mount controllati in sola lettura. Apertura in scrittura dell'input negata. Allocazione di 17 MiB su tmpfs da 16 MiB respinta con ENOSPC. FFprobe ha restituito 1 sul campione corrotto e 0 sulla clip sintetica H.264/AAC.

Un solo campione di codifica di 2 s a 720p25. Nessuna misura di decodifica di un originale, HLS o latenza complessiva. Restano aperte le verifiche indipendenti in ROADMAP.md. Il caricamento manuale non garantisce persistenza dopo riavvio.

## Collaudo esteso predisposto

Il parser di podman inspect è verificato su JSON sintetico con casi di rete host, mount aggiuntivo, percorso errato, input scrivibile, privilegi e dispositivi. Il test reale TestLiveIsolation richiede make audit e non viene eseguito da make test. Esito sul desktop ancora da registrare.

Immagine e8df0a6e97be. Seconda codifica sintetica riuscita in 883 ms con AppArmor richiesto. Il log ricevuto termina prima di TestLiveIsolation. Per riprendere solo la seconda prova usare `make audit-only`.

Il primo audit ha ricevuto READY e codice 255 dopo 5,977 s. Il vecchio test richiedeva 137 e si è fermato prima della verifica della rimozione. In conmon 2.1.12 il ramo timeout mantiene exit_status a -1 (https://github.com/containers/conmon/blob/v2.1.12/src/conmon.c#L441-L457). Il test aggiornato verifica anche la scomparsa del PID. Non osserva direttamente il segnale.

TestLiveIsolation superato sul desktop con immagine e8df0a6e97be. Durata misurata 6,719 s, totale test 8,38 s. Confermati i campi inspect previsti, scomparsa PID e container, fixture invariata. Il log non specifica il codice di uscita accettato.

Il nuovo test di carico richiede un'immagine aggiornata e due letture aggiuntive consentite da AppArmor. Compilazione del profilo e test Go riusciti, prova live bloccata prima del lancio dalla directory runtime in sola lettura della sessione di sviluppo.

## Carico e risoluzione dei percorsi

Desktop, immagine a09f105bebac. Installazione completata e profilo vicevault-m0 in enforcement. TestLiveLoad superato in 6,16 s totali. Durante i tre secondi di carico nr_throttled è aumentato di 31 e memory.current valeva 67 MiB arrotondati per difetto. Non dimostra il limite massimo di memoria o PID. Verificare la persistenza dopo un normale riavvio con make check-profile senza ricaricamento manuale.

Sessione di sviluppo Linux amd64. Superati make test e cinque ripetizioni con race detector di internal/mediafs. Verificati traversal, symlink anche intermedi, hard link, FIFO, directory, apertura in sola lettura e stabilità del descrittore dopo sostituzione del percorso. Prova concorrente con 500 cicli di sostituzione e 1000 tentativi di apertura per esecuzione. Il prototipo rifiuta i mount annidati. Non è integrato nel bind mount Podman. Il descrittore protegge l'identità dell'inode, non impedisce modifiche in-place da parte di altri processi.

TestPinnedPipe su Linux amd64. Superata la parte locale di risoluzione e confronto dopo sostituzione. La variante live richiede VV_PIPE_TEST=1 tramite make pipe-test. Nella sessione di sviluppo si è fermata a podman info per runtime in sola lettura. Verificare su desktop con nuova immagine.

## Suite completa sul desktop — make verify-m0

Log fornito dall'utente, immagine sha256:9b55f11cc2f9a6adcc57435466b1904b4a83a7e0a4eb34992ddb9770e05de4c0. Tutti i target della suite sono riusciti nella stessa esecuzione.

| Prova | Risultato |
|---|---|
| Test Go, vet e build OCI | Superati |
| TestPinnedPipe | Digest originale confermato dopo sostituzione con symlink, senza bind dell'input |
| Codifica sintetica con AppArmor | 1118 ms per 2 s a 720p25 |
| TestLiveIsolation | 5,913 s fino all'uscita, PID e container rimossi, campione invariato |
| TestLiveLoad | 30 periodi di throttling e 68 MiB contabilizzati |

La pipe e la codifica sono prove distinte. La suite non verifica la decodifica di un video tramite pipe, il seeking o la persistenza dopo riavvio. I tre tempi di codifica registrati su build diverse sono 961, 883 e 1118 ms.

## Primo catalogo web

make test superato con test HTTP in memoria, SQLite su disco temporaneo e file sintetici. Test di account, CSRF/Host, sessioni, radici non autorizzate, sei estensioni, symlink, soggetto, tag automatici e manuali, preferenze, offline, riapertura del database e rimozione dal catalogo. Prova simulata Node del rendering della vista e del mascheramento privacy con hook simulati. Non è un test DOM. Bind TCP negato dalla sandbox e Firefox headless terminato all'avvio. Mancano prove end-to-end su browser e dispositivi reali.

Accesso locale diretto. Test HTTP aggiornati per verificare stato e modifica catalogo senza cookie, vecchie rotte rimosse e riapertura di un database con account preesistente.
