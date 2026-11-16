// Test-only: do not import dotenv or fall back to the development DATABASE_URL.
export function isolatedDatabaseName(connection: string): string {
  let url: URL;
  try { url = new URL(connection); }
  catch { throw new Error("Invalid TEST_DATABASE_URL; connection details omitted."); }
  let name: string;
  try { name = decodeURIComponent(url.pathname.slice(1)); }
  catch { throw new Error("Invalid test database name."); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !/^gateflow_test(?:_[a-z0-9]+)?$/.test(name)) {
    throw new Error("Refusing test connection: database must be named gateflow_test or gateflow_test_<suffix>.");
  }
  for (const parameter of url.searchParams.keys()) {
    if (!["sslmode", "channel_binding"].includes(parameter)) {
      throw new Error("Refusing connection overrides in TEST_DATABASE_URL; only sslmode and channel_binding are accepted.");
    }
  }
  return name;
}
