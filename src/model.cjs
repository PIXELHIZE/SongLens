const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');
const path = require('node:path');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const name = 'ggml-large-v3-turbo-q5_0.bin';
const size = 574041195;
const digest = '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2';
const url = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/' + name;
const verified = new Map();

async function validModel(filename, signal) {
  const stat = await fsp.stat(filename).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!stat?.isFile() || stat.size !== size) return false;
  const signature = [stat.size, stat.mtimeMs, stat.ctimeMs].join('/');
  if (verified.get(filename) === signature) return true;
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(filename, { signal })) hash.update(bytes);
  if (hash.digest('hex') !== digest) return false;
  verified.set(filename, signature);
  return true;
}

async function ensureModel(directory, signal, onPhase) {
  signal.throwIfAborted();
  const model = path.join(directory, name);
  if (await validModel(model, signal)) return model;
  await fsp.mkdir(directory, { recursive: true });
  const temporary = model + '.' + randomUUID() + '.part';
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15 * 60_000)]);
  try {
    onPhase('model-download', 0);
    const response = await fetch(url, { signal: deadline });
    if (!response.ok || !response.body) throw new Error('Model HTTP ' + response.status);
    const hash = createHash('sha256');
    let received = 0;
    let progress = 0;
    const meter = new Transform({
      transform(bytes, _encoding, next) {
        received += bytes.length;
        if (received > size) return next(new Error('Invalid model size'));
        hash.update(bytes);
        const percent = Math.floor(received / size * 100);
        if (percent > progress) {
          progress = percent;
          onPhase('model-download', percent);
        }
        next(null, bytes);
      },
    });
    await pipeline(response.body, meter, fs.createWriteStream(temporary, { flags: 'wx' }), { signal: deadline });
    if (received !== size || hash.digest('hex') !== digest) throw new Error('Invalid model digest');
    deadline.throwIfAborted();
    await fsp.rename(temporary, model);
    const stat = await fsp.stat(model);
    verified.set(model, [stat.size, stat.mtimeMs, stat.ctimeMs].join('/'));
    return model;
  } finally {
    await fsp.rm(temporary, { force: true });
  }
}

module.exports = { ensureModel };
