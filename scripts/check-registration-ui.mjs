// Run after npm run build. Private, synthetic configuration; no API or DB access.
/* global fetch, AbortSignal */
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import assert from "node:assert/strict";

for (const flag of ["true", "false"]) {
  const reserve = createServer();
  await new Promise((resolve) => reserve.listen(0, "127.0.0.1", resolve));
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: "production", REGISTRATION_ENABLED: flag, NEXT_TELEMETRY_DISABLED: "1" }, stdio: "ignore",
  });
  const origin = `http://127.0.0.1:${port}`;
  try {
    let ready = false;
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error("Next exited before ready");
      try {
        const response = await fetch(`${origin}/login`, { signal: AbortSignal.timeout(1500) });
        if (response.status === 200) { ready = true; break; }
      } catch { /* Retry bounded private startup probe. */ }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert(ready, "Next startup deadline");
    const home = await fetch(origin);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /href="\/register"[^>]*>Get started/);
    const signup = await fetch(`${origin}/register`, { redirect: "manual" });
    assert.equal(signup.status, 200);
    assert.match(await signup.text(), /Create account/);
    const login = await fetch(`${origin}/login`);
    assert.equal(login.status, 200);
    assert.equal(/href="\/register"/.test(await login.text()), flag === "true");
    console.info(`PASS production registration UI: runtime flag ${flag}, Get started /register, registration form.`);
  } finally {
    child.kill("SIGTERM");
    if (child.exitCode === null && child.signalCode === null) await new Promise((resolve) => {
      child.once("exit", resolve);
      setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 6000).unref();
    });
  }
}
