/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/main.ts',
    '!src/**/*.module.ts',
    '!src/**/dto/**',
    '!src/**/entities/**',
    '!src/**/*.controller.ts',
    '!src/common/common.module.ts',
    '!src/**/hcm.types.ts',
    '!src/**/mock-hcm.types.ts',
    '!src/hcm/fake-hcm.client.ts',
  ],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  coverageThreshold: {
    global: {
      statements: 80,
      branches: 60,
      functions: 80,
      lines: 80,
    },
    'src/requests/requests.service.ts': {
      statements: 90,
      branches: 70,
      functions: 90,
      lines: 90,
    },
    'src/sync/sync.service.ts': {
      statements: 90,
      branches: 85,
      functions: 90,
      lines: 90,
    },
    'src/mock-hcm/mock-hcm.service.ts': {
      statements: 90,
      branches: 70,
      functions: 90,
      lines: 90,
    },
  },
};
