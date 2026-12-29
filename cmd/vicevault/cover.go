package main

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"image/jpeg"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"vicevault/internal/mediafs"
)

func (a *app) subjectCover(w http.ResponseWriter, r *http.Request) {
	upload := r.Method == "POST"
	if upload {
		if r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("X-Vault") != "1" || r.Header.Get("Content-Type") != "image/jpeg" {
			w.WriteHeader(403)
			return
		}
	} else if (r.Method != "GET" && r.Method != "HEAD") || r.Header.Get("Sec-Fetch-Site") != "same-origin" || r.Header.Get("Sec-Fetch-Dest") != "image" {
		w.WriteHeader(403)
		return
	}
	kind := r.URL.Query().Get("kind")
	if kind == "" && !upload {
		kind = "cover"
	}
	if kind != "cover" && kind != "banner" {
		w.WriteHeader(400)
		return
	}
	id, err := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64)
	if err != nil {
		w.WriteHeader(400)
		return
	}
	rows := a.db.q(`SELECT v.subject,v.library,l.path,l.identity,l.status FROM videos v JOIN libraries l ON l.id=v.library
 WHERE v.id=?`, id)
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
	// Only server-generated components enter the writable data directory.
	folder := filepath.Join("data", "subjects", v["library"], fmt.Sprintf("%x", sha256.Sum256([]byte(subject))))
	target := filepath.Join(folder, kind+".jpg")
	if upload {
		saveSubjectImage(w, r, target)
		return
	}
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	if f, err := os.Open(target); err == nil {
		defer f.Close()
		st, err := f.Stat()
		if err != nil || !st.Mode().IsRegular() {
			w.WriteHeader(404)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		http.ServeContent(w, r, "", st.ModTime(), f)
		return
	}
	if v["status"] != "online" && v["status"] != "scanning" {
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
	for _, ext := range []string{".jpg", ".jpeg", ".png", ".webp"} {
		f, err := mediafs.Open(dir, subject+"/"+kind+ext)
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
		http.ServeContent(w, r, "", st.ModTime(), f)
		return
	}
	w.WriteHeader(404)
}

func saveSubjectImage(w http.ResponseWriter, r *http.Request, target string) {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 8<<20))
	if err != nil {
		w.WriteHeader(413)
		return
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width > 2560 || cfg.Height > 2560 || cfg.Width < 1 || cfg.Height < 1 {
		w.WriteHeader(400)
		return
	}
	if _, err = jpeg.Decode(bytes.NewReader(data)); err != nil {
		w.WriteHeader(400)
		return
	}
	folder := filepath.Dir(target)
	if os.MkdirAll(folder, 0700) != nil {
		w.WriteHeader(500)
		return
	}
	f, err := os.CreateTemp(folder, ".upload-*")
	if err != nil {
		w.WriteHeader(500)
		return
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if closeErr := f.Close(); err != nil || closeErr != nil || os.Rename(f.Name(), target) != nil {
		w.WriteHeader(500)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
