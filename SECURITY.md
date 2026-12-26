# Sicurezza del prototipo

Consideriamo ostili contenuti, nomi, link, metadati e output dei decoder. M0 ammette esclusivamente fixture create internamente. Si assume affidabile l'utente di sviluppo, inclusi eseguibili, configurazione Podman, hook OCI, immagine e file runtime/worker.id. Un ID locale impedisce la risoluzione di un tag variabile durante il test, ma non certifica l'origine della build. La base Debian e i pacchetti non sono ancora fissati per digest e versione.

## Controlli predisposti

- Rifiuto di root, Podman remoto forzato off, verifica di rootless, cgroup v2 e seccomp. Diagnostica inattesa su stderr trattata come errore.
- UID/GID 65532 nel worker, capability rimosse, no-new-privileges, seccomp di sistema, verifica dello stato AppArmor quando richiesto. Il runner richiede esplicitamente vicevault-m0 se AppArmor è attivo. Il worker verifica nome e modalità prima dei decoder. Il test di scrittura ammette anche EACCES con AppArmor, mantenendo obbligatoria la verifica indipendente del mount in sola lettura.
- Rete none, controllo interfacce, IPC senza shm, root filesystem in sola lettura e tmpfs da 16 MiB con tentativo di allocazione oltre quota.
- Verifica del mount di input in sola lettura con apertura in scrittura senza troncamento. Controllo di assenza della sentinella e di due percorsi socket comuni.
- Lettura dei valori cgroup relativi a CPU, memoria, swap e PID. Verifica del rifiuto del campione corrotto e probe di una clip generata nel worker.

Questi controlli sono nel codice. Per sapere quali sono stati eseguiti vedere il [registro](docs/verification.md).

## Limiti

La lista delle interfacce non prova da sola l'assenza di connettività. I valori cgroup non sostituiscono le prove sotto carico. Occorre verificare mount effettivi, dispositivi, home, socket, timeout, rimozione dei container orfani e isolamento da altri processi. I test su una directory privata non risolvono le race su librerie modificabili. L'esito del worker è autodichiarato e non garantisce l'integrità dopo una compromissione.

Podman condivide il kernel host. Rimangono rischi nel kernel, nel runtime e nei codec. Il browser decodificherà anche il futuro flusso ricodificato. Non è prevista alcuna garanzia di isolamento assoluto.

## Diagnosi

Eseguire `podman info` come utente del servizio in una sessione Linux ordinaria. Una directory runtime in sola lettura impedisce l'inizializzazione. Un errore newuidmap può indicare restrizioni della sessione o problemi con uidmap e gli intervalli subordinati. Verificare delega cgroup e profili nella sessione effettiva. Se il controllo fallisce, mantenere bloccata l'elaborazione.

### AppArmor in modalità rootless

Su host con AppArmor attivo il bootstrap Go fidato parte senza selezione esplicita del profilo da parte di Podman. Prima di aprire il campione richiede vicevault-m0 tramite /proc/thread-self/attr/apparmor/exec e riesegue solo il binario fisso sullo stesso thread. Il nuovo processo controlla il profilo effettivo in enforcement. La fase iniziale non è coperta dal profilo dedicato. Il fallimento della transizione interrompe il test. Il primo collaudo desktop con no-new-privileges è documentato nel registro delle prove.

### Risoluzione sperimentale dei percorsi

internal/mediafs richiede una radice già autorizzata e aperta. Su Linux amd64 usa openat2 con RESOLVE_BENEATH, NO_XDEV, NO_SYMLINKS e NO_MAGICLINKS. Verifica tipo e numero dei link tramite O_PATH prima dell'apertura in lettura del descrittore tramite procfs. I filesystem montati sotto la radice vanno autorizzati come librerie separate. Il runner M0 continua a usare soltanto fixture private. Restano da verificare l'identità rispetto al catalogo e il passaggio al runtime senza riaprire il percorso originale.

La prova pipe-test evita il bind mount del percorso modificabile. Il descrittore della libreria resta nel runner e la lettura usa una sezione limitata tramite stdin. Il test copre la sostituzione del nome dopo l'apertura. Non protegge da modifiche concorrenti dello stesso inode. I test tradizionali mantengono il bind solo per file privati creati dal runner. Nessuna autorizzazione a elaborare archivi personali.

## Catalogo web sperimentale

Il server ascolta solo su 127.0.0.1 senza account o password. Chiunque possa raggiungere la porta locale, inclusi altri utenti e processi del PC, può leggere e modificare il catalogo. Non esporre tramite LAN o proxy. I controlli Host, Origin, X-Vault e JSON restano attivi per le richieste del browser. Gli eventuali hash precedenti restano nel database e vengono ignorati. I dati SQLite non sono cifrati.

Il processo ha i permessi dell'utente che lo avvia. Il lettore locale riceve i byte originali del video del giorno e dei video disponibili del catalogo per la modalità Scatti tramite mediafs.Open, previa verifica della radice registrata, dimensione e data di modifica. La decodifica e la generazione delle immagini avvengono nel browser. Gli scatti usano URL blob temporanei. Non vengono inviati al server. I controlli Fetch Metadata limitano le richieste da altre pagine ma non autenticano i processi locali. La scansione salta nomi nascosti, link simbolici, file con più hard link e nomi non UTF-8. Può attraversare filesystem montati sotto la radice. Autorizzare solo radici dedicate e fidate. L'identità dei video si basa sul percorso relativo, quindi una sostituzione sul posto eredita preferenze e una rinomina produce un nuovo record. Mancano ancora isolamento del servizio web con utente dedicato, audit delle dipendenze vendorizzate, backup automatici e collaudo browser.
