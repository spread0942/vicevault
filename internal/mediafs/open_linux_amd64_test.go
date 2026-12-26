package mediafs

import (
	"io"
	"os"
	"syscall"
	"testing"
)

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
func TestPinned(t *testing.T) {
	base := t.TempDir()
	dir := base + "/library"
	must(t, os.Mkdir(dir, 0700))
	root, err := os.Open(dir)
	must(t, err)
	defer root.Close()
	must(t, os.WriteFile(base+"/outside", []byte("external"), 0600))
	must(t, os.Mkdir(dir+"/subject", 0700))
	path := dir + "/subject/clip"
	must(t, os.WriteFile(path, []byte("fixture"), 0600))
	f, err := Open(root, "subject/clip")
	must(t, err)
	defer f.Close()
	must(t, os.Rename(path, path+".old"))
	must(t, os.Symlink(base+"/outside", path))
	must(t, os.Symlink("subject", dir+"/alias"))
	must(t, os.Link(base+"/outside", dir+"/hard"))
	must(t, syscall.Mkfifo(dir+"/fifo", 0600))
	for _, name := range []string{"", "..", "../outside", base + "/outside", "subject/clip", "alias/clip.old", "subject", "hard", "fifo", "subject/../hard", "x\x00"} {
		if bad, err := Open(root, name); err == nil {
			bad.Close()
			t.Errorf("accepted %q", name)
		}
	}
	data, err := io.ReadAll(f)
	must(t, err)
	if string(data) != "fixture" {
		t.Fatal("descriptor redirected")
	}
	if _, err := f.Write([]byte("x")); err == nil {
		t.Fatal("writable input")
	}
}
func TestConcurrentReplacement(t *testing.T) {
	dir := t.TempDir()
	root, err := os.Open(dir)
	must(t, err)
	defer root.Close()
	must(t, os.WriteFile(dir+"/clip", []byte("fixture"), 0600))
	must(t, os.WriteFile(dir+"/other", []byte("wrong"), 0600))
	done := make(chan error, 1)
	go func() {
		for i := 0; i < 500; i++ {
			if e := os.Rename(dir+"/clip", dir+"/safe"); e != nil {
				done <- e
				return
			}
			if e := os.Symlink("other", dir+"/clip"); e != nil {
				done <- e
				return
			}
			if e := os.Rename(dir+"/safe", dir+"/clip"); e != nil {
				done <- e
				return
			}
		}
		done <- nil
	}()
	for i := 0; i < 1000; i++ {
		f, e := Open(root, "clip")
		if e != nil {
			continue
		}
		b, e := io.ReadAll(f)
		f.Close()
		if e != nil || string(b) != "fixture" {
			t.Error("wrong input")
			break
		}
	}
	must(t, <-done)
}
