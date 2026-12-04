CREATE TABLE workspace (
  id INTEGER PRIMARY KEY CHECK (id=1),
  payload TEXT NOT NULL,
  revision INTEGER NOT NULL,
  modified_at INTEGER NOT NULL
);
