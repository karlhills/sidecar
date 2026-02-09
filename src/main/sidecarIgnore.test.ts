import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIgnoreContent, shouldIgnorePath } from './sidecarIgnore';

test('sidecarignore matches common patterns', () => {
  const rules = parseIgnoreContent(`
# ignore
node_modules/
vendor/
*.pem
.env
secrets/**
**/dist/**
`);

  assert.equal(shouldIgnorePath(rules, 'node_modules/react/index.js').ignored, true);
  assert.equal(shouldIgnorePath(rules, 'vendor/autoload.php').ignored, true);
  assert.equal(shouldIgnorePath(rules, 'certs/local.pem').ignored, true);
  assert.equal(shouldIgnorePath(rules, '.env').ignored, true);
  assert.equal(shouldIgnorePath(rules, 'secrets/prod/key.txt').ignored, true);
  assert.equal(shouldIgnorePath(rules, 'src/dist/app.js').ignored, true);
  assert.equal(shouldIgnorePath(rules, 'src/main.ts').ignored, false);
});
