# API del catalogo locale

Base http://127.0.0.1:8080/api/. Tranne play, source e cover, tutte le operazioni usano POST con oggetto JSON, Content-Type application/json, X-Vault 1, Origin esattamente corrispondente e limite di 8192 byte. Accesso locale senza cookie. Tutti gli ID e campi restituiti da SQLite sono stringhe. Gli errori restituiscono uno stato HTTP.

| Endpoint | Campi e risultato |
| --- | --- |
| state | libraries, allowed, busy, stats, history con enabled e revision |
| discover | random e subject se disponibile. Con cronologia attiva anche resume, unseen, forgotten e favorites. Fino a 10 video per elenco. watched in secondi Unix |
| history | enabled booleano. Imposta la registrazione per il catalogo e restituisce enabled e revision |
| clearHistory | Cancella i progressi e restituisce enabled e revision. Invalida i salvataggi precedenti |
| progress | id video, revision di history, ms e duration interi in millisecondi. Restituisce false se disattivato, revisione superata o video assente |
| wall | Fino a 24 video casuali distinti con id e name, disponibili e senza voto negativo |
| poseSubjects | Soggetti con video disponibili senza voto negativo, distinti per libreria. Restituisce id di un video rappresentativo, library, name, path e total |
| poses | id precedente facoltativo. subjects facoltativo con elenco degli id di poseSubjects. Una selezione vuota ammette tutti i soggetti, anche i video senza soggetto. Fino a otto candidati casuali id e name tra i video disponibili senza voto negativo, con il precedente in coda |
| daily | Video del giorno o null. another vale 1 se sono disponibili alternative |
| shuffle | Sostituisce la scelta se possibile e restituisce il video del giorno |
| cover?id=ID | GET o HEAD con ID video del campo cover in subjects. Richiede Sec-Fetch-Site same-origin e Sec-Fetch-Dest image |
| reconnect | id e path della libreria offline confermata. Aggiorna identità e avvia scansione |
| source?id=ID | GET o HEAD del video disponibile in una libreria online o in scansione per Modalità Scatti. Supporta Range e richiede Sec-Fetch-Site same-origin e Sec-Fetch-Dest video |
| play?id=ID | GET o HEAD del video del giorno, supporta Range. Richiede Sec-Fetch-Site same-origin e Sec-Fetch-Dest video |
| add | path assoluto preautorizzato. Avvia la scansione |
| scan | id libreria. Attendere busy=false |
| remove | id libreria. Elimina dal catalogo incluse preferenze |
| saveMoment | id video disponibile, ms intero non negativo. Restituisce id del momento, identico per richieste duplicate |
| removeMoment | id del momento. Elimina solo quel riferimento |
| list | view home/videos/likes/dislikes/subjects/tags/moments (per moments, id indica il video, moment il riferimento e ms la posizione), search, library, subject, tag, sort name/size/mtime, page da zero. 36 elementi più uno per indicare la pagina successiva |
| rate | id video, rating numerico -1/0/1 |
| tags | id video, tags array di massimo 32 tag manuali sostitutivi |

Stati principali: 403 origine o radice non autorizzata, 409 scansione concorrente o duplicato, 422 percorso non accessibile. L'interfaccia è sperimentale, ancora senza versione pubblica stabile.
