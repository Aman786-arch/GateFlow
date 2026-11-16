import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const template = await readFile(new URL("../.env.example", import.meta.url), "utf8");
const contents = template
  .replaceAll("REPLACE_DATABASE_PASSWORD", randomBytes(24).toString("hex"))
  .replaceAll("REPLACE_REDIS_PASSWORD", randomBytes(24).toString("hex"));
try {
  await writeFile(new URL("../.env", import.meta.url), contents, { flag: "wx", mode: 0o600 });
  console.info("Created ignored .env with random local credentials. No values were printed.");
} catch (error) {
  if (error?.code === "EEXIST") console.info(".env already exists; preserved it unchanged.");
  else throw error;
}
