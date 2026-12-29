// Package mediafs contains the Linux input-resolution prototype for M0.
package mediafs

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"syscall"
	"unsafe"
)

// Linux x86-64 ABI from asm/unistd_64.h, linux/openat2.h and asm-generic/fcntl.h.
const (
	sysOpenat2   = 437
	oPath        = 0x200000
	noXdev       = 0x01
	noMagicLinks = 0x02
	noSymlinks   = 0x04
	beneath      = 0x08
)

type openHow struct{ flags, mode, resolve uint64 }

func resolve(root *os.File, relative string, flags uint64) (*os.File, error) {
	if !fs.ValidPath(relative) || relative == "." {
		return nil, fs.ErrInvalid
	}
	name, err := syscall.BytePtrFromString(relative)
	if err != nil {
		return nil, err
	}
	how := openHow{flags: flags | syscall.O_CLOEXEC, resolve: beneath | noMagicLinks | noSymlinks | noXdev}
	raw, err := root.SyscallConn()
	if err != nil {
		return nil, err
	}
	var fd uintptr
	var errno syscall.Errno
	err = raw.Control(func(dir uintptr) {
		fd, _, errno = syscall.Syscall6(sysOpenat2, dir, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&how)), unsafe.Sizeof(how), 0, 0)
	})
	if err != nil {
		return nil, err
	}
	if errno != 0 {
		return nil, errno
	}
	return os.NewFile(fd, relative), nil
}

// OpenDir pins a directory under the same mount without following symlinks.
func OpenDir(root *os.File, relative string) (*os.File, error) {
	return resolve(root, relative, oPath|syscall.O_DIRECTORY)
}

// Open takes an already trusted, open library directory. The caller must
// keep root open for this call and use the returned descriptor, never reopen
// the original relative path. Crossing mounts and hard links are excluded.
func Open(root *os.File, relative string) (*os.File, error) {
	pinned, err := resolve(root, relative, oPath)
	if err != nil {
		return nil, err
	}
	defer pinned.Close()
	fd := pinned.Fd()
	var s syscall.Stat_t
	if err := syscall.Fstat(int(fd), &s); err != nil {
		return nil, err
	}
	if s.Mode&syscall.S_IFMT != syscall.S_IFREG || s.Nlink != 1 {
		return nil, errors.New("expected single-link regular file")
	}
	// Reopen only the pinned inode. O_PATH above avoids opening devices or FIFOs.
	return os.Open(fmt.Sprintf("/proc/self/fd/%d", fd))
}
