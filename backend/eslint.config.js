import eslint from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const OUTER_LAYERS = ['@prisma/*', '**/generated/**', '**/infrastructure/**', '**/presentation/**', 'express', 'sharp'];

export default defineConfig(
  globalIgnores(['dist', 'coverage', 'src/generated', 'eslint.config.js']),
  eslint.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  // supertest types every response body as any; the assertions check its shape.
  {
    files: ['test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
    },
  },
  // Clean Architecture: dependencies point inwards.
  {
    files: ['src/modules/*/application/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: OUTER_LAYERS }] },
  },
  {
    files: ['src/modules/*/domain/**/*.ts', 'src/shared/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...OUTER_LAYERS, '@nestjs/*', '**/application/**'] }] },
  },
);
