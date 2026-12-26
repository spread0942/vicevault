package main

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"
)

type fake struct {
	called bool
	err    error
}

func (f *fake) Health(context.Context) error { return f.err }
func (f *fake) Check(context.Context) error  { f.called = true; return nil }
func TestClosed(t *testing.T) {
	for _, action := range []string{"check", "doctor", "run", "check; touch /tmp/x"} {
		p := &fake{err: errors.New("offline")}
		if run(context.Background(), p, action) == nil || p.called {
			t.Fatal(action)
		}
	}
}
func TestArgs(t *testing.T) {
	id := strings.Repeat("a", 64)
	for _, dir := range []string{"../x", "/a/../b", "/a,ro=false", "/a:b"} {
		if _, err := arguments(id, dir, true); err == nil {
			t.Fatal(dir)
		}
	}
	if _, err := arguments("--privileged", "/tmp/job", false); err == nil {
		t.Fatal("image")
	}
	args, err := arguments(id, "/tmp/job", true)
	if err != nil {
		t.Fatal(err)
	}
	if args[len(args)-1] != "true" {
		t.Fatal("worker must enforce AppArmor")
	}
	seen := map[string]int{}
	for _, arg := range args {
		if strings.Contains(arg, "apparmor=") || strings.HasPrefix(arg, "--dns") || (strings.HasPrefix(arg, "--network") && arg != "--network=none") {
			t.Fatalf("incompatible network option %q", arg)
		}
		seen[arg]++
	}
	for _, arg := range []string{"--network=none", "--read-only", "--read-only-tmpfs=false", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=65532:65532", "--pull=never", "--timeout=45", "--mount=type=bind,src=/tmp/job/bad.mp4,dst=/input/media,ro=true"} {
		if seen[arg] != 1 {
			t.Fatal(arg)
		}
	}
}
func TestBound(t *testing.T) {
	var b bounded
	if _, err := io.Copy(&b, strings.NewReader(strings.Repeat("x", 8193))); err == nil || b.Len() > 8192 {
		t.Fatal("output cap")
	}
}

func TestPodmanInfoJSON(t *testing.T) {
	const valid = `{"host":{"cgroupVersion":"v2","security":{"rootless":true,"seccompEnabled":true}}}`
	if err := validateInfo(valid); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"{", "{}", strings.Replace(valid, "v2", "v1", 1), strings.Replace(valid, "true", "false", 1), strings.Replace(valid, "seccompEnabled", "missing", 1), strings.Replace(valid, `"seccompEnabled":true`, `"seccompEnabled":false`, 1)} {
		if validateInfo(bad) == nil {
			t.Fatal(bad)
		}
	}
}
