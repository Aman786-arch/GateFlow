-- Additive: existing users and sessions are not modified.
BEGIN;
CREATE TABLE "api_routes" (
  "id" UUID NOT NULL,
  "owner_id" UUID NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "path" VARCHAR(200) NOT NULL,
  "upstream_service_id" VARCHAR(64) NOT NULL,
  "methods" TEXT[] NOT NULL,
  "rate_limit_per_minute" INTEGER NOT NULL,
  "timeout_ms" INTEGER NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "api_routes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "api_routes_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "api_routes_name_valid" CHECK (length(btrim("name")) BETWEEN 1 AND 80 AND "name" = btrim("name")),
  CONSTRAINT "api_routes_path_valid" CHECK ("path" ~ '^/([A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*)?$'),
  CONSTRAINT "api_routes_methods_valid" CHECK (cardinality("methods") BETWEEN 1 AND 6 AND array_position("methods", NULL) IS NULL AND "methods" <@ ARRAY['GET','HEAD','POST','PUT','PATCH','DELETE']::text[]),
  CONSTRAINT "api_routes_limit_valid" CHECK ("rate_limit_per_minute" BETWEEN 1 AND 120),
  CONSTRAINT "api_routes_timeout_valid" CHECK ("timeout_ms" BETWEEN 1000 AND 10000),
  CONSTRAINT "api_routes_archive_disabled" CHECK ("archived_at" IS NULL OR "enabled" = false)
);
CREATE UNIQUE INDEX "api_routes_id_owner_id_key" ON "api_routes"("id", "owner_id");
-- Disabled routes reserve their path too. Archiving frees it for reuse.
CREATE UNIQUE INDEX "api_routes_owner_path_active_key" ON "api_routes"("owner_id", "path") WHERE "archived_at" IS NULL;
CREATE INDEX "api_routes_owner_id_id_idx" ON "api_routes"("owner_id", "id");

CREATE TABLE "api_keys" (
  "id" UUID NOT NULL,
  "owner_id" UUID NOT NULL,
  "route_id" UUID NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "key_hash" CHAR(64) NOT NULL,
  "display_prefix" VARCHAR(24) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "revoked_at" TIMESTAMPTZ(3),
  CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "api_keys_route_id_owner_id_fkey" FOREIGN KEY ("route_id", "owner_id") REFERENCES "api_routes"("id", "owner_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "api_keys_name_valid" CHECK (length(btrim("name")) BETWEEN 1 AND 80 AND "name" = btrim("name")),
  CONSTRAINT "api_keys_hash_valid" CHECK ("key_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "api_keys_expiry_valid" CHECK ("expires_at" > "created_at")
);
CREATE UNIQUE INDEX "api_keys_key_hash_key" ON "api_keys"("key_hash");
CREATE UNIQUE INDEX "api_keys_id_route_id_owner_id_key" ON "api_keys"("id", "route_id", "owner_id");
CREATE INDEX "api_keys_owner_id_id_idx" ON "api_keys"("owner_id", "id");
CREATE INDEX "api_keys_route_id_owner_id_idx" ON "api_keys"("route_id", "owner_id");
COMMIT;
