import { inject } from 'vitest';

const { runtimeUrl, migrationUrl } = inject('e2eDatabase');
process.env.DATABASE_URL = runtimeUrl;
process.env.DATABASE_MIGRATION_URL = migrationUrl;
