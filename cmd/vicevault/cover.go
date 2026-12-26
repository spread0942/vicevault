package main

import (
	"net/http"
	"strconv"
	"strings"
	"vicevault/internal/mediafs"
)

func (a *app) subjectCover(w http.ResponseWriter, r *http.Request) {
	if (r.Method != "GET" && r.Method != "HEAD") || r.Header.Get("Sec-Fetch-Site") != "same-origin" || r.Header.Get("Sec-Fetch-Dest") != "image" {
		w.WriteHeader(403)
		return
	}
	id, err := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64)
	if err != nil {
		w.WriteHeader(400)
		return
	}
	rows := a.db.q(`SELECT v.subject,l.path,l.identity FROM videos v JOIN libraries l ON l.id=v.library
 WHERE v.id=? AND l.status IN ('online','scanning')`, id)
	if len(rows) != 1 {
		w.WriteHeader(404)
		return
	}
	v := rows[0]
	subject := v["subject"]
	if subject == "" || strings.HasPrefix(subject, ".") || strings.Contains(subject, "/") {
		w.WriteHeader(404)
		return
	}
	dir, key, err := root(v["path"])
	if err != nil {
		w.WriteHeader(404)
		return
	}
	defer dir.Close()
	if key != v["identity"] {
		w.WriteHeader(404)
		return
	}
	for _, name := range []string{"cover.jpg", "cover.jpeg", "cover.png", "cover.webp"} {
		f, err := mediafs.Open(dir, subject+"/"+name)
		if err != nil {
			continue
		}
		var header [512]byte
		n, _ := f.ReadAt(header[:], 0)
		if n == 0 {
			f.Close()
			continue
		}
		mime := http.DetectContentType(header[:n])
		if mime != "image/jpeg" && mime != "image/png" && mime != "image/webp" {
			f.Close()
			continue
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil {
			w.WriteHeader(404)
			return
		}
		w.Header().Set("Content-Type", mime)
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		http.ServeContent(w, r, "", st.ModTime(), f)
		return
	}
	w.WriteHeader(404)
}
