import fs from "node:fs";
import path from "node:path";

/** Læser .env i projektmappen (hvis den findes) uden at overskrive variabler, der allerede er sat. */
export function loadEnv(): void {
  const file = path.join(process.cwd(), ".env");
  if (fs.existsSync(file)) process.loadEnvFile(file);
}
