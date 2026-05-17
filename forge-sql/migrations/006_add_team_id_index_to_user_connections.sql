-- team_id column already exists since v001; add lookup index only
CREATE INDEX idx_team ON user_connections (team_id);
