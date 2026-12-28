package main

import "time"

func (d *database) initHistory() {
	d.q(`CREATE TABLE IF NOT EXISTS history_settings(
 slot INTEGER PRIMARY KEY CHECK(slot=1),enabled INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 0)`)
	d.q("INSERT OR IGNORE INTO history_settings(slot) VALUES(1)")
	d.q(`CREATE TABLE IF NOT EXISTS playback(
 video INTEGER PRIMARY KEY REFERENCES videos ON DELETE CASCADE,
 watched INTEGER NOT NULL,ms INTEGER NOT NULL,duration INTEGER NOT NULL)`)
	d.q(`CREATE TABLE IF NOT EXISTS daily_subject(
 slot INTEGER PRIMARY KEY CHECK(slot=1),day TEXT NOT NULL,library INTEGER REFERENCES libraries ON DELETE CASCADE,subject TEXT NOT NULL)`)
}

func (d *database) historySettings() row {
	return d.q("SELECT enabled,revision FROM history_settings")[0]
}

// Ignore writes from players that were open before a clear or settings change.
func (d *database) progress(id, revision string, ms, duration int64) bool {
	rows := d.q(`INSERT INTO playback(video,watched,ms,duration)
 SELECT v.id,unixepoch(),?,? FROM videos v JOIN history_settings s
 WHERE v.id=? AND s.enabled=1 AND s.revision=?
 ON CONFLICT(video) DO UPDATE SET watched=excluded.watched,ms=excluded.ms,duration=excluded.duration RETURNING video`, ms, duration, id, revision)
	return len(rows) > 0
}

func (d *database) discovery(now time.Time) map[string]any {
	result := map[string]any{}
	d.tx(func(q query) {
		const fields = "SELECT v.id,v.name,v.subject,v.library"
		result["random"] = q(fields + eligible + " ORDER BY random() LIMIT 10")
		day := now.Format(time.DateOnly)
		const groups = "SELECT v.library,v.subject,min(v.id) cover,count(*) total" + eligible + " AND v.subject<>''"
		const groupBy = " GROUP BY v.library,v.subject"
		subject := q(groups+" AND (v.library,v.subject) IN (SELECT library,subject FROM daily_subject WHERE day=?)"+groupBy, day)
		if len(subject) == 0 {
			subject = q(groups + groupBy + " ORDER BY random() LIMIT 1")
			if len(subject) > 0 {
				q("INSERT OR REPLACE INTO daily_subject VALUES(1,?,?,?)", day, subject[0]["library"], subject[0]["subject"])
			}
		}
		if len(subject) > 0 {
			result["subject"] = subject[0]
		}
		if q("SELECT enabled FROM history_settings")[0]["enabled"] != "1" {
			return
		}
		result["unseen"] = q(fields + eligible + " AND NOT EXISTS(SELECT 1 FROM playback WHERE video=v.id) ORDER BY random() LIMIT 10")
		const seen = fields + ",p.ms,p.duration,p.watched FROM playback p JOIN videos v ON v.id=p.video JOIN libraries l ON l.id=v.library WHERE l.status IN ('online','scanning') AND v.available=1 AND v.rating>=0"
		result["resume"] = q(seen + " AND p.ms>0 AND p.ms*100<p.duration*95 ORDER BY p.watched DESC,v.id DESC LIMIT 10")
		result["forgotten"] = q(seen+" AND p.watched<=? ORDER BY p.watched,v.id LIMIT 10", now.AddDate(0, 0, -30).Unix())
		result["favorites"] = q(seen+" AND v.rating=1 AND p.watched<=? ORDER BY p.watched,v.id LIMIT 10", now.AddDate(0, 0, -90).Unix())
	})
	return result
}
