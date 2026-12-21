import { configApp } from '@adonisjs/eslint-config'
import { vue } from '@adonisjs/eslint-config/vue'

// Whatever the alias, the relative path or the extension: see docs/secrecy.md.
const secretModels = String.raw`(?:^|[\/#])(?:secrecy|models)\/+(?:.*\/)?(?:reservation|surprise)(?:\.[cm]?[jt]s)?(?:[?#].*)?$`
const message = 'Only app/secrecy/ reads Secrets: go through SecrecyService.'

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
      // `no-restricted-imports` only knows static imports.
      'no-restricted-syntax': [
        'error',
        ...[
          `ImportExpression > Literal.source[value=/${secretModels}/i]`,
          `ImportExpression > TemplateLiteral.source > TemplateElement[value.cooked=/${secretModels}/i]`,
          `TSImportType Literal[value=/${secretModels}/i]`,
        ].map((selector) => ({ selector, message })),
      ],
    },
  }
)
