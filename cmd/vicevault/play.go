package main

import (
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"vicevault/internal/mediafs"
)

// Renew the server's write deadline while the browser is consuming data.
type streamWriter struct{ http.ResponseWriter }

func (s streamWriter) Write(b []byte) (int, error) {
	_ = http.NewResponseController(s.ResponseWriter).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	return s.ResponseWriter.Write(b)
}

func (a *app) playVideo(w http.ResponseWriter, r *http.Request) {
	if (r.Method != "GET" && r.Method != "HEAD") || r.Header.Get("Sec-Fetch-Site") != "same-origin" || r.Header.Get("Sec-Fetch-Dest") != "video" {
		w.WriteHeader(403)
		return
	}
	id, err := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64)
	if err != nil {
		w.WriteHeader(400)
		return
	}
	const fields = "SELECT v.path,v.bytes,v.mtime,l.path base,l.identity"
	var rows []row
	if r.URL.Path == "/api/source" {
		rows = a.db.q(fields+` FROM videos v JOIN libraries l ON l.id=v.library
 WHERE v.id=? AND v.available=1 AND l.status IN ('online','scanning')`, id)
	} else {
		rows = a.db.q(fields+eligible+
			` AND v.id=? AND EXISTS(SELECT 1 FROM daily_pick WHERE video=v.id AND day=?)`, id, time.Now().Format(time.DateOnly))
	}
	if len(rows) != 1 {
		w.WriteHeader(404)
		return
	}
	v := rows[0]
	dir, key, err := root(v["base"])
	if err != nil {
		w.WriteHeader(404)
		return
	}
	defer dir.Close()
	if key != v["identity"] {
		w.WriteHeader(404)
		return
	}
	f, err := mediafs.Open(dir, v["path"])
	if err != nil {
		w.WriteHeader(404)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || strconv.FormatInt(st.Size(), 10) != v["bytes"] || strconv.FormatInt(st.ModTime().UnixNano(), 10) != v["mtime"] {
		w.WriteHeader(409)
		return
	}
	mime := map[string]string{".mp4": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska", ".mov": "video/quicktime", ".avi": "video/x-msvideo", ".wmv": "video/x-ms-wmv"}[strings.ToLower(filepath.Ext(v["path"]))]
	if mime == "" {
		w.WriteHeader(415)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	http.ServeContent(streamWriter{w}, r, "", st.ModTime(), f)
}
