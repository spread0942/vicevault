package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"unicode/utf8"
)

var formats = regexp.MustCompile("(?i)[.](mp4|mkv|avi|mov|webm|wmv)$")
var skip = regexp.MustCompile("^(?:[0-9]+p?|x26[45]|h26[45]|video|the|and|di|del|con|per|una|full|hd|ita|eng|hevc|aac|4k)$")

func tokens(path string) []string {
	var tags []string
	for _, t := range strings.FieldsFunc(strings.ToLower(strings.TrimSuffix(path, filepath.Ext(path))), func(r rune) bool { return strings.ContainsRune(" /_.-\t", r) }) {
		if len(t) >= 2 && len(t) <= 64 && !skip.MatchString(t) {
			tags = append(tags, t)
		}
	}
	return tags
}
func child(parent *os.File, name string) (*os.File, error) {
	fd, e := syscall.Openat(int(parent.Fd()), name, syscall.O_NOFOLLOW|syscall.O_DIRECTORY|syscall.O_CLOEXEC|syscall.O_RDONLY, 0)
	if e != nil {
		return nil, e
	}
	return os.NewFile(uintptr(fd), name), nil
}
func root(path string) (*os.File, string, error) {
	if !filepath.IsAbs(path) || filepath.Clean(path) != path || path == "/" {
		return nil, "", os.ErrInvalid
	}
	f, e := os.Open("/")
	if e != nil {
		return nil, "", e
	}
	for _, part := range strings.Split(path[1:], "/") {
		next, err := child(f, part)
		f.Close()
		if err != nil {
			return nil, "", err
		}
		f = next
	}
	st, e := f.Stat()
	if e != nil {
		f.Close()
		return nil, "", e
	}
	s := st.Sys().(*syscall.Stat_t)
	return f, fmt.Sprintf("%d:%d", s.Dev, s.Ino), nil
}
func walk(f *os.File, prefix string, visit func(string, int64, int64)) error {
	if strings.Count(prefix, "/") > 96 {
		return os.ErrInvalid
	}
	for {
		entries, e := f.ReadDir(128)
		for _, entry := range entries {
			n := entry.Name()
			if strings.HasPrefix(n, ".") || !utf8.ValidString(n) {
				continue
			}
			// Lstat relative to the open directory, never the original absolute path.
			st, err := os.Lstat(fmt.Sprintf("/proc/self/fd/%d/%s", f.Fd(), n))
			if err != nil {
				return err
			}
			if st.IsDir() {
				sub, err := child(f, n)
				if err != nil {
					return err
				}
				err = walk(sub, prefix+n+"/", visit)
				sub.Close()
				if err != nil {
					return err
				}
			} else if st.Mode().IsRegular() && formats.MatchString(n) && st.Sys().(*syscall.Stat_t).Nlink == 1 {
				visit(prefix+n, st.Size(), st.ModTime().UnixNano())
			}
		}
		if e == io.EOF {
			return nil
		}
		if e != nil {
			return e
		}
	}
}

type catalog struct {
	db      *database
	busy    atomic.Bool
	allowed map[string]bool
}

func (c *catalog) scan(lib row) {
	defer c.busy.Store(false)
	id := lib["id"]
	defer func() {
		if recover() != nil {
			c.db.q("UPDATE libraries SET status='error' WHERE id=?", id)
		}
	}()
	f, identity, e := root(lib["path"])
	if f != nil {
		defer f.Close()
	}
	if e != nil || identity != lib["identity"] {
		c.db.q("UPDATE libraries SET status='offline' WHERE id=?", id)
		return
	}
	gen := c.db.q("UPDATE libraries SET generation=generation+1,status='scanning' WHERE id=? RETURNING generation", id)[0]["generation"]
	batch := []catalogFile{}
	flush := func() {
		c.db.tx(func(q query) {
			for _, v := range batch {
				indexVideo(q, id, gen, v)
			}
		})
		batch = batch[:0]
	}
	e = walk(f, "", func(p string, b, m int64) {
		batch = append(batch, catalogFile{p, b, m})
		if len(batch) == 128 {
			flush()
		}
	})
	if e != nil {
		c.db.q("UPDATE libraries SET status='error' WHERE id=?", id)
		return
	}
	flush()
	check, key, e := root(lib["path"])
	if check != nil {
		check.Close()
	}
	if e != nil || key != identity {
		c.db.q("UPDATE libraries SET status='offline' WHERE id=?", id)
		return
	}
	c.db.tx(func(q query) {
		q("UPDATE videos SET available=0 WHERE library=? AND seen<>?", id, gen)
		q("UPDATE libraries SET status='online' WHERE id=?", id)
	})
}

// Probe only library roots. A remounted path must still identify the same directory.
func (c *catalog) checkDrives() {
	if c.busy.Load() {
		return
	}
	for _, lib := range c.db.q("SELECT id,path,identity,status FROM libraries WHERE status IN ('online','offline','error')") {
		f, key, err := root(lib["path"])
		if f != nil {
			f.Close()
		}
		status := "offline"
		if err == nil && key == lib["identity"] {
			if lib["status"] == "error" {
				continue
			}
			status = "online"
		}
		if status != lib["status"] {
			c.db.q("UPDATE libraries SET status=? WHERE id=? AND identity=? AND status=?", status, lib["id"], lib["identity"], lib["status"])
		}
	}
}

type catalogFile struct {
	path        string
	size, mtime int64
}

func indexVideo(q query, id, gen string, v catalogFile) {
	old := q("SELECT id,bytes,mtime FROM videos WHERE library=? AND path=?", id, v.path)
	if len(old) > 0 && old[0]["bytes"] == strconv.FormatInt(v.size, 10) && old[0]["mtime"] == strconv.FormatInt(v.mtime, 10) {
		q("UPDATE videos SET seen=?,available=1 WHERE id=?", gen, old[0]["id"])
		return
	}
	subject, _, ok := strings.Cut(v.path, "/")
	if !ok {
		subject = ""
	}
	vid := q(`INSERT INTO videos(library,path,name,subject,bytes,mtime,seen) VALUES(?,?,?,?,?,?,?) ON CONFLICT(library,path) DO UPDATE SET bytes=excluded.bytes,mtime=excluded.mtime,seen=excluded.seen,available=1 RETURNING id`, id, v.path, filepath.Base(v.path), subject, v.size, v.mtime, gen)[0]["id"]
	if len(old) == 0 {
		for _, t := range tokens(v.path) {
			q("INSERT OR IGNORE INTO tags VALUES(?,?,0)", vid, t)
		}
	}
}
