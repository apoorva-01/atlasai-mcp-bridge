CREATE TABLE team_profiles (
  id                       VARCHAR(36)  PRIMARY KEY,
  installation_id          VARCHAR(64)  NOT NULL,
  name                     VARCHAR(128) NOT NULL,
  allowed_tool_names_json  TEXT,
  created_at               BIGINT       NOT NULL
);

CREATE UNIQUE INDEX idx_install_name ON team_profiles (installation_id, name);
