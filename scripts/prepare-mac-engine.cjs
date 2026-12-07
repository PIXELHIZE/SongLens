const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');

const revision = '306c88f4d1286aec1bf96e544632897886af5501';
const digest = 'f3585ebf64df3e41b26c45d93bdb38b423ca1de0bf40cc4b6d320254867a75df';

module.exports = async function prepareMacEngine() {
  const destination = path.join(__dirname, '../vendor/whisper');
  const binary = path.join(destination, 'whisper-cli');
  const stamp = path.join(destination, '.mac-engine-version');
  const version = revision + '-' + process.arch;
  if (await fs.readFile(stamp, 'utf8').catch(() => '') === version &&
      await fs.access(binary, fs.constants.X_OK).then(() => true, () => false)) return;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'songlens-build-'));
  try {
    const response = await fetch('https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/' + revision,
      { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error('whisper.cpp HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('Invalid whisper.cpp source archive');
    const archive = path.join(dir, 'whisper.tar.gz');
    await fs.writeFile(archive, bytes);
    execFileSync('tar', ['-xzf', archive, '-C', dir, '--strip-components', '1']);
    const build = path.join(dir, 'build');
    execFileSync('cmake', ['-S', dir, '-B', build, '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_OSX_DEPLOYMENT_TARGET=15.0',
      '-DBUILD_SHARED_LIBS=OFF', '-DGGML_NATIVE=OFF', '-DGGML_OPENMP=OFF', '-DGGML_METAL=OFF',
      '-DGGML_BLAS=OFF', '-DWHISPER_BUILD_TESTS=OFF', '-DWHISPER_BUILD_SERVER=OFF'], { stdio: 'inherit' });
    execFileSync('cmake', ['--build', build, '--target', 'whisper-cli', '--parallel', '3'], { stdio: 'inherit' });
    const built = path.join(build, 'bin/whisper-cli');
    execFileSync(built, ['--help'], { stdio: 'ignore' });
    await fs.copyFile(built, binary);
    await fs.chmod(binary, 0o755);
    await fs.writeFile(stamp, version);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
};
