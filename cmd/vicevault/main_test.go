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
	call("history", "{}", 400)
	call("progress", `{"id":"1","ms":101,"duration":100,"revision":"0"}`, 400)
	progress := func(revision, want string) {
		t.Helper()
		got := call("progress", `{"id":"1","ms":1000,"duration":5000,"revision":"`+revision+`"}`, 200)
		if strings.TrimSpace(got) != want {
			t.Fatal(got)
		}
	}
	progress("0", "false")
	call("history", `{"enabled":true}`, 200)
	progress("1", "true")
	if !strings.Contains(call("discover", "{}", 200), `"ms":"1000"`) {
		t.Fatal("missing progress")
	}
	call("history", `{"enabled":false}`, 200)
	progress("1", "false")
	if strings.Contains(call("discover", "{}", 200), `"resume"`) {
		t.Fatal("hidden history")
	}
	call("history", `{"enabled":true}`, 200)
	call("clearHistory", "{}", 200)
	progress("3", "false")
	if len(d.q("SELECT * FROM playback")) != 0 {
		t.Fatal("history restored after clear")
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
	d.q("UPDATE videos SET rating=-1 WHERE id=?", pick["id"])
	var wall []row
	must(json.Unmarshal([]byte(call("wall", "{}", 200)), &wall))
	if len(wall) != 5 {
		t.Fatal(wall)
	}
	seen := map[string]bool{}
	for _, r := range wall {
		if seen[r["id"]] || r["id"] == pick["id"] || r["name"] == "" {
			t.Fatal(wall)
		}
		seen[r["id"]] = true
	}
	d.q("UPDATE videos SET rating=0 WHERE id=?", pick["id"])
	var poses []row
	must(json.Unmarshal([]byte(call("poses", `{"id":"`+pick["id"]+`"}`, 200)), &poses))
	if len(poses) != 6 || poses[0]["id"] == pick["id"] {
		t.Fatal(poses)
	}
	// The same subject name in two libraries must remain independently selectable.
	d.q("INSERT INTO libraries(path,identity,status) VALUES('other','other','online')")
	d.q(`INSERT INTO videos(library,path,name,subject,rating,available) VALUES
 (2,'a','a','A',0,1),(2,'b','b','B',0,1),(2,'c','c','A',-1,1),
 (2,'d','d','A',0,0),(2,'e','e','',0,1)`)
	var groups []row
	must(json.Unmarshal([]byte(call("poseSubjects", "{}", 200)), &groups))
	if len(groups) != 3 || groups[0]["total"] != "6" || groups[1]["total"] != "1" || groups[1]["path"] != "other" {
		t.Fatal(groups)
	}
	for ids, want := range map[string]int{`["7"]`: 1, `["7","8"]`: 2, `["999"]`: 0, `["1"]`: 6} {
		must(json.Unmarshal([]byte(call("poses", `{"subjects":`+ids+`}`, 200)), &poses))
		if len(poses) != want {
			t.Fatal(ids, poses)
		}
		for _, p := range poses {
			if want <= 2 && p["name"] != "a" && p["name"] != "b" {
				t.Fatal(p)
			}
		}
	}
	call("poses", `{"subjects":["invalid"]}`, 400)
	d.q("DELETE FROM libraries WHERE id=2")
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
	call("saveMoment", `{"id":"1","ms":-1}`, 400)
	call("saveMoment", `{"id":"1"}`, 400)
	call("saveMoment", `{"id":"999","ms":0}`, 404)
	call("saveMoment", `{"id":"1","ms":0}`, 200)
	call("saveMoment", `{"id":"1","ms":12345}`, 200)
	call("saveMoment", `{"id":"1","ms":12345}`, 200)
	var moments []row
	must(json.Unmarshal([]byte(call("list", `{"view":"moments","search":"manuale"}`, 200)), &moments))
	if len(moments) != 2 || moments[0]["ms"] != "12345" || moments[1]["ms"] != "0" {
		t.Fatal(moments)
	}
	call("removeMoment", `{"id":"`+moments[1]["moment"]+`"}`, 200)
	must(os.Rename(lib, lib+"-offline"))
	if !strings.Contains(call("drives", "{}", 200), "offline") {
		t.Fatal("unplug not detected")
	}
	for _, view := range []string{"videos", "subjects", "tags", "likes", "home"} {
		if result := strings.TrimSpace(call("list", `{"view":"`+view+`"}`, 200)); result != "[]" {
			t.Fatal(view, result)
		}
	}
	var state struct{ Stats row }
	must(json.Unmarshal([]byte(call("state", "{}", 200)), &state))
	if state.Stats["total"] != "0" || state.Stats["likes"] != "0" {
		t.Fatal(state.Stats)
	}
	if !strings.Contains(call("state", "{}", 200), "offline") {
		t.Fatal("offline")
	}
	call("saveMoment", `{"id":"1","ms":0}`, 404)
	if strings.TrimSpace(call("wall", "{}", 200)) != "[]" {
		t.Fatal("offline wall")
	}
	if !strings.Contains(call("list", `{"view":"moments"}`, 200), "offline") {
		t.Fatal("missing offline moment")
	}
	must(os.Rename(lib+"-offline", lib))
	if !strings.Contains(call("drives", "{}", 200), "online") || !strings.Contains(call("list", `{"view":"subjects"}`, 200), `"total":"6"`) {
		t.Fatal("drive not restored")
	}
	d.q("UPDATE libraries SET status='offline'")
	d.q("UPDATE libraries SET identity='old'")
	if !strings.Contains(call("drives", "{}", 200), "offline") {
		t.Fatal("wrong identity accepted")
	}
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
	if rows := d.q("SELECT ms FROM moments"); len(rows) != 1 || rows[0]["ms"] != "12345" {
		t.Fatal(rows)
	}
	call("remove", `{"id":"1"}`, 200)
	_, err := os.Stat(lib + "/A/sub/test_1080p.mp4")
	must(err)
	if len(d.q("SELECT * FROM videos")) != 0 || len(d.q("SELECT * FROM moments")) != 0 {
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
