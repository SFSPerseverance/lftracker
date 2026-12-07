CREATE TABLE users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL, display_name TEXT NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE photos (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  aircraft TEXT NOT NULL, livery TEXT NOT NULL, configuration TEXT NOT NULL,
  caption TEXT NOT NULL, media_type TEXT NOT NULL, created INTEGER NOT NULL,
  score INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX photo_rank ON photos(aircraft, livery, score DESC, created DESC, id);
CREATE INDEX photo_recent ON photos(created DESC, id);
CREATE INDEX photo_submitter ON photos(user_id, created DESC);
CREATE TABLE votes (
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(photo_id, user_id)
);
CREATE TRIGGER vote_added AFTER INSERT ON votes BEGIN
  UPDATE photos SET score = score + 1 WHERE id = NEW.photo_id;
END;
CREATE TRIGGER vote_removed AFTER DELETE ON votes BEGIN
  UPDATE photos SET score = score - 1 WHERE id = OLD.photo_id;
END;
CREATE TABLE comments (
  id TEXT PRIMARY KEY, photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id), body TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX photo_comments ON comments(photo_id, created DESC, id);
CREATE INDEX commenter_time ON comments(user_id, created DESC);
