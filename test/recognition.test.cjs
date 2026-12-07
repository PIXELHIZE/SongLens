const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Shazam, NoMatchesFoundError } = require('shazamio-api');
const capture = require('../src/capture.cjs');
const lyrics = require('../src/lyrics.cjs');

test('an unsuccessful first lyric lookup retries exactly once using the final recording', async t => {
  const first = Buffer.from('first recording');
  const last = Buffer.from('final recording');
  const heard = [];
  const match = { title: 'Song', source: 'lyrics' };
  const recorder = t.mock.method(capture, 'capturePlayback', async ({ onFirstSample }) => {
    if (!onFirstSample) return { sample: last };
    onFirstSample(first);
    return { sample: first, fullSample: () => first };
  });
  t.mock.method(Shazam.prototype, 'recognize', async () => { throw new NoMatchesFoundError(); });
  let finalResult = match;
  t.mock.method(lyrics, 'findByLyrics', async sample => {
    heard.push(sample);
    return sample === last ? finalResult : null;
  });
  const { identifyPlayback } = require('../src/recognize.cjs');
  const search = () => identifyPlayback(10, new AbortController().signal, () => {}, { language: 'auto' });
  assert.equal(await search(), match);
  finalResult = null;
  await assert.rejects(search(), NoMatchesFoundError);
  assert.deepEqual(heard, [first, last, first, last]);
  assert.equal(recorder.mock.callCount(), 4);
});
