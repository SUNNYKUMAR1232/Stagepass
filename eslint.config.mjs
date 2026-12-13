import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**'] },
  ...tseslint.configs.recommended,
  { rules: {
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    'no-duplicate-imports': 'error',
    'no-unreachable': 'error',
    'no-constant-condition': 'error',
    'no-unsafe-finally': 'error',
    'eqeqeq': ['error', 'always', { null: 'ignore' }]
  } },
  { files: ['apps/backend/src/booking/{domain,use-cases}.ts'], rules: {
    'no-restricted-imports': ['error', { patterns: ['@nestjs/*', '@prisma/*', '../*', './prisma-*'] }]
  } }
)
