CREATE TABLE libraries(id INTEGER PRIMARY KEY AUTOINCREMENT,path TEXT UNIQUE NOT NULL,identity TEXT NOT NULL,status TEXT DEFAULT 'offline',generation INTEGER DEFAULT 0);
CREATE TABLE videos(id INTEGER PRIMARY KEY AUTOINCREMENT,library INTEGER REFERENCES libraries ON DELETE CASCADE,path TEXT NOT NULL,name TEXT NOT NULL,subject TEXT NOT NULL,bytes INTEGER,mtime INTEGER,added INTEGER DEFAULT(unixepoch()),seen INTEGER,available INTEGER DEFAULT 1,rating INTEGER DEFAULT 0 CHECK(rating BETWEEN -1 AND 1),UNIQUE(library,path));
CREATE INDEX subjects ON videos(library,subject);
CREATE INDEX recent ON videos(added DESC,id DESC);
CREATE INDEX likes ON videos(rating,id);
CREATE TABLE tags(video INTEGER REFERENCES videos ON DELETE CASCADE,tag TEXT NOT NULL,manual INTEGER NOT NULL,PRIMARY KEY(video,tag,manual)) WITHOUT ROWID;
CREATE INDEX bytag ON tags(tag,manual,video);
CREATE VIEW visible_tags AS SELECT video,tag,manual FROM tags t WHERE manual=1 OR EXISTS(SELECT 1 FROM tags x WHERE x.tag=t.tag AND x.manual=0 LIMIT 1 OFFSET 5);
PRAGMA user_version=1;
