package main

import (
	"bytes"
	"image"
	"image/jpeg"
	"image/png"
	"net/http/httptest"
	"os"
	"path/filepath"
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

func TestSubjectPictures(t *testing.T) {
	t.Chdir(t.TempDir())
	d := openDB(":memory:")
	defer d.close()
	a := app{catalog: catalog{db: d}}
	for _, lib := range []string{"1", "2"} {
		d.q("INSERT INTO libraries(path,identity) VALUES(?, 'offline')", "/mnt/"+lib)
		d.q("INSERT INTO videos(library,path,name,subject) VALUES(?,'A/v.mp4','v.mp4','A')", lib)
	}
	d.q("INSERT INTO videos(library,path,name,subject) VALUES(1,'A/other.mp4','other.mp4','A')")
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 10, 10)), nil); err != nil {
		t.Fatal(err)
	}
	request := func(method, id, kind string, body []byte, origin string, code int) []byte {
		t.Helper()
		r := httptest.NewRequest(method, "http://127.0.0.1:8080/api/cover?id="+id+"&kind="+kind, bytes.NewReader(body))
		r.Header.Set("Origin", origin)
		r.Header.Set("X-Vault", "1")
		r.Header.Set("Content-Type", "image/jpeg")
		r.Header.Set("Sec-Fetch-Site", "same-origin")
		r.Header.Set("Sec-Fetch-Dest", "image")
		w := httptest.NewRecorder()
		a.ServeHTTP(w, r)
		if w.Code != code {
			t.Fatalf("%s %s: got %d want %d", method, kind, w.Code, code)
		}
		return w.Body.Bytes()
	}
	const origin = "http://127.0.0.1:8080"
	request("POST", "1", "cover", buf.Bytes(), "http://other", 403)
	request("POST", "1", "../other", buf.Bytes(), origin, 400)
	request("POST", "50", "banner", buf.Bytes(), origin, 404)
	for _, kind := range []string{"cover", "banner"} {
		request("GET", "1", kind, nil, origin, 404)
		request("POST", "1", kind, buf.Bytes(), origin, 204)
		request("POST", "1", kind, []byte("invalid"), origin, 400)
		request("GET", "2", kind, nil, origin, 404)
		if !bytes.Equal(request("GET", "3", kind, nil, origin, 200), buf.Bytes()) {
			t.Fatal("picture changed")
		}
		files, _ := filepath.Glob("data/subjects/1/*/" + kind + ".jpg")
		if len(files) != 1 {
			t.Fatal(files)
		}
	}
	if !bytes.Equal(request("GET", "1", "", nil, origin, 200), buf.Bytes()) {
		t.Fatal("missing grid cover")
	}
}
