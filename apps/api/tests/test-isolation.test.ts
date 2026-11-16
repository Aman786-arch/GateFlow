import { describe, expect, it } from "vitest";
import { isolatedDatabaseName } from "./helpers/test-database.js";

describe("PostgreSQL test safety before any connection", () => {
  it("accepts explicitly named test databases with TLS options", () => {
    expect(isolatedDatabaseName("postgresql://test:placeholder@example.test/gateflow_test_review?sslmode=verify-full&channel_binding=require")).toBe("gateflow_test_review");
  });
  it("rejects production names, alternate connection overrides and malformed secrets safely", () => {
    for (const url of ["postgresql://test:SENTINEL@example.test/gateflow", "postgresql://test:SENTINEL@example.test/gateflow_test?dbname=gateflow", "postgresql://test:SENTINEL@example.test/gateflow_test?options=-csearch_path=public", "postgresql://test:SENTINEL@example.test/gateflow_test?database=gateflow", "SENTINEL", "file:///gateflow_test"]) {
      let failure: unknown;
      try { isolatedDatabaseName(url); } catch (error) { failure = error; }
      expect(failure).toBeInstanceOf(Error);
      expect(String(failure)).not.toContain("SENTINEL");
    }
  });
});
