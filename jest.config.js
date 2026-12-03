const moduleNameMapper = { '^@/(.*)$': '<rootDir>/src/$1' };

/**
 * Two kinds of test. "logic" runs the pure code fast in plain Node. "render" draws real screens with React Native's
 * test renderer (jest-expo), so a screen that throws while drawing fails here instead of on a phone.
 * @type {import('jest').Config}
 */
module.exports = {
  projects: [
    { displayName: 'logic', preset: 'ts-jest', testEnvironment: 'node', roots: ['<rootDir>/tests'], testPathIgnorePatterns: ['/node_modules/', '/tests/render/'], moduleNameMapper },
    { displayName: 'render', preset: 'jest-expo', roots: ['<rootDir>/tests/render'], testMatch: ['**/*.test.tsx'], moduleNameMapper, setupFilesAfterEnv: ['<rootDir>/tests/render/setup.ts'] },
  ],
};
