# Architettura

## Stato M0

Il comando vicevault-runner accetta solo doctor e check. Il coordinatore delega i controlli al provider Podman locale. La CLI lancia processi con vettori di argomenti, senza shell. Ogni prova crea in /tmp una directory privata con un input sintetico corrotto e un secondo file sentinella. Solo il primo viene richiesto come bind mount. Il runner elimina esclusivamente la propria directory al termine normale o dopo errore gestito.

Il worker controlla ambiente e limiti prima di invocare FFprobe e FFmpeg. Il file MP4 sintetico rimane nel tmpfs del container. Al runner torna una riga di testo validata. Il tempo massimo richiesto a Podman è 45 secondi, il contesto esterno dura 60 secondi. Una lettura oltre 8 KiB per canale genera errore.

## Destinazione

Un monolite Go servirà React e TypeScript compilati localmente e userà SQLite locale con WAL e migrazioni. Scanner incrementale e coda persistente con precedenza per il player. Gli originali saranno in sola lettura. Cache ricostruibile e conversioni permanenti avranno directory distinte.

Un secondo servizio con identità Unix separata gestirà il runtime. Prima di accettare media reali occorrono socket Unix autenticato, elenco delle radici protetto, risoluzione tramite openat2 e verifica della stabilità dell'input fino al mount. Il web potrà richiedere esclusivamente ID e preset consentiti. Il runner controllerà i vincoli autonomamente. L'interfaccia IsolationProvider di M0 copre solo diagnostica e collaudo.

Ogni elaborazione futura dovrà verificare il proprio isolamento prima del decoder. Il risultato di una vecchia prova non autorizza nuovi job. In caso di errore il catalogo potrà rimanere disponibile senza elaborazione o fallback diretto.

## Prima integrazione del catalogo

cmd/vicevault incorpora gli asset React con embed e serve solo il loopback IPv4. Il frontend TSX viene compilato separatamente. La versione offline usa binding cgo minimi per SQLite con librerie condivise di sistema. Una connessione SQLite serializzata, statement parametrizzati, WAL e migrazione tramite user_version. Scritture scanner a blocchi di 128 record. Il processo di scansione usa directory aperte e openat senza seguire link. Non invoca il runner. Le API attuali sono descritte in docs/catalog-api.md.
