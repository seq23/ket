CREATE TABLE pending_checkout (
  customer TEXT PRIMARY KEY,
  ending TEXT NOT NULL,
  reservation TEXT NOT NULL
);
