// Linux milestone 0. No user media or external job requests are accepted.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

type IsolationProvider interface {
	Health(context.Context) error
	Check(context.Context) error
}

type podman struct{}

const runtimePath = "/usr/bin/podman"

type bounded struct {
	buf   bytes.Buffer
	limit int
}

func (b *bounded) Len() int       { return b.buf.Len() }
func (b *bounded) String() string { return b.buf.String() }
func (b *bounded) Write(p []byte) (int, error) {
	limit := b.limit
	if limit == 0 {
		limit = 8192
	}
	if b.Len()+len(p) > limit {
		return 0, errors.New("output limit")
	}
	return b.buf.Write(p)
}

func invoke(ctx context.Context, args ...string) (string, error) {
	return invokeInput(ctx, nil, args...)
}

// A SectionReader makes os/exec copy into a pipe instead of inheriting the host file.
func invokeInput(ctx context.Context, input *io.SectionReader, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, runtimePath, append([]string{"--remote=false"}, args...)...)
	if input != nil {
		cmd.Stdin = input
	}
	cmd.WaitDelay = 2 * time.Second
	var out, diagnostic bounded
	if len(args) > 0 && (args[0] == "info" || args[0] == "inspect") {
		out.limit = 1 << 20
	}
	cmd.Stdout = &out
	cmd.Stderr = &diagnostic
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("podman: %w %q", err, diagnostic.String())
	}
	if diagnostic.Len() > 0 {
		return "", fmt.Errorf("unexpected runtime diagnostic: %q", diagnostic.String())
	}
	return strings.TrimSpace(out.String()), nil
}

func (podman) Health(ctx context.Context) error {
	if os.Geteuid() == 0 {
		return errors.New("root forbidden")
	}
	result, err := invoke(ctx, "info", "--format", "json")
	if err != nil {
		return err
	}
	return validateInfo(result)
}

func validateInfo(result string) error {
	var info struct {
		Host struct {
			CgroupVersion string
			Security      struct{ Rootless, SeccompEnabled bool }
		}
	}
	if err := json.Unmarshal([]byte(result), &info); err != nil {
		return fmt.Errorf("invalid podman info JSON: %w", err)
	}
	h := info.Host
	if !h.Security.Rootless || h.CgroupVersion != "v2" || !h.Security.SeccompEnabled {
		return errors.New("rootless, cgroup v2 and seccomp required")
	}
	return nil
}

var imageID = regexp.MustCompile("^(sha256:)?[0-9a-f]{64}$")

func arguments(image, dir string, aa bool) ([]string, error) {
	return workerArgs(image, dir, aa, false)
}
func workerArgs(image, dir string, aa, pipe bool) ([]string, error) {
	if !imageID.MatchString(image) || !filepath.IsAbs(dir) || strings.ContainsAny(dir, ",:\n\r") || filepath.Clean(dir) != dir {
		return nil, errors.New("invalid worker image or fixture")
	}
	args := []string{"run", "--rm", "--pull=never", "--network=none", "--no-hosts", "--http-proxy=false", "--log-driver=none",
		"--read-only", "--read-only-tmpfs=false", "--ipc=none", "--pid=private", "--cgroupns=private",
		"--userns=keep-id:uid=65532,gid=65532", "--user=65532:65532", "--passwd=false", "--cap-drop=ALL",
		"--security-opt=no-new-privileges", "--security-opt=seccomp=/usr/share/containers/seccomp.json",
		"--cpus=1", "--memory=512m", "--memory-swap=512m", "--pids-limit=64", "--timeout=45",
		"--tmpfs=/job:rw,noexec,nosuid,nodev,size=16m,mode=1777", "--workdir=/job",
	}
	if pipe {
		args = append(args, "--interactive")
	} else {
		args = append(args, "--mount=type=bind,src="+dir+"/bad.mp4,dst=/input/media,ro=true")
	}
	args = append(args, "--entrypoint=/usr/local/bin/vv-worker", image, dir+"/private", fmt.Sprint(aa))
	if pipe {
		args = append(args, "pipe-test")
	}
	return args, nil
}
func (podman) Check(ctx context.Context) error {
	f, err := os.Open("runtime/worker.id")
	if err != nil {
		return err
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, 100))
	if err != nil || len(raw) >= 100 {
		return errors.New("invalid image id file")
	}
	dir, err := os.MkdirTemp("/tmp", "vv-m0-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	for _, name := range []string{"bad.mp4", "private"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("synthetic corrupt input"), 0600); err != nil {
			return err
		}
	}
	status, err := os.ReadFile("/sys/module/apparmor/parameters/enabled")
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	aa := strings.TrimSpace(string(status)) == "Y"
	args, err := arguments(strings.TrimSpace(string(raw)), dir, aa)
	if err != nil {
		return err
	}
	report, err := invoke(ctx, args...)
	if err != nil {
		return err
	}
	if !regexp.MustCompile(`^PASS synthetic_ms=[0-9]{1,6}$`).MatchString(report) {
		return errors.New("invalid worker response")
	}
	fmt.Println(report, "apparmor_required=", aa)
	return nil
}
func run(ctx context.Context, p IsolationProvider, action string) error {
	if action != "doctor" && action != "check" {
		return errors.New("expected doctor or check")
	}
	if err := p.Health(ctx); err != nil {
		return err
	}
	if action == "check" {
		return p.Check(ctx)
	}
	fmt.Println("Podman prerequisites OK. Isolation still unverified.")
	return nil
}
func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: vicevault-runner doctor|check")
		os.Exit(2)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	if err := run(ctx, podman{}, os.Args[1]); err != nil {
		fmt.Fprintln(os.Stderr, "BLOCKED:", err)
		os.Exit(1)
	}
}
