import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { EverlainAuthService } from '../auth/authService.js';

/**
 * One-time, idempotent local bootstrap script for provisioning a personal Everlain account.
 * Reads credentials strictly from environment variables and NEVER logs passwords or hashes.
 *
 * Usage (PowerShell):
 *   $env:EVERLAIN_BOOTSTRAP_USER="Santi"
 *   $env:EVERLAIN_BOOTSTRAP_PASSWORD="<tu-contraseña-segura>"
 *   npm run bootstrap:user --workspace=@everlain/api
 */
export function runBootstrapFromEnv(env: NodeJS.ProcessEnv = process.env): {
  created: boolean;
  identifier: string;
  dbPath: string;
  mustChangePassword: boolean;
} {
  const dataDir = resolve(env.EVERLAIN_DATA_DIR || './data');
  const dbPath = resolve(env.EVERLAIN_AUTH_DB_PATH || resolve(dataDir, 'everlain-auth.db'));
  const identifier = (env.EVERLAIN_BOOTSTRAP_USER || 'Santi').trim();
  const name = (env.EVERLAIN_BOOTSTRAP_NAME || identifier).trim();
  const password = env.EVERLAIN_BOOTSTRAP_PASSWORD || '';
  const mustChangePassword = env.EVERLAIN_MUST_CHANGE_PASSWORD !== 'false';

  if (!password) {
    throw new Error(
      'Falta EVERLAIN_BOOTSTRAP_PASSWORD. Define la contraseña mediante variable de entorno (nunca en código ni commits).'
    );
  }

  mkdirSync(dirname(dbPath), { recursive: true });
  const auth = new EverlainAuthService({ dbPath });
  try {
    const result = auth.bootstrapUser({
      identifier,
      password,
      name,
      mustChangePassword,
    });
    return {
      created: result.created,
      identifier: result.user.email,
      dbPath,
      mustChangePassword: Boolean(result.user.mustChangePassword),
    };
  } finally {
    auth.close();
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('bootstrapUser.ts');

if (isDirectExecution) {
  try {
    const outcome = runBootstrapFromEnv();
    console.log(
      JSON.stringify({
        ok: true,
        status: outcome.created ? 'created' : 'already_exists',
        identifier: outcome.identifier,
        mustChangePassword: outcome.mustChangePassword,
        dbPath: outcome.dbPath,
      })
    );
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
