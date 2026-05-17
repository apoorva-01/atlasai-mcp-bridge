CREATE TABLE user_connections (
  id              VARCHAR(36)  PRIMARY KEY,
  atlassian_id    VARCHAR(128) NOT NULL UNIQUE,
  display_name    VARCHAR(256),
  email           VARCHAR(256),
  token_hash      VARCHAR(64)  NOT NULL,
  token_expiry    BIGINT       NOT NULL,
  plan_tier       VARCHAR(16)  NOT NULL DEFAULT 'free',
  team_id         VARCHAR(36),
  is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at      BIGINT       NOT NULL,
  last_active     BIGINT,
  INDEX idx_token_hash (token_hash),
  INDEX idx_active (is_active)
);
