# Roadmap

Vedi anche [Idee per ViceVault](docs/idee.md) per le proposte su disegno, esplorazione e riproduzione.

## M0 — suite sintetica superata, verifiche residue aperte

- [x] Prototipo runner locale, provider, fixture sintetiche e test Go.
- [x] Verifica del rifiuto quando Podman è indisponibile.
- [x] Cronologia Git locale con `./git-local`.
- [ ] Completare la configurazione della toolchain frontend.
- [x] Primo collaudo sintetico in Podman rootless con AppArmor in enforcement.
- [x] Installazione del profilo AppArmor in enforcement e test CPU con contabilizzazione RAM.
- [ ] Verifica dopo riavvio, build verificabile e profilo seccomp dedicato.
- [x] Controllo Podman inspect, timeout, scomparsa PID, cleanup e integrità del campione.
- [ ] Verifica dei namespace e dispositivi effettivi, limiti RAM e PID sotto carico.
- [x] Apertura vincolata con openat2 e verifica del descrittore su Linux amd64.
- [x] Prova locale del flusso sequenziale dopo sostituzione del percorso.
- [x] Conferma del trasporto sequenziale via pipe in Podman dopo sostituzione del percorso.
- [ ] Accesso casuale sicuro per il seeking del player (M4).
- [ ] Benchmark di decodifica e ricodifica, registrazione risultati e revisione del threat model.

Nessun media personale prima del completamento delle verifiche e dell'autorizzazione dell'utente.

## M1–M3 — prima integrazione in corso

- [x] Server loopback, accesso diretto, SQLite, catalogo per directory, soggetti, tag, preferenze e interfaccia React bilingue.
- [ ] Collaudo browser, backup e ripristino, ricerca indicizzata, benchmark esteso e collegamento sicuro al runner per anteprime.

## Obiettivi per versione

1. M1 — API Go, SQLite, CLI, backup e servizi separati.
2. M2 — Librerie multiple, scansione incrementale, dischi offline, soggetti e tag.
3. M3 — Interfaccia React bilingue, thumbnail lazy, Privacy Mode.
4. M4 — HLS protetto, cache limitata, cronologia, HTTPS LAN e test mobile. MVP 0.1.
5. M5–M8 — Playlist, statistiche, conversioni, modalità diretta opzionale, cestino e stabilizzazione.
