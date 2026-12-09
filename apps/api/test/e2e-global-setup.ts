import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Client } from 'pg';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    e2eDatabase: { runtimeUrl: string; migrationUrl: string };
  }
}

function containerEngine() {
  for (const engine of ['podman', 'docker']) {
    try {
      execFileSync(engine, ['info'], { stdio: 'ignore' });
      return engine;
    } catch {
      // Try the next runtime when the executable or daemon is unavailable.
    }
  }
  throw new Error(
    'A working Podman or Docker runtime is required for e2e tests.',
  );
}

async function connectWhenReady(url: string) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const client = new Client({
      connectionString: url,
      connectionTimeoutMillis: 500,
    });
    try {
      await client.connect();
      return client;
    } catch {
      await client.end();
      await setTimeout(500);
    }
  }
  throw new Error('The isolated PostgreSQL instance did not become ready.');
}

export async function setup(project: TestProject) {
  if (process.env.E2E_USE_EXISTING_DB === '1') {
    const runtimeUrl = process.env.DATABASE_URL;
    const migrationUrl = process.env.DATABASE_MIGRATION_URL;
    if (!runtimeUrl || !migrationUrl) {
      throw new Error(
        'Provide both database URLs for the pre-migrated test database.',
      );
    }
    project.provide('e2eDatabase', { runtimeUrl, migrationUrl });
    return;
  }

  const runtime = containerEngine();
  const name = `cadence-e2e-${randomUUID()}`;
  const password = randomUUID();
  const appPassword = randomUUID();
  const cleanup = () => {
    execFileSync(runtime, ['rm', '-f', name], { stdio: 'ignore' });
  };

  execFileSync(
    runtime,
    [
      'run',
      '-d',
      '--name',
      name,
      '-e',
      `POSTGRES_PASSWORD=${password}`,
      '-e',
      'POSTGRES_DB=cadence_e2e',
      '-p',
      '127.0.0.1::5432',
      'docker.io/library/postgres:15-alpine',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );

  try {
    const binding = execFileSync(runtime, ['port', name, '5432/tcp'], {
      encoding: 'utf8',
    }).trim();
    const port = binding.match(/^127\.0\.0\.1:(\d+)$/)?.[1];
    if (!port)
      throw new Error('Could not determine the isolated PostgreSQL port.');
    const migrationUrl = `postgresql://postgres:${password}@127.0.0.1:${port}/cadence_e2e`;
    const runtimeUrl = `postgresql://cadence_app:${appPassword}@127.0.0.1:${port}/cadence_e2e`;
    const client = await connectWhenReady(migrationUrl);
    try {
      // This password is generated as a UUID within this test process.
      await client.query(
        `CREATE ROLE cadence_app WITH LOGIN PASSWORD '${appPassword}' NOSUPERUSER NOBYPASSRLS`,
      );
      await client.query('GRANT USAGE ON SCHEMA public TO cadence_app');
    } finally {
      await client.end();
    }

    execFileSync('./node_modules/.bin/drizzle-kit', ['migrate'], {
      env: {
        ...process.env,
        DATABASE_MIGRATION_URL: migrationUrl,
        DATABASE_URL: runtimeUrl,
      },
      stdio: 'inherit',
    });
    project.provide('e2eDatabase', { runtimeUrl, migrationUrl });
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
}
