package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"fmt"
	"io"
	"os"
	"strings"
	"testing"
	"time"

	"vicevault/internal/mediafs"
)

func TestPinnedPipe(t *testing.T) {
	dir := t.TempDir()
	original := make([]byte, 65536)
	if _, err := rand.Read(original); err != nil {
		t.Fatal(err)
	}
	path := dir + "/bad.mp4"
	if err := os.WriteFile(path, original, 0600); err != nil {
		t.Fatal(err)
	}
	root, err := os.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	f, err := mediafs.Open(root, "bad.mp4")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := os.Rename(path, path+".saved"); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(dir+"/private", make([]byte, len(original)), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("private", path); err != nil {
		t.Fatal(err)
	}
	image := strings.Repeat("a", 64)
	live := os.Getenv("VV_PIPE_TEST") == "1"
	if live {
		raw, err := os.ReadFile("../../runtime/worker.id")
		if err != nil {
			t.Fatal(err)
		}
		image = strings.TrimSpace(string(raw))
	}
	args, err := workerArgs(image, dir, true, true)
	if err != nil {
		t.Fatal(err)
	}
	interactive := false
	for _, arg := range args {
		if strings.HasPrefix(arg, "--mount") || strings.HasPrefix(arg, "--volume") || strings.Contains(arg, path) {
			t.Fatal("host input passed by path")
		}
		if arg == "--interactive" {
			interactive = true
		}
	}
	if !interactive || args[len(args)-1] != "pipe-test" {
		t.Fatal("missing pipe mode")
	}
	stream := io.NewSectionReader(f, 0, int64(len(original)))
	if !live {
		data, err := io.ReadAll(stream)
		if err != nil || sha256.Sum256(data) != sha256.Sum256(original) {
			t.Fatal("input redirected")
		}
		return
	}
	ctx, cancel := context.WithTimeout(t.Context(), 55*time.Second)
	defer cancel()
	if err := (podman{}).Health(ctx); err != nil {
		t.Fatal(err)
	}
	report, err := invokeInput(ctx, stream, args...)
	if err != nil {
		t.Fatal(err)
	}
	if report != fmt.Sprintf("PASS pipe=%x", sha256.Sum256(original)) {
		t.Fatal("unexpected worker digest")
	}
	t.Log("PASS original bytes after symlink replacement, no input bind")
}
