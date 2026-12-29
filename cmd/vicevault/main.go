package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"syscall"
	"time"
)

//go:embed public
var assets embed.FS

type app struct {
	catalog
}

func (a *app) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Content-Security-Policy", "default-src 'self'; media-src 'self' blob:; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self'")
	if r.Host != "127.0.0.1:8080" && r.Host != "localhost:8080" {
		w.WriteHeader(403)
		return
	}
	if !strings.HasPrefix(r.URL.Path, "/api/") {
		sub, _ := fs.Sub(assets, "public")
		http.FileServerFS(sub).ServeHTTP(w, r)
		return
	}
	defer func() {
		if recover() != nil {
			w.WriteHeader(500)
		}
	}()
	if r.URL.Path == "/api/cover" {
		a.subjectCover(w, r)
		return
	}
	if r.URL.Path == "/api/play" || r.URL.Path == "/api/source" {
		a.playVideo(w, r)
		return
	}
	h.Set("Content-Type", "application/json")
	send := func(v any) { json.NewEncoder(w).Encode(v) }
	if r.Method != "POST" || r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("Content-Type") != "application/json" || r.Header.Get("X-Vault") != "1" {
		w.WriteHeader(403)
		return
	}
	var p struct {
		Path, ID, Tag, Search, View, Library, Subject, Sort string
		Revision                                            string
		Enabled                                             *bool
		Duration                                            *int64
		MS                                                  *int64
		Page, Rating                                        int
		Subjects                                            []string
		Tags                                                []string
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&p) != nil {
		w.WriteHeader(400)
		return
	}
	action := strings.TrimPrefix(r.URL.Path, "/api/")
	q := a.db.q
	switch action {
	case "discover":
		send(a.db.discovery(time.Now()))
	case "history":
		if p.Enabled == nil {
			w.WriteHeader(400)
			return
		}
		value := 0
		if *p.Enabled {
			value = 1
		}
		q("UPDATE history_settings SET enabled=?,revision=revision+1", value)
		send(a.db.historySettings())
	case "clearHistory":
		a.db.tx(func(q query) {
			q("UPDATE history_settings SET revision=revision+1")
			q("DELETE FROM playback")
		})
		send(a.db.historySettings())
	case "progress":
		if p.MS == nil || p.Duration == nil || *p.MS < 0 || *p.Duration <= 0 || *p.Duration > 9007199254740991 || *p.MS > *p.Duration || p.Revision == "" {
			w.WriteHeader(400)
			return
		}
		send(a.db.progress(p.ID, p.Revision, *p.MS, *p.Duration))
	case "wall":
		send(q("SELECT v.id,v.name" + eligible + " ORDER BY random() LIMIT 24"))
	case "poseSubjects":
		send(q(`SELECT min(v.id) id,v.library,v.subject name,l.path,count(*) total` + eligible +
			` AND v.subject<>'' GROUP BY v.library,v.subject ORDER BY v.subject COLLATE NOCASE,l.path`))
	case "poses":
		filter := ""
		args := []any{}
		if len(p.Subjects) > 0 {
			for _, id := range p.Subjects {
				n, err := strconv.ParseInt(id, 10, 64)
				if err != nil || n <= 0 {
					w.WriteHeader(400)
					return
				}
				args = append(args, n)
			}
			// A representative video identifies the subject within its own library.
			filter = " AND (v.library,v.subject) IN (SELECT library,subject FROM videos WHERE subject<>'' AND id IN (?" + strings.Repeat(",?", len(args)-1) + "))"
		}
		// Prefer a different source. Keep a few alternatives for unsupported codecs.
		send(q("SELECT v.id,v.name"+eligible+filter+" ORDER BY (v.id=?),random() LIMIT 8", append(args, p.ID)...))
	case "daily", "shuffle":
		send(a.db.daily(time.Now().Format(time.DateOnly), action == "shuffle"))
	case "drives":
		a.checkDrives()
		send(q("SELECT id,status FROM libraries ORDER BY id"))
	case "state":
		a.checkDrives()
		libs := q("SELECT id,path,status,(SELECT count(*) FROM videos WHERE library=l.id) total FROM libraries l ORDER BY l.id")
		allowed := []string{}
		for path := range a.allowed {
			allowed = append(allowed, path)
		}
		send(map[string]any{"history": a.db.historySettings(), "libraries": libs, "allowed": allowed, "busy": a.busy.Load(), "stats": q("SELECT count(*) total,count(*) FILTER(WHERE rating=1) likes,coalesce(sum(bytes),0) bytes FROM videos v JOIN libraries l ON l.id=v.library" + available)[0]})
	case "add", "scan", "remove", "reconnect", "migrationPreview", "migrate":
		if !a.busy.CompareAndSwap(false, true) {
			w.WriteHeader(409)
			return
		}
		launched := false
		defer func() {
			if !launched {
				a.busy.Store(false)
			}
		}()
		if action == "migrationPreview" || action == "migrate" {
			if !a.allowed[p.Path] {
				w.WriteHeader(403)
				return
			}
			_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(10 * time.Minute))
			plan, code := a.migration(p.ID, p.Path, p.Revision, action == "migrate")
			if code != 200 {
				w.WriteHeader(code)
				return
			}
			send(plan)
			return
		}
		if action == "remove" {
			q("DELETE FROM libraries WHERE id=?", p.ID)
			send(true)
			return
		}
		if action == "add" {
			if !a.allowed[p.Path] {
				w.WriteHeader(403)
				return
			}
			f, key, e := root(p.Path)
			if e != nil {
				w.WriteHeader(422)
				return
			}
			f.Close()
			rows := q("INSERT OR IGNORE INTO libraries(path,identity) VALUES(?,?) RETURNING id", p.Path, key)
			if len(rows) == 0 {
				w.WriteHeader(409)
				return
			}
			p.ID = rows[0]["id"]
		}
		libs := q("SELECT * FROM libraries WHERE id=?", p.ID)
		if len(libs) != 1 {
			w.WriteHeader(404)
			return
		}
		if action == "reconnect" {
			lib := libs[0]
			if lib["status"] != "offline" || lib["path"] != p.Path {
				w.WriteHeader(409)
				return
			}
			f, key, err := root(lib["path"])
			if err != nil {
				w.WriteHeader(422)
				return
			}
			f.Close()
			q("UPDATE libraries SET identity=? WHERE id=?", key, p.ID)
			lib["identity"] = key
		}
		launched = true
		go a.scan(libs[0])
		send(true)
	case "saveMoment":
		if p.MS == nil || *p.MS < 0 || *p.MS > 9007199254740991 {
			w.WriteHeader(400)
			return
		}
		rows := q(`INSERT INTO moments(video,ms)
			SELECT v.id,? FROM videos v JOIN libraries l ON l.id=v.library
			WHERE v.id=? AND v.available=1 AND l.status IN ('online','scanning')
			ON CONFLICT(video,ms) DO UPDATE SET ms=excluded.ms RETURNING id`, *p.MS, p.ID)
		if len(rows) == 0 {
			w.WriteHeader(404)
			return
		}
		send(rows[0])
	case "removeMoment":
		q("DELETE FROM moments WHERE id=?", p.ID)
		send(true)
	case "rate":
		if p.Rating < -1 || p.Rating > 1 {
			w.WriteHeader(400)
			return
		}
		q("UPDATE videos SET rating=? WHERE id=?", p.Rating, p.ID)
		send(true)
	case "tags":
		if len(p.Tags) > 32 {
			w.WriteHeader(400)
			return
		}
		a.db.tx(func(q query) {
			q("DELETE FROM tags WHERE manual=1 AND video=?", p.ID)
			for _, s := range p.Tags {
				s = strings.ToLower(strings.TrimSpace(s))
				if len(s) > 0 && len(s) <= 64 && !strings.ContainsAny(s, ",\x00") {
					q("INSERT OR IGNORE INTO tags VALUES(?,?,1)", p.ID, s)
				}
			}
		})
		send(true)
	case "list":
		if p.Page < 0 || p.Page > 100000 || strings.ContainsRune(p.Search, 0) {
			w.WriteHeader(400)
			return
		}
		args := []any{}
		where := available
		if p.View == "moments" {
			where = " WHERE 1"
		}
		if p.Search != "" {
			where += " AND (instr(lower(v.path),lower(?)) OR EXISTS(SELECT 1 FROM visible_tags WHERE video=v.id AND instr(tag,lower(?))))"
			args = append(args, p.Search, p.Search)
		}
		if p.Library != "" {
			where += " AND v.library=?"
			args = append(args, p.Library)
		}
		if p.Subject != "" {
			where += " AND v.subject=?"
			args = append(args, p.Subject)
		}
		if p.Tag != "" {
			where += " AND EXISTS(SELECT 1 FROM visible_tags WHERE video=v.id AND tag=?)"
			args = append(args, p.Tag)
		}
		if p.View == "likes" {
			where += " AND rating=1"
		} else if p.View == "dislikes" {
			where += " AND rating=-1"
		}
		order := map[string]string{"name": "v.name COLLATE NOCASE", "size": "v.bytes DESC", "mtime": "v.mtime DESC"}[p.Sort]
		if order == "" {
			order = "v.id DESC"
		}
		sql := `SELECT v.id,v.name,v.subject,v.bytes,v.mtime,v.rating,v.library,v.available,l.status,
 (SELECT group_concat(tag) FROM tags WHERE video=v.id AND manual=1) manual,
 (SELECT group_concat(tag) FROM visible_tags WHERE video=v.id AND manual=0) auto FROM videos v JOIN libraries l ON l.id=v.library` + where + " ORDER BY " + order + ",v.id DESC"
		if p.View == "moments" {
			sql = `SELECT m.id moment,m.ms,v.id,v.name,v.subject,v.available,l.status
				FROM moments m JOIN videos v ON v.id=m.video JOIN libraries l ON l.id=v.library` + where + " ORDER BY m.id DESC"
		}
		if p.View == "subjects" {
			sql = "SELECT min(v.id) cover,v.subject name,v.library,l.path,count(*) total FROM videos v JOIN libraries l ON l.id=v.library" + where + " AND v.subject<>'' GROUP BY v.library,v.subject ORDER BY v.subject COLLATE NOCASE,v.library"
		}
		if p.View == "tags" {
			sql = "SELECT tag name,count(distinct video) total FROM visible_tags JOIN videos v ON v.id=video JOIN libraries l ON l.id=v.library" + available + " AND instr(tag,lower(?)) GROUP BY tag ORDER BY total DESC,tag"
			args = []any{p.Search}
		}
		send(q(sql+" LIMIT 37 OFFSET ?", append(args, p.Page*36)...))
	default:
		w.WriteHeader(404)
	}
}
func main() {
	syscall.Umask(0077)
	if err := os.MkdirAll("data", 0700); err != nil {
		panic(err)
	}
	lock, e := os.OpenFile("data/server.lock", os.O_CREATE|os.O_RDWR, 0600)
	if e != nil || syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil {
		panic("ViceVault lock")
	}
	defer lock.Close()
	listener, e := net.Listen("tcp4", "127.0.0.1:8080")
	if e != nil {
		fmt.Fprintln(os.Stderr, "ViceVault:", e)
		os.Exit(1)
	}
	d := openDB("data/library.sqlite")
	a := &app{catalog: catalog{db: d, allowed: map[string]bool{}}}
	for _, p := range os.Args[1:] {
		if !filepath.IsAbs(p) || filepath.Clean(p) == "/" {
			panic("expected absolute library path")
		}
		a.allowed[filepath.Clean(p)] = true
	}
	d.q("UPDATE libraries SET status='offline'")
	a.checkDrives()
	fmt.Println("ViceVault http://127.0.0.1:8080 • PID", strconv.Itoa(os.Getpid()))
	server := http.Server{Handler: a, ReadTimeout: 10 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16384}
	panic(server.Serve(listener))
}
