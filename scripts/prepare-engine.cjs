const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');

const directory = path.join(__dirname, '../vendor/whisper');
const archiveHash = '49dcc16de826f20bd53d44f947a1ae49dfa81f86cad67a64d80820cb192d674a';
const url = 'https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip';
const cpus = ['alderlake', 'cannonlake', 'cascadelake', 'haswell', 'icelake', 'sandybridge', 'skylakex', 'sse42', 'x64'];
const files = ['whisper-cli.exe', 'whisper.dll', 'ggml.dll', 'ggml-base.dll', ...cpus.map(cpu => 'ggml-cpu-' + cpu + '.dll')];

async function prepare() {
  const stamp = path.join(directory, '.engine-version');
  const installed = await fs.readdir(directory);
  if (files.every(file => installed.includes(file)) && await fs.readFile(stamp, 'utf8').catch(() => '') === archiveHash) return;
  const staging = await fs.mkdtemp(path.join(os.tmpdir(), 'songlens-engine-'));
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error('whisper.cpp HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== archiveHash) throw new Error('Invalid whisper.cpp archive');
    const archive = path.join(staging, 'engine.zip');
    await fs.writeFile(archive, bytes);
    execFileSync('tar.exe', ['-xf', archive, '-C', staging, ...files.map(file => 'Release/' + file)], { windowsHide: true });
    for (const file of files) {
      const source = await fs.readFile(path.join(staging, 'Release', file));
      const target = path.join(directory, file);
      const existing = await fs.readFile(target).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (!existing?.equals(source)) await fs.writeFile(target, source);
    }
    await fs.writeFile(stamp, archiveHash);
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}
const build = process.platform === 'darwin' ? require('./prepare-mac-engine.cjs') : prepare;
build().catch(error => { console.error(error.message); process.exitCode = 1; });
