// 作者：DBAA-LCT｜检查小程序与测试的 JavaScript 代码规范
import js from '@eslint/js'
import globals from 'globals'

export default [
  {
    files: ['miniprogram/**/*.js', 'tests/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        wx: 'readonly',
        App: 'readonly',
        Page: 'readonly',
        Component: 'readonly',
        Behavior: 'readonly',
        getApp: 'readonly',
        getCurrentPages: 'readonly',
        requirePlugin: 'readonly'
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { caughtErrors: 'none', argsIgnorePattern: '^_' }]
    }
  },
  {
    files: ['miniprogram/models/**/*.js'],
    rules: {
      'no-restricted-globals': ['error', 'wx', 'getApp', 'getCurrentPages', 'Page', 'Component'],
      'no-restricted-modules': [
        'error',
        { patterns: ['**/api/**', '**/storage/**', '**/services/**'] }
      ]
    }
  },
  {
    files: ['miniprogram/**/*.js'],
    ignores: ['miniprogram/api/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...['Literal[value', 'TemplateElement[value.raw'].map(attribute => ({
          selector: attribute + '=/^\\/(me\\/checkins|checkins|auth\\/web)([/?]|$)/]',
          message: '请复用 api/checkins.js 或 api/web-login.js 中的接口。'
        }))
      ]
    }
  }
]
