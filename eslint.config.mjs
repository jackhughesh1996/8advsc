import globals from 'globals';
import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*'],
  },
  {
    files: ['assets/**/*.js', 'elements-and-compounds/assets/**/*.js', 'fixtures/**/assets/**/*.js'],
    languageOptions: { globals: globals.browser },
    rules: { 'no-undef': 'error' },
  },
  { files: ['scripts/**/*.js', 'vite.config.js', 'worker/**/*.js'], languageOptions: { globals: globals.node }, rules: { 'no-undef': 'error' } },
  { files: ['tests/**/*.js'], languageOptions: { globals: { ...globals.browser, ...globals.node } }, rules: { 'no-undef': 'error' } },
  firebaseRulesPlugin.configs['flat/recommended'],
];
