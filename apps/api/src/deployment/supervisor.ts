import { spawn, type ChildProcess } from "node:child_process";

export function spawnSupervised(args: string[], options: { cwd: string; env: NodeJS.ProcessEnv; stdout: "inherit" | "ignore" }, failed: () => void): ChildProcess {
  const child = spawn(process.execPath, args, { ...options, stdio: ["ignore", options.stdout, "ignore"] });
  child.once("error", failed);
  child.once("exit", failed);
  return child;
}

export async function stopChildren(children: ChildProcess[], graceMs = 6000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const exits = children.map((child) => child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise<void>((resolve) => child.once("exit", () => resolve())));
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  await Promise.race([Promise.all(exits), new Promise<void>((resolve) => { timer = setTimeout(resolve, graceMs); })]);
  clearTimeout(timer);
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
}
