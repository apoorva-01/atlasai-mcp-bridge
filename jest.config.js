module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  passWithNoTests: true,
  collectCoverageFrom: ['src/**/*.ts'],
  moduleNameMapper: {
    '^@forge/(.*)$': '<rootDir>/tests/__mocks__/@forge/$1.ts'
  }
};
