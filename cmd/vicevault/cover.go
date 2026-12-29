package main

import (
	"bytes"
	"crypto/rand"
	"image/jpeg"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
	"syscall"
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
	rows := a.db.q(`SELECT v.subject,l.path,l.identity,l.status FROM videos v JOIN libraries l ON l.id=v.library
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
	if upload {
		folder, err := mediafs.OpenDir(dir, subject)
		if err != nil {
			w.WriteHeader(404)
			return
		}
		defer folder.Close()
		saveSubjectImage(w, r, folder, kind+".jpg")
		return
	}
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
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

func saveSubjectImage(w http.ResponseWriter, r *http.Request, folder *os.File, target string) {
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
	// Only replace regular single-link images. Never write through an existing link.
	if existing, err := mediafs.Open(folder, target); err == nil {
		existing.Close()
	} else if !os.IsNotExist(err) {
		w.WriteHeader(http.StatusConflict)
		return
	}
	// Keep both names relative to the verified directory even if the mount changes.
	dirfd := int(folder.Fd())
	tmp := ".vicevault-" + rand.Text()
	fd, err := syscall.Openat(dirfd, tmp, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
	if err != nil {
		w.WriteHeader(500)
		return
	}
	defer syscall.Unlinkat(dirfd, tmp)
	f := os.NewFile(uintptr(fd), tmp)
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err != nil || closeErr != nil || syscall.Renameat(dirfd, tmp, dirfd, target) != nil {
		w.WriteHeader(500)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
