CREATE TABLE user_connections (
  id              VARCHAR(36)  PRIMARY KEY,
  atlassian_id    VARCHAR(128) NOT NULL,
  display_name    VARCHAR(256),
  email           VARCHAR(256),
  token_hash      VARCHAR(64)  NOT NULL,
  token_expiry    BIGINT       NOT NULL,
  plan_tier       VARCHAR(16)  NOT NULL DEFAULT 'free',
  team_id         VARCHAR(36),
  is_active       TINYINT(1)   NOT NULL DEFAULT 1,
  created_at      BIGINT       NOT NULL,
  last_active     BIGINT
);

CREATE UNIQUE INDEX idx_atlassian_id ON user_connections (atlassian_id);
CREATE INDEX idx_token_hash ON user_connections (token_hash);
CREATE INDEX idx_active ON user_connections (is_active);
