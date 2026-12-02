import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'target', 'src-tauri/target', 'src-tauri/gen'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: ['src/**/domain/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'warn',
        {
          paths: [
            { name: 'react', message: 'Domain modules must not depend on React.' },
            { name: 'zustand', message: 'Domain modules must not depend on Zustand.' },
            { name: '@tauri-apps/api', message: 'Domain modules must not depend on Tauri.' },
          ],
          patterns: [
            { group: ['**/infrastructure/**', '**/ui/**'], message: 'Domain modules must not import infrastructure or UI.' },
          ],
        },
      ],
    },
  },
)
