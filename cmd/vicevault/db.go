package main

/*
#cgo LDFLAGS: -l:libsqlite3.so.0
#include <stdlib.h>
typedef struct sqlite3 sqlite3;
typedef struct sqlite3_stmt sqlite3_stmt;
int sqlite3_open(const char*,sqlite3**);
int sqlite3_close(sqlite3*);
const char *sqlite3_errmsg(sqlite3*);
int sqlite3_prepare_v2(sqlite3*,const char*,int,sqlite3_stmt**,const char**);
int sqlite3_step(sqlite3_stmt*);
int sqlite3_finalize(sqlite3_stmt*);
int sqlite3_bind_text(sqlite3_stmt*,int,const char*,int,void(*)(void*));
int sqlite3_bind_int64(sqlite3_stmt*,int,long long);
int sqlite3_bind_parameter_count(sqlite3_stmt*);
int sqlite3_column_count(sqlite3_stmt*);
const char *sqlite3_column_name(sqlite3_stmt*,int);
const char *sqlite3_column_text(sqlite3_stmt*,int);
static int bindcopy(sqlite3_stmt*s,int n,char*p){return sqlite3_bind_text(s,n,p,-1,(void(*)(void*))-1);}
*/
import "C"
import (
	_ "embed"
	"errors"
	"strings"
	"sync"
	"unsafe"
)

type row map[string]string
type database struct {
	sync.Mutex
	conn *C.sqlite3
}

//go:embed 001.sql
var schema string

func openDB(path string) *database {
	d := new(database)
	p := C.CString(path)
	defer C.free(unsafe.Pointer(p))
	if C.sqlite3_open(p, &d.conn) != 0 {
		panic("sqlite open")
	}
	d.q("pragma foreign_keys=on")
	d.q("pragma busy_timeout=3000")
	d.q("pragma journal_mode=WAL")
	switch d.q("pragma user_version")[0]["user_version"] {
	case "0":
		d.tx(func(q query) {
			for _, s := range strings.Split(schema, ";") {
				if strings.TrimSpace(s) != "" {
					q(s)
				}
			}
		})
	case "1":
	default:
		panic("unsupported schema")
	}
	d.q("CREATE TABLE IF NOT EXISTS daily_pick(slot INTEGER PRIMARY KEY CHECK(slot=1),day TEXT NOT NULL,video INTEGER NOT NULL REFERENCES videos ON DELETE CASCADE)")
	d.q(`CREATE TABLE IF NOT EXISTS moments(
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		video INTEGER NOT NULL REFERENCES videos ON DELETE CASCADE,
		ms INTEGER NOT NULL CHECK(ms>=0), UNIQUE(video,ms))`)
	d.initHistory()
	return d
}
func (d *database) close() { C.sqlite3_close(d.conn) }

type query func(string, ...any) []row

func (d *database) tx(fn func(query)) {
	d.Lock()
	defer d.Unlock()
	d.run("BEGIN IMMEDIATE")
	committed := false
	defer func() {
		if !committed {
			d.run("ROLLBACK")
		}
	}()
	fn(d.run)
	d.run("COMMIT")
	committed = true
}
func (d *database) q(sql string, args ...any) []row {
	d.Lock()
	defer d.Unlock()
	return d.run(sql, args...)
}
func (d *database) run(sql string, args ...any) []row {
	p := C.CString(sql)
	defer C.free(unsafe.Pointer(p))
	var s *C.sqlite3_stmt
	fail := func() { panic(errors.New(C.GoString(C.sqlite3_errmsg(d.conn)))) }
	if C.sqlite3_prepare_v2(d.conn, p, -1, &s, nil) != 0 {
		fail()
	}
	defer C.sqlite3_finalize(s)
	if int(C.sqlite3_bind_parameter_count(s)) != len(args) {
		panic("bind count")
	}
	for i, v := range args {
		n := C.int(i + 1)
		var code C.int
		switch x := v.(type) {
		case string:
			if strings.ContainsRune(x, 0) {
				panic("nul")
			}
			c := C.CString(x)
			code = C.bindcopy(s, n, c)
			C.free(unsafe.Pointer(c))
		case int:
			code = C.sqlite3_bind_int64(s, n, C.longlong(x))
		case int64:
			code = C.sqlite3_bind_int64(s, n, C.longlong(x))
		default:
			panic("bind type")
		}
		if code != 0 {
			fail()
		}
	}
	rows := []row{}
	for {
		switch C.sqlite3_step(s) {
		case 101:
			return rows
		case 100:
			r := row{}
			for j := C.int(0); j < C.sqlite3_column_count(s); j++ {
				r[C.GoString(C.sqlite3_column_name(s, j))] = C.GoString(C.sqlite3_column_text(s, j))
			}
			rows = append(rows, r)
		default:
			fail()
		}
	}
}
