package main

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"
)

func inspectPolicy(raw, id, input string) error {
	var rows []struct {
		ID         string
		State      struct{ Running bool }
		HostConfig struct {
			NetworkMode    string
			ReadonlyRootfs bool
			Privileged     *bool
			Devices        []json.RawMessage
		}
		Mounts []struct {
			Type, Source, Destination string
			RW                        *bool
		}
	}
	if err := json.Unmarshal([]byte(raw), &rows); err != nil {
		return err
	}
	if len(rows) != 1 || rows[0].ID != id || !rows[0].State.Running {
		return errors.New("expected running test container")
	}
	h := rows[0].HostConfig
	if h.NetworkMode != "none" || !h.ReadonlyRootfs || h.Privileged == nil || *h.Privileged || len(h.Devices) != 0 {
		return errors.New("unexpected network, rootfs, privileges or devices")
	}
	binds := 0
	for _, m := range rows[0].Mounts {
		if m.Type == "tmpfs" && m.Destination == "/job" {
			continue
		}
		if m.Type != "bind" || m.Source != input || m.Destination != "/input/media" || m.RW == nil || *m.RW {
			return errors.New("unexpected mount or writable input")
		}
		binds++
	}
	if binds != 1 {
		return errors.New("expected one input bind")
	}
	return nil
}

func TestInspectPolicy(t *testing.T) {
	const good = `[{"Id":"id","State":{"Running":true},"HostConfig":{"NetworkMode":"none","ReadonlyRootfs":true,"Privileged":false,"Devices":[]},"Mounts":[{"Type":"bind","Source":"/fixture","Destination":"/input/media","RW":false}]}]`
	if err := inspectPolicy(good, "id", "/fixture"); err != nil {
		t.Fatal(err)
	}
	for _, change := range [][2]string{{"none", "host"}, {"fixture", "other"}, {`"RW":false`, `"RW":true`}, {"false", "true"}, {"[]", "[{}]"}, {"bind", "volume"}, {"true", "false"}, {`"Mounts":[`, `"Mounts":[{},`}} {
		if inspectPolicy(strings.Replace(good, change[0], change[1], 1), "id", "/fixture") == nil {
			t.Fatal(change)
		}
	}
}

// Only launched through make audit. Never remove containers by name or prefix.
func TestLiveIsolation(t *testing.T) {
	if os.Getenv("VV_AUDIT") != "1" {
		t.Skip("requires rootless Podman and a freshly built worker")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	if err := (podman{}).Health(ctx); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile("../../runtime/worker.id")
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	input := filepath.Join(dir, "bad.mp4")
	const data = "synthetic corrupt input"
	for _, path := range []string{input, filepath.Join(dir, "private")} {
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	args, err := arguments(strings.TrimSpace(string(raw)), dir, true)
	if err != nil {
		t.Fatal(err)
	}
	cid := filepath.Join(dir, "cid")
	for n, arg := range args {
		if arg == "--timeout=45" {
			args[n] = "--timeout=6"
		}
	}
	args = append([]string{"--remote=false", "run", "--cidfile=" + cid}, args[1:]...)
	cmd := exec.CommandContext(ctx, runtimePath, append(args, "timeout-test")...)
	var out, diag bounded
	cmd.Stdout = &out
	cmd.Stderr = &diag
	cmd.WaitDelay = time.Second
	started := time.Now()
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	var id string
	validID := regexp.MustCompile("^[0-9a-f]{64}$")
	var policyErr error
	var proc string
	for {
		select {
		case err := <-done:
			t.Fatalf("worker stopped before inspection: %v %q %q", err, out.String(), diag.String())
		case <-time.After(150 * time.Millisecond):
		}
		b, err := os.ReadFile(cid)
		if err != nil {
			continue
		}
		id = strings.TrimSpace(string(b))
		if !validID.MatchString(id) {
			continue
		}
		report, err := invoke(ctx, "inspect", "--type=container", id)
		if err != nil {
			policyErr = err
			break
		}
		policyErr = inspectPolicy(report, id, input)
		if policyErr == nil {
			var rows []struct{ State struct{ Pid int } }
			if json.Unmarshal([]byte(report), &rows) != nil || len(rows) != 1 || rows[0].State.Pid <= 1 {
				policyErr = errors.New("missing worker PID")
				break
			}
			proc = "/proc/" + strconv.Itoa(rows[0].State.Pid)
			_, policyErr = os.Stat(proc)
			break
		}
	}
	err = <-done
	elapsed := time.Since(started)
	var exit *exec.ExitError
	if !errors.As(err, &exit) || !timeoutResult(exit.ExitCode(), elapsed, out.String(), diag.Len()) {
		t.Errorf("unexpected timeout result %v after %v %q %q", err, elapsed, out.String(), diag.String())
	}
	if policyErr != nil {
		t.Error(policyErr)
	}
	for {
		_, err = invoke(ctx, "container", "exists", id)
		if errors.As(err, &exit) && exit.ExitCode() == 1 {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		time.Sleep(150 * time.Millisecond)
	}
	if proc != "" {
		if _, err := os.Stat(proc); !os.IsNotExist(err) {
			t.Error("worker PID disappearance not confirmed")
		}
	}
	b, err := os.ReadFile(input)
	if err != nil || string(b) != data {
		t.Fatal("fixture changed")
	}
	if t.Failed() {
		return
	}
	t.Logf("PASS inspect, timeout %s, automatic removal, unchanged fixture", elapsed.Round(time.Millisecond))
}

// conmon 2.1.12 retains exit_status=-1 on timeout, visible as 255.
func timeoutResult(code int, d time.Duration, out string, stderr int) bool {
	return (code == 137 || code == 255) && d >= 5*time.Second && d <= 9*time.Second && out == "READY timeout-test\n" && stderr == 0
}
func TestTimeoutResult(t *testing.T) {
	const ready = "READY timeout-test\n"
	for _, code := range []int{137, 255} {
		if !timeoutResult(code, 5977*time.Millisecond, ready, 0) || timeoutResult(code, time.Second, ready, 0) || timeoutResult(code, 10*time.Second, ready, 0) || timeoutResult(code, 6*time.Second, "", 0) || timeoutResult(code, 6*time.Second, ready, 1) {
			t.Fatal(code)
		}
	}
	for _, code := range []int{0, 1, 125, 126, 127} {
		if timeoutResult(code, 6*time.Second, ready, 0) {
			t.Fatal(code)
		}
	}
}

func TestLiveLoad(t *testing.T) {
	if os.Getenv("VV_AUDIT") != "1" {
		t.Skip("requires rootless Podman")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	if err := (podman{}).Health(ctx); err != nil {
		t.Fatal(err)
	}
	image, err := os.ReadFile("../../runtime/worker.id")
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	for _, name := range []string{"bad.mp4", "private"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("synthetic corrupt input"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	args, err := arguments(strings.TrimSpace(string(image)), dir, true)
	if err != nil {
		t.Fatal(err)
	}
	result, err := invoke(ctx, append(args, "load-test")...)
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^PASS throttled_periods=[1-9][0-9]* memory_mib=[0-9]+$`).MatchString(result) {
		t.Fatal("invalid load report")
	}
	t.Log(result)
}
