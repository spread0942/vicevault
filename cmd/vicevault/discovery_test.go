package main

import (
	"path/filepath"
	"testing"
	"time"
)

func TestDiscovery(t *testing.T) {
	path := filepath.Join(t.TempDir(), "history.db")
	d := openDB(path)
	defer func() { d.close() }()
	d.q("INSERT INTO libraries(path,identity,status) VALUES('a','a','online'),('b','b','offline')")
	d.q(`INSERT INTO videos(library,path,name,subject,rating,available) VALUES
 (1,'a','a','Ada',1,1),(1,'b','b','Ada',0,1),(1,'c','c','Bea',0,1),
 (1,'d','d','Dana',-1,1),(1,'e','e','Eve',0,0),(2,'f','f','Fran',0,1)`)
	now := time.Now()
	home := d.discovery(now)
	if _, ok := home["resume"]; ok || d.progress("1", "0", 1, 10) {
		t.Fatal("history enabled by default")
	}
	subject := home["subject"].(row)
	if subject["subject"] != "Ada" && subject["subject"] != "Bea" {
		t.Fatal(subject)
	}
	if len(home["random"].([]row)) != 3 {
		t.Fatal(home)
	}
	d.q("UPDATE history_settings SET enabled=1,revision=1")
	for _, id := range []string{"1", "2", "4", "5", "6"} {
		if !d.progress(id, "1", 25000, 100000) {
			t.Fatal(id)
		}
	}
	d.progress("2", "1", 95000, 100000)
	d.q("UPDATE playback SET watched=? WHERE video=1", now.AddDate(0, 0, -91).Unix())
	d.q("UPDATE playback SET watched=? WHERE video=2", now.AddDate(0, 0, -31).Unix())
	d.close()
	d = openDB(path)
	home = d.discovery(now)
	if home["subject"].(row)["subject"] != subject["subject"] {
		t.Fatal("subject changed")
	}
	for key, id := range map[string]string{"resume": "1", "favorites": "1", "unseen": "3"} {
		rows := home[key].([]row)
		if len(rows) != 1 || rows[0]["id"] != id {
			t.Fatal(key, rows)
		}
	}
	if len(home["forgotten"].([]row)) != 2 {
		t.Fatal(home)
	}
	d.q("UPDATE videos SET available=0 WHERE subject=?", subject["subject"])
	if d.discovery(now)["subject"].(row)["subject"] == subject["subject"] {
		t.Fatal("unavailable subject")
	}
	d.q("DELETE FROM libraries")
	if len(d.q("SELECT * FROM playback")) != 0 {
		t.Fatal("history survived library removal")
	}
}
