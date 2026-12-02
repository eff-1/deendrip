import { createClient, type Client } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';

let tursoClientInstance: Client | null = null;

export function getTursoClient(): Client | null {
  if (process.env.DEENDRIP_LOCAL_DB_ONLY === '1') return null;
  if (tursoClientInstance) return tursoClientInstance;

  let url = (process.env.TURSO_DATABASE_URL || '').trim();
  let authToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

  // Fallback to read from .env.local in local development if process.env was initialized early
  if (!url || !authToken) {
    try {
      const envPath = path.join(process.cwd(), '.env.local');
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          if (!url && trimmed.startsWith('TURSO_DATABASE_URL=')) {
            url = trimmed
              .slice('TURSO_DATABASE_URL='.length)
              .trim()
              .replace(/^["']|["']$/g, '');
          }
          if (!authToken && trimmed.startsWith('TURSO_AUTH_TOKEN=')) {
            authToken = trimmed
              .slice('TURSO_AUTH_TOKEN='.length)
              .trim()
              .replace(/^["']|["']$/g, '');
          }
        }
      }
    } catch {
      // Ignore file read errors in serverless environments
    }
  }

  if (url && authToken) {
    tursoClientInstance = createClient({ url, authToken });
    return tursoClientInstance;
  }

  return null;
}
