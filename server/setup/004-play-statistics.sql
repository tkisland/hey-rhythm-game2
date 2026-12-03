-- Additive migration. Safe to rerun. Existing ranking and share data are untouched.
CREATE TABLE IF NOT EXISTS rhythm_difficulty_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  ratings_public TINYINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at BIGINT UNSIGNED NULL
) ENGINE=InnoDB;
INSERT IGNORE INTO rhythm_difficulty_settings (id) VALUES (1);

CREATE TABLE IF NOT EXISTS rhythm_play_statistics (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  board_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  anonymous_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  result_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  base_score INT UNSIGNED NOT NULL,
  perfect_count INT UNSIGNED NOT NULL,
  great_count INT UNSIGNED NOT NULL,
  good_count INT UNSIGNED NOT NULL,
  miss_count INT UNSIGNED NOT NULL,
  completed_at BIGINT UNSIGNED NOT NULL,
  KEY board_date (board_id,completed_at),
  KEY identity_date (anonymous_hash,completed_at,board_id),
  KEY completion_date (completed_at),
  CONSTRAINT play_statistics_board FOREIGN KEY (board_id) REFERENCES rhythm_boards (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rhythm_difficulty_aggregates (
  board_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  source_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  play_count BIGINT UNSIGNED NOT NULL,
  anonymous_count BIGINT UNSIGNED NOT NULL,
  unidentified_count BIGINT UNSIGNED NOT NULL,
  cross_song_count BIGINT UNSIGNED NOT NULL,
  distribution JSON NOT NULL,
  median_base_score DECIMAL(8,1) NOT NULL,
  reached_90 BIGINT UNSIGNED NOT NULL,
  reached_95 BIGINT UNSIGNED NOT NULL,
  window_start BIGINT UNSIGNED NOT NULL,
  window_end BIGINT UNSIGNED NOT NULL,
  updated_at BIGINT UNSIGNED NOT NULL,
  aggregation_version INT UNSIGNED NOT NULL,
  rating_method_version INT UNSIGNED NULL,
  candidate_stars_x2 TINYINT UNSIGNED NULL,
  CONSTRAINT difficulty_aggregate_board FOREIGN KEY (board_id) REFERENCES rhythm_boards (id),
  CONSTRAINT difficulty_stars_range CHECK (candidate_stars_x2 BETWEEN 2 AND 10)
) ENGINE=InnoDB;
