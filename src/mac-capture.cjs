const { spawn } = require('node:child_process');
const path = require('node:path');

// AudioTee's default tap is mono. Supplying a sample rate selects signed 16-bit PCM.
class MacCapture {
  startSystemAudio(receive) {
    const { app } = require('electron');
    const executable = app.isPackaged ? path.join(process.resourcesPath, 'audiotee')
      : path.join(__dirname, '../node_modules/audiotee/bin/audiotee');
    const child = this.child = spawn(executable, ['--sample-rate', '48000'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let diagnostic = '';
    child.stdout.on('data', receive);
    child.stderr.on('data', data => { diagnostic = (diagnostic + data.toString()).slice(-1500); });
    child.once('error', error => { this.lastError = error; });
    child.once('close', code => {
      if (this.child) this.lastError ??= new Error(diagnostic || 'AudioTee exit ' + code);
    });
  }

  stop() {
    const child = this.child;
    this.child = null;
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      const timeout = setTimeout(() => child.kill('SIGKILL'), 2000);
      timeout.unref();
      child.once('close', () => clearTimeout(timeout));
    }
  }
}
module.exports = { MacCapture };
