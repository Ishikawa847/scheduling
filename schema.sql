-- D1 のコンソールで実行する

CREATE TABLE events (
  id TEXT PRIMARY KEY NOT NULL, -- 推測できないランダムな値
  title TEXT NOT NULL,
  dates TEXT NOT NULL           -- 候補日の JSON 配列。回答が入った後は順番を変えない
);

CREATE TABLE answers (
  id INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL,       -- events.id
  name TEXT NOT NULL,
  choices TEXT NOT NULL         -- ○ / △ / × の JSON 配列。events.dates と同じ順
);
