BEGIN;
CREATE TABLE "request_events" (
 "id" UUID NOT NULL PRIMARY KEY,
 "owner_id" UUID NOT NULL,
 "route_id" UUID NOT NULL,
 "started_at" TIMESTAMPTZ(3) NOT NULL,
 "method" VARCHAR(16) NOT NULL,
 "http_status" SMALLINT,
 "duration_ms" DOUBLE PRECISION NOT NULL,
 "response_completed" BOOLEAN NOT NULL,
 "outcome" VARCHAR(32) NOT NULL,
 CONSTRAINT "request_events_route_owner_fkey" FOREIGN KEY ("route_id","owner_id") REFERENCES "api_routes"("id","owner_id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "request_events_duration_valid" CHECK (duration_ms >= 0 AND duration_ms < 'Infinity'::float8),
 CONSTRAINT "request_events_status_valid" CHECK (http_status BETWEEN 100 AND 599),
 CONSTRAINT "request_events_completion_valid" CHECK (NOT response_completed OR http_status IS NOT NULL),
 CONSTRAINT "request_events_method_valid" CHECK (method IN ('GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS','OTHER')),
 CONSTRAINT "request_events_outcome_valid" CHECK (outcome IN ('completed','rejected','rate_limited','timeout','upstream_error','client_aborted','payload_limit','dependency_unavailable'))
);
CREATE INDEX "request_events_owner_id_started_at_id_idx" ON "request_events"("owner_id","started_at","id");
CREATE INDEX "request_events_owner_id_route_id_started_at_idx" ON "request_events"("owner_id","route_id","started_at");
COMMIT;
