const fs = require('node:fs');
const { writeSettings } = require('./settings.cjs');

const LOGIN_FLAG = '--start-in-tray';

function createLoginItem(app, executable, pathFile) {
  const name = 'SongLens';
  const args = [LOGIN_FLAG];
  const entry = path => app.getLoginItemSettings({ path, args }).launchItems
    .find(item => item.scope === 'user' && item.name === name);

  function enabled() {
    return entry(executable)?.enabled === true;
  }

  function set(on) {
    app.setLoginItemSettings({ name, path: executable, args, openAtLogin: on, enabled: on });
    if (enabled() !== on) throw new Error('Could not update the Windows startup item');
  }

  function initialize() {
    let previous;
    try {
      previous = JSON.parse(fs.readFileSync(pathFile, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (previous?.toLowerCase() === executable.toLowerCase()) return;
    // Windows owns the enabled state. Preserve a disabled or removed entry when the portable EXE moves.
    if (!entry(executable)) {
      const old = previous && entry(previous);
      if (!previous || old) set(old ? old.enabled : true);
    }
    writeSettings(pathFile, executable);
  }

  return { initialize, enabled, set };
}

module.exports = { createLoginItem, LOGIN_FLAG };
