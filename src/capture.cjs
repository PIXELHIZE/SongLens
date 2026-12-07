const mac = process.platform === 'darwin';
const Recorder = mac ? require('./mac-capture.cjs').MacCapture : require('loopback-capture').LoopbackCapture;

const SAMPLE_RATE = 48_000;
const CHANNELS = mac ? 1 : 2;
const FRAME_BYTES = CHANNELS * 2;
const BYTES_PER_SECOND = SAMPLE_RATE * FRAME_BYTES;
const QUICK_SECONDS = 5;

class CaptureError extends Error {
  constructor(code, cause) {
    super(code, { cause });
    this.code = code;
  }
}

// Check both channels in 20 ms blocks. A single transient is insufficient for a lookup.
function sampleWav(pcm) {
  if (pcm.length < QUICK_SECONDS * BYTES_PER_SECOND) return null;
  const blockSize = BYTES_PER_SECOND / 50;
  let audibleBytes = 0;
  for (let from = 0; from < pcm.length; from += blockSize) {
    const end = Math.min(pcm.length, from + blockSize);
    let power = 0;
    let samples = 0;
    for (let offset = from; offset + 1 < end; offset += 10) {
      const value = pcm.readInt16LE(offset) / 32768;
      power += value * value;
      samples++;
    }
    if (power > samples * 0.000001) audibleBytes += end - from;
  }
  return audibleBytes >= 1.5 * BYTES_PER_SECOND ? toWav(pcm) : null;
}

function capturePlayback({ duration, signal, onFirstSample }) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const recorder = new Recorder();
    const quickBytes = onFirstSample ? QUICK_SECONDS * BYTES_PER_SECOND : 0;
    const pcm = Buffer.allocUnsafe(quickBytes + duration * BYTES_PER_SECOND);
    let written = 0;
    let extendedStart = onFirstSample ? null : 0;
    let timer;
    let errorPoll;
    let started = false;
    let finished = false;

    function finish(error) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearInterval(errorPoll);
      signal.removeEventListener('abort', cancel);
      if (started) {
        try {
          recorder.stop();
        } catch (cause) {
          error ??= new CaptureError('device', cause);
        }
      }
      if (error) return reject(error);
      const sample = sampleWav(pcm.subarray(extendedStart, written));
      if (sample) resolve({ sample, fullSample: () => toWav(pcm.subarray(0, written)) });
      else reject(new CaptureError('silent'));
    }

    function finishQuick() {
      clearTimeout(timer);
      const end = Math.min(written, quickBytes);
      onFirstSample(sampleWav(pcm.subarray(0, end)));
      // Keep two seconds in common so music crossing the first boundary stays intact.
      extendedStart = Math.max(0, end - 2 * BYTES_PER_SECOND);
      timer = setTimeout(finish, (duration + 3) * 1000);
    }

    function receive(chunk) {
      if (finished) return;
      if (mac && !written && chunk.length) {
        clearTimeout(timer);
        timer = sampleDeadline();
      }
      const size = Math.min(chunk.length, pcm.length - written);
      chunk.copy(pcm, written, 0, size);
      written += size;
      if (extendedStart === null && written >= quickBytes) finishQuick();
      if (extendedStart !== null && written >= extendedStart + duration * BYTES_PER_SECOND) {
        written = extendedStart + duration * BYTES_PER_SECOND;
        finish();
      }
    }

    function cancel() { finish(signal.reason); }

    function sampleDeadline() {
      return onFirstSample ? setTimeout(finishQuick, (QUICK_SECONDS + 1) * 1000)
        : setTimeout(finish, (duration + 3) * 1000);
    }

    try {
      recorder.startSystemAudio(receive);
      started = true;
      signal.addEventListener('abort', cancel, { once: true });
      // The first macOS tap may wait for a user to grant system audio permission.
      timer = mac ? setTimeout(() => finish(new CaptureError('mac-audio')), 60000) : sampleDeadline();
      errorPoll = setInterval(() => {
        if (recorder.lastError) finish(new CaptureError(mac ? 'mac-audio' : 'device', recorder.lastError));
      }, 250);
    } catch (cause) {
      finish(new CaptureError('device', cause));
    }
  });
}

function toWav(pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(pcm.length + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(BYTES_PER_SECOND, 28);
  header.writeUInt16LE(FRAME_BYTES, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

module.exports = { capturePlayback, CaptureError, QUICK_SECONDS };
