package main

import (
	"image"
	"image/png"
	"net/http/httptest"
	"os"
	"testing"
)

func checkCover(t *testing.T, base, subject string) {
	t.Helper()
	dir, key, e := root(base)
	if e != nil {
		t.Fatal(e)
	}
	dir.Close()
	d := openDB(":memory:")
	defer d.close()
	a := app{catalog: catalog{db: d}}
	d.q("INSERT INTO libraries(path,identity,status) VALUES(?,?,'online')", base, key)
	d.q("INSERT INTO videos(library,path,name,subject) VALUES(1,?,'v.mp4',?)", subject+"/v.mp4", subject)
	r := httptest.NewRequest("GET", "http://127.0.0.1:8080/api/cover?id=1", nil)
	r.Header.Set("Sec-Fetch-Dest", "image")
	check := func(code int) {
		t.Helper()
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		if w.Code != code {
			t.Fatal(w.Code)
		}
		if code == 200 {
			t.Log(w.Header().Get("Content-Type"), w.Body.Len())
		}
	}
	check(403)
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	check(200)
	d.q("UPDATE libraries SET identity='old'")
	check(404)
}
func TestCover(t *testing.T) {
	base := t.TempDir()
	if err := os.Mkdir(base+"/A", 0700); err != nil {
		t.Fatal(err)
	}
	f, err := os.Create(base + "/A/cover.png")
	if err != nil {
		t.Fatal(err)
	}
	if err = png.Encode(f, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	f.Close()
	checkCover(t, base, "A")
}
