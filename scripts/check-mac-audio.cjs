const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');

const resources = path.join(process.argv[2], 'Contents/Resources');
async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error('Fixture download HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

async function playback(wave) {
  // On hosted machines, the OS may not provide an output device or interactive recording consent.
  const tap = spawn(path.join(resources, 'audiotee'), ['--sample-rate', '48000'], { stdio: ['ignore', 'pipe', 'ignore'] });
  let loudFrames = 0;
  tap.stdout.on('data', pcm => {
    for (let i = 0; i + 1 < pcm.length; i += 2) if (Math.abs(pcm.readInt16LE(i)) > 100) loudFrames++;
  });
  let player;
  try {
    await delay(2000);
    player = spawn('/usr/bin/afplay', [wave], { stdio: 'ignore' });
    await Promise.race([new Promise(resolve => player.once('close', resolve)), delay(16000)]);
    await delay(500);
    if (loudFrames > 4800) console.log('Live Core Audio tap received audible PCM during playback.');
    else console.log('::notice::Live system audio was unavailable on this runner. Interactive permission and output-device testing remain required.');
  } finally {
    player?.kill();
    tap.kill('SIGKILL');
  }
}

async function main() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'songlens-audio-test-'));
  try {
    const [model, wav] = await Promise.all([
      download('https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny.en-q5_1.bin'),
      download('https://raw.githubusercontent.com/ggml-org/whisper.cpp/306c88f4d1286aec1bf96e544632897886af5501/samples/jfk.wav'),
    ]);
    assert.equal(createHash('sha256').update(model).digest('hex'), 'c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b');
    const modelPath = path.join(directory, 'model.bin');
    const sample = path.join(directory, 'sample.wav');
    await fs.writeFile(modelPath, model);
    await fs.writeFile(sample, wav);
    const output = path.join(directory, 'transcript');
    execFileSync(path.join(resources, 'whisper/whisper-cli'),
      ['-m', modelPath, '-l', 'en', '-ng', '-np', '-ojf', '-of', output, '-f', '-'], { input: wav, timeout: 100000 });
    const doc = JSON.parse(await fs.readFile(output + '.json', 'utf8'));
    assert.match(doc.transcription.map(line => line.text).join(' '), /your country/i);
    assert.equal(doc.result.language, 'en');
    console.log('Packaged Whisper transcribed the reference WAV from stdin.');
    await playback(sample);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
