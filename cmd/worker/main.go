// Built only for the disposable test image. No media paths from the caller.
package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"syscall"
	"time"
)

func require(ok bool, label string) {
	if !ok {
		fmt.Fprintln(os.Stderr, "failed:", label)
		os.Exit(1)
	}
}
func read(path string) string {
	data, err := os.ReadFile(path)
	require(err == nil, path)
	return strings.TrimSpace(string(data))
}
func isolated(s string) bool {
	fields := map[string]string{}
	for _, line := range strings.Split(s, "\n") {
		k, v, ok := strings.Cut(line, ":")
		if ok {
			fields[k] = strings.TrimSpace(v)
		}
	}
	for _, k := range []string{"CapEff", "CapPrm", "CapBnd", "CapInh", "CapAmb"} {
		if fields[k] != "0000000000000000" {
			return false
		}
	}
	return fields["Seccomp"] == "2" && fields["NoNewPrivs"] == "1"
}
func checkSandbox(canary string, aa, pipe bool) {
	require(os.Getuid() == 65532 && os.Getgid() == 65532, "identity")
	require(isolated(read("/proc/self/status")), "capabilities and filters")
	if aa {
		label := read("/proc/self/attr/apparmor/current")
		require(label == "vicevault-m0 (enforce)", fmt.Sprintf("AppArmor expected vicevault-m0 (enforce), got %q", label))
	}
	interfaces, err := net.Interfaces()
	require(err == nil, "network status")
	for _, i := range interfaces {
		require(i.Flags&net.FlagLoopback != 0, "network interface")
	}
	for key, want := range map[string]string{"cpu.max": "100000 100000", "memory.max": "536870912", "memory.swap.max": "0", "pids.max": "64"} {
		require(read("/sys/fs/cgroup/"+key) == want, key)
	}
	for _, p := range []string{canary, "/input/private", "/run/podman/podman.sock", "/run/user/65532/podman/podman.sock"} {
		_, err := os.Lstat(p)
		require(os.IsNotExist(err), "unexpected host access")
	}
	for _, p := range []string{"/", "/tmp", "/run", "/var/tmp", "/input/media"} {
		var stat syscall.Statfs_t
		require(syscall.Statfs(p, &stat) == nil && stat.Flags&1 != 0, "read-only "+p)
	}
	expected := "synthetic corrupt input"
	if pipe {
		expected = ""
	} // Empty placeholder baked into the image.
	require(read("/input/media") == expected, "input")
	f, err := os.OpenFile("/input/media", os.O_WRONLY, 0)
	if f != nil {
		f.Close()
	}
	require(errors.Is(err, syscall.EROFS) || (aa && errors.Is(err, syscall.EACCES)), "input write denied")
	var fs syscall.Statfs_t
	require(syscall.Statfs("/job", &fs) == nil && fs.Type == 0x01021994 && fs.Blocks*uint64(fs.Bsize) == 16<<20, "tmpfs size")
	f, err = os.CreateTemp("/job", "quota")
	require(err == nil, "scratch")
	err = syscall.Fallocate(int(f.Fd()), 0, 0, 17<<20)
	require(errors.Is(err, syscall.ENOSPC), "scratch quota")
	f.Close()
	require(os.Remove(f.Name()) == nil, "scratch cleanup")
}

// Podman rootless may reject named profiles. Apply the loaded profile
// to the next exec on this thread, before opening any media.
func enterProfile(canary string) error {
	runtime.LockOSThread()
	// The caller must exit on any error, never reuse the marked thread.
	f, err := os.OpenFile("/proc/thread-self/attr/apparmor/exec", os.O_WRONLY, 0)
	if err != nil {
		return err
	}
	_, err = f.WriteString("exec vicevault-m0")
	closeErr := f.Close()
	if err != nil {
		return fmt.Errorf("request vicevault-m0 (check loaded profile): %w", err)
	}
	if closeErr != nil {
		return closeErr
	}
	const path = "/usr/local/bin/vv-worker"
	return syscall.Exec(path, append([]string{path, canary, "verify"}, os.Args[3:]...), os.Environ())
}

func prepare(mode, canary string, enter func(string) error) error {
	switch mode {
	case "true":
		if err := enter(canary); err != nil {
			return err
		}
		return errors.New("AppArmor exec unexpectedly returned")
	case "verify", "false":
		return nil
	default:
		return errors.New("invalid AppArmor mode")
	}
}
func main() {
	audit := len(os.Args) == 4 && os.Args[3] == "timeout-test"
	load := len(os.Args) == 4 && os.Args[3] == "load-test"
	pipe := len(os.Args) == 4 && os.Args[3] == "pipe-test"
	require(len(os.Args) == 3 || audit || load || pipe, "test arguments")
	if err := prepare(os.Args[2], os.Args[1], enterProfile); err != nil {
		fmt.Fprintln(os.Stderr, "AppArmor:", err)
		os.Exit(1)
	}
	checkSandbox(os.Args[1], os.Args[2] != "false", pipe)
	if pipe {
		data, err := io.ReadAll(io.LimitReader(os.Stdin, 65537))
		require(err == nil && len(data) == 65536, "synthetic pipe length")
		fmt.Printf("PASS pipe=%x\n", sha256.Sum256(data))
		return
	}
	if load {
		loadTest()
		return
	}
	if audit {
		fmt.Println("READY timeout-test")
		time.Sleep(30 * time.Second)
		require(false, "timeout missing")
	}
	err := exec.Command("/usr/bin/ffprobe", "-v", "error", "-protocol_whitelist", "file", "-show_format", "/input/media").Run()
	var failure *exec.ExitError
	require(errors.As(err, &failure) && failure.ExitCode() == 1, "corrupt file rejected")
	start := time.Now()
	err = exec.Command("/usr/bin/ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=25:duration=2", "-f", "lavfi", "-i", "sine=duration=2", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-threads", "2", "-c:a", "aac", "/job/test.mp4").Run()
	require(err == nil, "synthetic encoding")
	elapsed := time.Since(start).Milliseconds()
	err = exec.Command("/usr/bin/ffprobe", "-v", "error", "-protocol_whitelist", "file", "-show_streams", "/job/test.mp4").Run()
	require(err == nil, "synthetic probe")
	fmt.Printf("PASS synthetic_ms=%d\n", elapsed)
}
