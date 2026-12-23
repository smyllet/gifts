import { configApp } from '@adonisjs/eslint-config'
import { vue } from '@adonisjs/eslint-config/vue'

// Whatever the alias, the relative path or the extension: see docs/secrecy.md.
const secretModels = String.raw`(?:^|[\/#])(?:secrecy|models)\/+(?:.*\/)?(?:reservation|surprise)(?:\.[cm]?[jt]s)?(?:[?#].*)?$`
const message = 'Only app/secrecy/ reads Secrets: go through SecrecyService.'

// Descendants, not children: `as const`, `satisfies` and the like wrap the path.
const secretModelLoads = [
  'ImportExpression',
  'TSImportType',
  'CallExpression[callee.name="require"]',
  'CallExpression[callee.object.name="require"][callee.property.name="resolve"]',
  'CallExpression[callee.callee.name="createRequire"]',
].flatMap((load) => [
  { selector: `${load} Literal[value=/${secretModels}/i]`, message },
  { selector: `${load} TemplateElement[value.cooked=/${secretModels}/i]`, message },
])

export default configApp(
  ...vue,
  {
    name: 'inertia-vue ts overrides',
    files: ['inertia/**/*.ts'],
    rules: {
      'vue/component-api-style': 'off',
    },
  },
  {
    name: 'secret models stay in app/secrecy',
    files: ['**/*.{js,mjs,cjs,ts,mts,cts,vue}'],
    ignores: ['app/secrecy/**', 'tests/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: secretModels, message }] }],
      // `no-restricted-imports` only knows static imports, and core rules skip Vue templates.
      'no-restricted-syntax': ['error', ...secretModelLoads],
      'vue/no-restricted-syntax': ['error', ...secretModelLoads],
    },
  }
)
