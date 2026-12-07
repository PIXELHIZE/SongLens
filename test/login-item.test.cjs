const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createLoginItem, LOGIN_FLAG } = require('../src/login-item.cjs');

test('portable startup follows a moved executable and respects Windows and app opt-outs', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'songlens-login-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'login-item-path.json');
  let registered;
  const app = {
    getLoginItemSettings({ path }) {
      return { launchItems: registered?.path === path ? [registered] : [] };
    },
    setLoginItemSettings(options) {
      registered = options.openAtLogin ? { ...options, scope: 'user' } : undefined;
    },
  };
  const first = createLoginItem(app, 'first.exe', file);
  first.initialize();
  assert.equal(first.enabled(), true);
  assert.deepEqual(registered.args, [LOGIN_FLAG]);
  const moved = createLoginItem(app, 'moved.exe', file);
  moved.initialize();
  assert.equal(registered.path, 'moved.exe');
  registered.enabled = false;
  moved.initialize();
  assert.equal(moved.enabled(), false);

  const updated = createLoginItem(app, 'updated.exe', file);
  updated.initialize();
  assert.equal(updated.enabled(), false);
  updated.set(true);
  assert.equal(updated.enabled(), true);
  updated.set(false);
  updated.initialize();
  assert.equal(registered, undefined);
  const relocated = createLoginItem(app, 'relocated.exe', file);
  relocated.initialize();
  assert.equal(relocated.enabled(), false);
});
