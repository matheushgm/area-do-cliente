import js from '@eslint/js'
import globals from 'globals'
import reactPlugin from 'eslint-plugin-react'
import reactHooksPlugin from 'eslint-plugin-react-hooks'
import prettierConfig from 'eslint-config-prettier'
import { REGRAS, isento, semModal } from './scripts/design_regras.mjs'

// Cor fixa, texto e raio fora da escala no código de tela (docs/design-system.md, onda 7).
// Mesmos padrões e exceções do inventário.
const FORA_DO_DESIGN = {
  hex: 'Cor em hex. Use um token: classe rl-* (bg-rl-card, text-rl-muted) ou corToken("purple") em style e SVG. Exceção só em scripts/design_regras.mjs, com o motivo.',
  rgb: 'Cor em rgb(). Use um token: corToken("purple", 0.1) ou rgb(var(--rl-purple) / 0.1). Exceção só em scripts/design_regras.mjs, com o motivo.',
  paleta: 'Cor crua do Tailwind. Use a classe do token: bg-rl-card, text-rl-text, border-rl-border, bg-rl-fill. Exceção só em scripts/design_regras.mjs, com o motivo.',
  textoPx: 'Texto fora da escala. Use text-2xs (11), text-xs (12), text-13, text-sm (14), text-base (16), text-xl (20) ou text-2xl (24).',
  raioPx: 'Raio fora da escala. Use rounded-lg (8), rounded-xl (12), rounded-2xl (16) ou rounded-full.',
  modal: 'Janela montada à mão. Use o <Modal> de src/components/UI/Modal.jsx (tipo centro, lado, gaveta ou visor).',
}
const proibe = (regras) => ['error', ...regras.flatMap((r) =>
  [`Literal[value=/${r.re.source}/]`, `TemplateElement[value.raw=/${r.re.source}/]`]
    .map((selector) => ({ selector, message: FORA_DO_DESIGN[r.id] })))]
const TELAS = { files: ['src/**/*.{js,jsx}'] }
const FORA = ['src/dev/**', 'src/i18n/**', 'src/**/Dev*.jsx']

export default [
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}'],
    plugins: {
      react: reactPlugin,
      'react-hooks': reactHooksPlugin,
    },
    languageOptions: {
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
        ...globals.es2021,
        process: 'readonly',
      },
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      ...reactPlugin.configs.recommended.rules,
      ...reactHooksPlugin.configs.recommended.rules,
      'react/react-in-jsx-scope': 'off',      // não necessário no React 17+
      'react/prop-types': 'off',              // sem PropTypes neste projeto
      'react/no-unescaped-entities': 'warn',  // avisar, não bloquear
      'react/display-name': 'warn',
      // react-hooks v7 — regras novas; downgrade para warn enquanto codebase não é refatorado
      'react-hooks/static-components': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'no-misleading-character-class': 'warn',
      'no-unused-vars': ['warn', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
      'no-console': 'off',
    },
  },
  // o último bloco que casa vale: tudo; isento de cor = só a janela; tela cheia e fundo de menu = só a cor
  { ...TELAS, ignores: FORA, rules: { 'no-restricted-syntax': proibe(REGRAS) } },
  { ...TELAS, ignores: [...FORA, (f) => !isento(f)], rules: { 'no-restricted-syntax': proibe(REGRAS.filter((r) => r.id === 'modal')) } },
  { ...TELAS, ignores: [...FORA, (f) => !semModal(f)], rules: { 'no-restricted-syntax': proibe(REGRAS.filter((r) => r.id !== 'modal')) } },
  prettierConfig,
]
