CREATE TABLE flight_history (
  captured_at INTEGER PRIMARY KEY,
  tracks TEXT NOT NULL CHECK (json_valid(tracks))
);
