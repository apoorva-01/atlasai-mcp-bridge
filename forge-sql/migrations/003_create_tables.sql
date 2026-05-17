CREATE TABLE IF NOT EXISTS user_connections (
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
  last_active     BIGINT,
  UNIQUE (atlassian_id),
  INDEX (token_hash),
  INDEX (is_active)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id             VARCHAR(36)  PRIMARY KEY,
  user_id        VARCHAR(128) NOT NULL,
  tool_name      VARCHAR(128),
  mcp_method     VARCHAR(64)  NOT NULL,
  input_summary  TEXT,
  result_status  VARCHAR(16),
  duration_ms    INT,
  created_at     BIGINT       NOT NULL,
  INDEX (user_id, created_at),
  INDEX (created_at)
);
