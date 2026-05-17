CREATE TABLE custom_tools (
  id              VARCHAR(36)  PRIMARY KEY,
  installation_id VARCHAR(64)  NOT NULL,
  name            VARCHAR(64)  NOT NULL,
  description     TEXT,
  handler_type    VARCHAR(32)  NOT NULL,
  config_json     TEXT         NOT NULL,
  required_plan   VARCHAR(16)  NOT NULL DEFAULT 'pro',
  enabled         TINYINT(1)   NOT NULL DEFAULT 1,
  created_by      VARCHAR(128),
  created_at      BIGINT       NOT NULL
);

CREATE UNIQUE INDEX idx_install_name ON custom_tools (installation_id, name);
CREATE INDEX idx_install_enabled ON custom_tools (installation_id, enabled);
