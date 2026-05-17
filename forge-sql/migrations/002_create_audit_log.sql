CREATE TABLE audit_log (
  id             VARCHAR(36)  PRIMARY KEY,
  user_id        VARCHAR(128) NOT NULL,
  tool_name      VARCHAR(128),
  mcp_method     VARCHAR(64)  NOT NULL,
  input_summary  TEXT,
  result_status  VARCHAR(16),
  duration_ms    INT,
  created_at     BIGINT       NOT NULL
);

CREATE INDEX idx_user_created ON audit_log (user_id, created_at);
CREATE INDEX idx_created ON audit_log (created_at);
