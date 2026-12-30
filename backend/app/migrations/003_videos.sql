CREATE TABLE videos (
    id TEXT PRIMARY KEY,
    album_id TEXT NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK(provider IN ('youtube', 'vimeo')),
    video_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position >= 0),
    UNIQUE(album_id, position)
);
