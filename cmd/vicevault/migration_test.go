package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"testing"
)

func TestMigration(t *testing.T) {
	base := t.TempDir()
	dest := base + "/copy"
	d := openDB(base + "/db")
	defer d.close()
	a := app{catalog: catalog{db: d, allowed: map[string]bool{dest: true}}}
	d.q("INSERT INTO libraries(path,identity) VALUES(?, 'old')", base+"/offline")
	d.q("INSERT INTO videos(library,path,name,subject,bytes,rating) VALUES(1,'A/a.mp4','a.mp4','A',3,1),(1,'b.mov','b.mov','',2,-1)")
	d.q("INSERT INTO tags VALUES(1,'manual',1)")
	d.q("INSERT INTO moments(video,ms) VALUES(1,42)")
	d.q("INSERT INTO playback VALUES(1,1,55,100)")
	call := func(action, path, rev string, want int) migrationPlan {
		t.Helper()
		body, _ := json.Marshal(row{"id": "1", "path": path, "revision": rev})
		r := httptest.NewRequest("POST", "http://127.0.0.1:8080/api/"+action, bytes.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", "http://127.0.0.1:8080")
		r.Header.Set("X-Vault", "1")
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s got %d want %d", action, w.Code, want)
		}
		var plan migrationPlan
		if want == 200 {
			if err := json.Unmarshal(w.Body.Bytes(), &plan); err != nil {
				t.Fatal(err)
			}
		}
		return plan
	}
	call("migrationPreview", base, "", 403)
	call("migrationPreview", dest, "", 422)
	if err := os.MkdirAll(dest+"/A", 0700); err != nil {
		t.Fatal(err)
	}
	write := func(name, data string) {
		if err := os.WriteFile(dest+"/"+name, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("new.mkv", "new")
	empty := call("migrationPreview", dest, "", 200)
	call("migrate", dest, empty.Revision, 409)
	write("A/a.mp4", "abc")
	write("b.mov", "wrong")
	conflict := call("migrationPreview", dest, "", 200)
	if conflict.Matched != 1 || len(conflict.Conflicts) != 1 {
		t.Fatal(conflict)
	}
	call("migrate", dest, conflict.Revision, 409)
	if err := os.Remove(dest + "/b.mov"); err != nil {
		t.Fatal(err)
	}
	plan := call("migrationPreview", dest, "", 200)
	if plan.Matched != 1 || len(plan.Missing) != 1 || len(plan.Added) != 1 || plan.Missing[0] != "b.mov" || plan.Added[0] != "new.mkv" {
		t.Fatal(plan)
	}
	write("new.mkv", "changed")
	call("migrate", dest, plan.Revision, 409)
	if d.q("SELECT path FROM libraries")[0]["path"] != base+"/offline" {
		t.Fatal("premature migration")
	}
	plan = call("migrationPreview", dest, "", 200)
	call("migrate", dest, plan.Revision, 200)
	call("migrationPreview", dest, "", 409)
	a.checkDrives()
	if len(d.q(`SELECT v.id FROM videos v JOIN libraries l ON l.id=v.library JOIN tags t ON t.video=v.id
 JOIN moments m ON m.video=v.id JOIN playback p ON p.video=v.id
 WHERE v.id=1 AND v.rating=1 AND v.available=1 AND t.tag='manual' AND m.ms=42 AND p.ms=55
 AND l.status='online' AND l.path=?`, dest)) != 1 {
		t.Fatal("lost metadata")
	}
	if len(d.q("SELECT id FROM videos WHERE id=2 AND rating=-1 AND available=0")) != 1 || len(d.q("SELECT id FROM videos WHERE path='new.mkv' AND available=1")) != 1 {
		t.Fatal("missing or new video")
	}
}
