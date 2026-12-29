package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
)

type migrationPlan struct {
	Matched                   int
	Missing, Added, Conflicts []string
	Revision                  string
}

// The catalog lock excludes scans and other library edits across the comparison.
func (c *catalog) migration(id, path, revision string, apply bool) (migrationPlan, int) {
	plan := migrationPlan{Missing: []string{}, Added: []string{}, Conflicts: []string{}}
	libs := c.db.q("SELECT id,path,identity,generation FROM libraries WHERE id=?", id)
	if len(libs) != 1 {
		return plan, 404
	}
	dir, key, err := root(path)
	if err != nil {
		return plan, 422
	}
	defer dir.Close()
	if len(c.db.q("SELECT id FROM libraries WHERE path=? OR identity=?", path, key)) != 0 {
		return plan, 409
	}
	old := map[string]string{}
	for _, v := range c.db.q("SELECT path,bytes FROM videos WHERE library=?", id) {
		old[v["path"]] = v["bytes"]
	}
	files := []catalogFile{}
	err = walk(dir, "", func(p string, b, m int64) { files = append(files, catalogFile{p, b, m}) })
	if err != nil {
		return plan, 422
	}
	sort.Slice(files, func(i, j int) bool { return files[i].path < files[j].path })
	digest := sha256.New()
	enc := json.NewEncoder(digest)
	enc.Encode([]any{libs[0], path, key, old})
	for _, v := range files {
		enc.Encode([]any{v.path, v.size, v.mtime})
		size, ok := old[v.path]
		switch {
		case !ok:
			plan.Added = append(plan.Added, v.path)
		case size != strconv.FormatInt(v.size, 10):
			plan.Conflicts = append(plan.Conflicts, v.path)
		default:
			plan.Matched++
		}
		delete(old, v.path)
	}
	for p := range old {
		plan.Missing = append(plan.Missing, p)
	}
	sort.Strings(plan.Missing)
	plan.Revision = fmt.Sprintf("%x", digest.Sum(nil))
	check, current, err := root(path)
	if err != nil {
		return plan, 422
	}
	check.Close()
	if current != key {
		return plan, 409
	}
	if !apply {
		return plan, 200
	}
	if revision != plan.Revision || plan.Matched == 0 || len(plan.Conflicts) > 0 {
		return plan, 409
	}
	// Commit the verified snapshot without a second, independent catalog scan.
	c.db.tx(func(q query) {
		gen := q("UPDATE libraries SET path=?,identity=?,generation=generation+1,status='online' WHERE id=? RETURNING generation", path, key, id)[0]["generation"]
		for _, v := range files {
			indexVideo(q, id, gen, v)
		}
		q("UPDATE videos SET available=0 WHERE library=? AND (seen IS NULL OR seen<>?)", id, gen)
	})
	return plan, 200
}
