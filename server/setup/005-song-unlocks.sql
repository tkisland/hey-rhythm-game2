-- Additive migration. No backfill, resets or deletion of existing play records.
CREATE TABLE IF NOT EXISTS rhythm_song_unlock_progress (
  id TINYINT UNSIGNED PRIMARY KEY,
  starts_at BIGINT UNSIGNED NOT NULL,
  play_count BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rhythm_song_unlocks (
  song_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  unlocked_at BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB;
