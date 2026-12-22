import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

function loadFirstExisting(fileNames: string[]): void {
  for (const fileName of fileNames) {
    const filePath = path.resolve(process.cwd(), fileName);
    if (!fs.existsSync(filePath)) {
      continue;
    }

    // Existing process/container environment variables always win. This keeps
    // Docker Compose's env_file (`kryptic/.env`) authoritative in production.
    dotenv.config({ path: filePath, override: false });
    return;
  }
}

export function loadEnv(): void {
  const nodeEnv = process.env['NODE_ENV'] || 'development';

  // Local development prefers .env.dev and falls back to .env.development.
  // Local production builds use .env.production; in Docker the container
  // variables supplied by Compose's `.env` are already present.
  const files = nodeEnv === 'development'
    ? ['.env.dev', '.env.development']
    : [`.env.${nodeEnv}`];

  loadFirstExisting(files);
}
