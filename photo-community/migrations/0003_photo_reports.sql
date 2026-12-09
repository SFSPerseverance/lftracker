CREATE TABLE photo_reports (
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 500),
  created INTEGER NOT NULL,
  PRIMARY KEY(photo_id, reporter_id)
);
CREATE INDEX photo_reports_recent ON photo_reports(created DESC, photo_id, reporter_id);
