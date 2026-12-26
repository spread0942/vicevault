package main

import (
	"strings"
	"testing"
)

func TestStatus(t *testing.T) {
	s := "Seccomp:\t2\nNoNewPrivs:\t1\n"
	for _, key := range []string{"Eff", "Prm", "Bnd", "Inh", "Amb"} {
		s += "Cap" + key + ":\t0000000000000000\n"
	}
	if !isolated(s) {
		t.Fatal("valid status")
	}
	for _, bad := range []string{"", strings.Replace(s, "0000", "0001", 1), strings.Replace(s, "2", "0", 1), strings.Replace(s, "1", "0", 1)} {
		if isolated(bad) {
			t.Fatal("accepted incomplete isolation")
		}
	}
}

func TestProfileTransition(t *testing.T) {
	for _, mode := range []string{"true", "verify", "false", "unknown"} {
		called := false
		err := prepare(mode, "fixture", func(string) error { called = true; return nil })
		if called != (mode == "true") || (err == nil) != (mode == "verify" || mode == "false") {
			t.Fatal(mode)
		}
	}
}

func TestStatValue(t *testing.T) {
	n, ok := statValue("usage_usec 12\nnr_throttled 4\n", "nr_throttled")
	if !ok || n != 4 {
		t.Fatal(n)
	}
	for _, s := range []string{"", "nr_throttled -1", "nr_throttled 1 2", "nr_throttled abc"} {
		if _, ok := statValue(s, "nr_throttled"); ok {
			t.Fatal(s)
		}
	}
}
