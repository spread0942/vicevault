package main

import (
	"encoding/json"

	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestCatalogHTTP(t *testing.T) {
	base := t.TempDir()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	path := filepath.Join(base, "db")
	d := openDB(path)
	defer func() { d.close() }()
	lib := base + "/synthetic"
	nested := lib + "/A/sub"
	must(os.MkdirAll(nested, 0700))
	for _, ext := range []string{"mp4", "mkv", "avi", "mov", "webm", "wmv"} {
		must(os.WriteFile(nested+"/test_1080p."+ext, []byte("fake"), 0600))
	}
	must(os.Symlink(nested+"/test_1080p.mp4", lib+"/link.mp4"))
	a := app{catalog: catalog{db: d, allowed: map[string]bool{lib: true}}}
	call := func(action, body string, want int) string {
		t.Helper()
		r := httptest.NewRequest("POST", "http://127.0.0.1:8080/api/"+action, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Vault", "1")
		r.Header.Set("Origin", "http://127.0.0.1:8080")
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s status %d want %d", action, w.Code, want)
		}
		if len(w.Result().Cookies()) != 0 {
			t.Fatal("unexpected cookie")
		}
		return w.Body.String()
	}
	wait := func() {
		for i := 0; i < 500; i++ {
			if !a.busy.Load() {
				return
			}
			time.Sleep(time.Millisecond * 10)
		}
		t.Fatal("scan timeout")
	}
	call("state", "{}", 200)
	for _, route := range []string{"login", "logout", "session"} {
		call(route, "{}", 404)
	}
	call("add", `{"path":"/etc"}`, 403)
	call("add", `{"path":"`+lib+`"}`, 200)
	wait()
	play := func(route, id, site string, want int) {
		t.Helper()
		r := httptest.NewRequest("GET", "http://127.0.0.1:8080/api/"+route+"?id="+id, nil)
		r.Header.Set("Sec-Fetch-Site", site)
		r.Header.Set("Sec-Fetch-Dest", "video")
		r.Header.Set("Range", "bytes=1-2")
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		if w.Code != want || (want == 206 && w.Body.String() != "ak") {
			t.Fatalf("play %d %q", w.Code, w.Body.String())
		}
	}
	var pick, next row
	must(json.Unmarshal([]byte(call("daily", "{}", 200)), &pick))
	play("play", pick["id"], "same-origin", 206)
	play("play", pick["id"], "cross-site", 403)
	must(json.Unmarshal([]byte(call("shuffle", "{}", 200)), &next))
	play("play", pick["id"], "same-origin", 404)
	play("source", pick["id"], "same-origin", 206)
	play("source", pick["id"], "cross-site", 403)
	play("source", "999", "same-origin", 404)
	d.q("UPDATE videos SET available=0 WHERE id=?", pick["id"])
	play("source", pick["id"], "same-origin", 404)
	d.q("UPDATE videos SET available=1 WHERE id=?", pick["id"])
	var poses []row
	must(json.Unmarshal([]byte(call("poses", `{"id":"`+pick["id"]+`"}`, 200)), &poses))
	if len(poses) != 6 || poses[0]["id"] == pick["id"] {
		t.Fatal(poses)
	}
	var saved row
	must(json.Unmarshal([]byte(call("daily", "{}", 200)), &saved))
	if pick["id"] == "" || next["id"] == "" || pick["id"] == next["id"] || saved["id"] != next["id"] {
		t.Fatal(pick, next)
	}
	var rows []row
	must(json.Unmarshal([]byte(call("list", `{"tag":"test"}`, 200)), &rows))
	if len(rows) != 6 || rows[0]["subject"] != "A" {
		t.Fatal(rows)
	}
	call("tags", `{"id":"1","tags":["manuale"]}`, 200)
	call("rate", `{"id":"1","rating":1}`, 200)
	call("scan", `{"id":"1"}`, 200)
	wait()
	if !strings.Contains(call("list", `{"view":"likes"}`, 200), "manuale") {
		t.Fatal("lost tags")
	}
	if !strings.Contains(call("list", `{"view":"subjects"}`, 200), `"total":"6"`) {
		t.Fatal("subjects")
	}
	must(os.Rename(lib, lib+"-offline"))
	call("scan", `{"id":"1"}`, 200)
	wait()
	if !strings.Contains(call("state", "{}", 200), "offline") {
		t.Fatal("offline")
	}
	must(os.Rename(lib+"-offline", lib))
	d.q("UPDATE libraries SET identity='old'")
	call("reconnect", `{"id":"1","path":"/etc"}`, 409)
	call("reconnect", `{"id":"1","path":"`+lib+`"}`, 200)
	wait()
	if d.q("SELECT status FROM libraries")[0]["status"] != "online" {
		t.Fatal("reconnect")
	}
	d.q("CREATE TABLE account(id INTEGER PRIMARY KEY,hash TEXT)")
	d.q("INSERT INTO account VALUES(1,?)", "legacy")
	d.close()
	d = openDB(path)
	a.db = d
	call("state", "{}", 200)
	if !strings.Contains(call("list", `{"tag":"manuale"}`, 200), "manuale") {
		t.Fatal("restart")
	}
	call("remove", `{"id":"1"}`, 200)
	_, err := os.Stat(lib + "/A/sub/test_1080p.mp4")
	must(err)
	if len(d.q("SELECT * FROM videos")) != 0 {
		t.Fatal("cascade")
	}
}
func TestBoundary(t *testing.T) {
	a := new(app)
	for _, path := range []string{"/", "/app.js", "/app.css", "/react.production.min.js", "/react-dom.production.min.js", "/vault.svg", "/data/library.sqlite", "/api/state"} {
		r := httptest.NewRequest("GET", "http://127.0.0.1:8080"+path, nil)
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		if w.Code != 200 && path != "/api/state" && path != "/data/library.sqlite" {
			t.Fatal(path, w.Code)
		}
		if (path == "/api/state" || path == "/data/library.sqlite") && w.Code < 400 {
			t.Fatal(path)
		}
	}
	for _, host := range []string{"127.0.0.1:8080", "attack.invalid"} {
		r := httptest.NewRequest("POST", "http://"+host+"/api/state", nil)
		r.Header.Set("Origin", "http://attack.invalid")
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		if w.Code != 403 {
			t.Fatal("origin accepted")
		}
	}
}

func TestDaily(t *testing.T) {
	path := filepath.Join(t.TempDir(), "daily.db")
	d := openDB(path)
	defer func() { d.close() }()
	d.q("INSERT INTO libraries(path,identity,status) VALUES('a','a','online'),('b','b','offline')")
	d.q(`INSERT INTO videos(library,path,name,subject,rating,available) VALUES
 (1,'a','a','',-1,1),(1,'b','b','',0,0),(2,'c','c','',0,1)`)
	if d.daily("today", false) != nil {
		t.Fatal("ineligible pick")
	}
	d.q("UPDATE videos SET rating=0 WHERE id=1")
	if p := d.daily("today", true); p["id"] != "1" || p["another"] != "" {
		t.Fatal(p)
	}
	d.q("UPDATE videos SET available=1 WHERE id=2")
	if p := d.daily("today", true); p["id"] != "2" || p["another"] != "1" {
		t.Fatal(p)
	}
	d.close()
	d = openDB(path)
	if d.daily("today", false)["id"] != "2" || d.daily("tomorrow", false)["id"] != "1" {
		t.Fatal("persistence or rollover")
	}
	d.q("UPDATE videos SET rating=-1 WHERE id=1")
	if d.daily("tomorrow", false)["id"] != "2" {
		t.Fatal("disliked pick")
	}
}
