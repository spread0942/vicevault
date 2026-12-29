package main

const available = ` WHERE l.status IN ('online','scanning') AND v.available=1`
const eligible = ` FROM videos v JOIN libraries l ON l.id=v.library` + available + ` AND v.rating>=0`

func (d *database) daily(day string, shuffle bool) (pick row) {
	d.tx(func(q query) {
		previous := q("SELECT day,video FROM daily_pick")
		id := "0"
		if len(previous) > 0 {
			id = previous[0]["video"]
			shuffle = shuffle || previous[0]["day"] != day
		}
		current := q("SELECT v.id,v.name,v.subject,v.bytes"+eligible+" AND v.id=?", id)
		if len(current) > 0 {
			pick = current[0]
		}
		if pick == nil || shuffle {
			candidates := q("SELECT v.id,v.name,v.subject,v.bytes"+eligible+" AND v.id<>? ORDER BY random() LIMIT 1", id)
			if len(candidates) > 0 {
				pick = candidates[0]
			}
			if pick == nil {
				return
			}
			q("INSERT OR REPLACE INTO daily_pick VALUES(1,?,?)", day, pick["id"])
		}
		if len(q("SELECT 1"+eligible+" AND v.id<>? LIMIT 1", pick["id"])) > 0 {
			pick["another"] = "1"
		}
	})
	return
}
