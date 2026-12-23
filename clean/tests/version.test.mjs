// One version, three places. The service worker caches the app under the package version and
// serves the cached copy first, so an app change that ships under an unchanged version never
// reaches a phone that already installed it. The three places must therefore agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { APP_VERSION } from '../src/core/persistence.js';

const json = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));

test('the version shown in the app is the version the offline cache is named after', () => {
  const pkg = json('../package.json');
  const lock = json('../package-lock.json');
  assert.equal(APP_VERSION, pkg.version, 'src/core/persistence.js and package.json disagree');
  assert.equal(lock.version, pkg.version, 'package-lock.json is behind package.json');
  assert.equal(lock.packages[''].version, pkg.version, 'package-lock.json is behind package.json');
});
