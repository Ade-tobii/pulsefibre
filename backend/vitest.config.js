import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.js', 'tests/**/*.test.js'],
    setupFiles: ['./tests/setup.js'],
    // Tests share one Postgres database, so run files one at a time.
    fileParallelism: false,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL_TEST ?? 'postgres://pulse:pulse@localhost:5433/pulsefibre_test',
      JWT_SECRET: 'test-secret-test-secret-test-secret-123',
      ENCRYPTION_KEY: '1'.repeat(64),
      ADMIN_EMAIL: 'admin@test.local',
      ADMIN_PASSWORD: 'test-password-123',
      NETWORK_MODE: 'simulated',
      JOBS_ENABLED: 'false',
    },
  },
});
