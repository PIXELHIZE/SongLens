const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { lookupLyrics } = require('../src/lyrics.cjs');
const { ensureModel } = require('../src/model.cjs');
const { DEFAULT_SETTINGS, validateSettings } = require('../src/settings.cjs');

const lines = ['Across the quiet silver river', 'We planted lanterns in the sand'];
const transcript = lines.map(text => ({ text, tokens: text.split(' ').map(word => ({ text: word, p: 0.9 })) }));
const song = { kind: 'song', trackName: 'Lanterns', artistName: 'Singer One', trackId: 1 };

function services(t, catalog, lyrics) {
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.hostname === 'itunes.apple.com') return Response.json({ results: catalog });
    assert.equal(url.hostname, 'lrclib.net');
    const artistName = url.searchParams.get('artist_name');
    const trackName = url.searchParams.get('track_name');
    return Response.json([{ artistName, trackName, plainLyrics: lyrics }]);
  });
}

test('a catalog hit needs independent lyric evidence', async t => {
  services(t, [song], 'Another song with unrelated lyrics.');
  assert.equal(await lookupLyrics(transcript, new AbortController().signal, () => {}), null);
});

test('ambiguous recordings return the corroborated composition without a performer', async t => {
  services(t, [song, { ...song, artistName: 'Singer Two', trackId: 2 }], lines.join('\n'));
  const found = await lookupLyrics(transcript, new AbortController().signal, () => {});
  assert.equal(found.title, 'Lanterns');
  assert.equal(found.artist, '');
  assert.match(found.songPage, /music\.apple\.com\/us\/search/);
});

test('a failed or cancelled download leaves no model or partial file', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'songlens-test-model-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  t.mock.method(globalThis, 'fetch', async () => new Response('not a complete model'));
  await assert.rejects(ensureModel(folder, new AbortController().signal, () => {}), /digest/);
  assert.deepEqual(await fs.readdir(folder), []);
  const controller = new AbortController();
  await assert.rejects(ensureModel(folder, controller.signal, () => controller.abort()), { name: 'AbortError' });
  assert.deepEqual(await fs.readdir(folder), []);
});

test('Japanese search can verify a kana transcription against kanji lyrics', async t => {
  const source = ['あおいふうとうをはしのしたへとどけた', 'ちいさなとけいをつくえのうえにならべた'];
  const segments = source.map(text => ({ text, tokens: [{ text, p: 0.86 }] }));
  const row = { ...song, trackName: '青い封筒', artistName: '架空の歌手' };
  const stores = [];
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.hostname === 'itunes.apple.com') {
      stores.push(url.searchParams.get('country'));
      return Response.json({ results: [row] });
    }
    return Response.json([{ ...row, syncedLyrics: '[00:01.50]青い封筒を橋の下へ届けた\n[00:05.10]小さな時計を机の上に並べた' }]);
  });
  const found = await lookupLyrics(segments, new AbortController().signal, () => {});
  assert.equal(found.title, row.trackName);
  assert.equal(found.artist, row.artistName);
  assert.match(found.songPage, /music\.apple\.com\/jp\/song\//);
  assert.deepEqual([...new Set(stores)], ['JP']);
});

test('Japanese keyword lookup can recover inflected phrases and still requires lyric evidence', async t => {
  const text = '青い丸い白い封筒を橋の下へ届けた';
  const segments = [{ text, tokens: [{ text, p: 0.93 }] }];
  let corroborated = false;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.hostname === 'itunes.apple.com') {
      const words = url.searchParams.get('term').split(' ');
      return Response.json({ results: words.includes('丸') && words.includes('白') ? [song] : [] });
    }
    return Response.json([{ ...song, plainLyrics: corroborated ? text : '白い封筒が一枚だけ' }]);
  });
  assert.equal(await lookupLyrics(segments, new AbortController().signal, () => {}, 'ja'), null);
  corroborated = true;
  assert.equal((await lookupLyrics(segments, new AbortController().signal, () => {}, 'ja')).title, song.trackName);
});

test('old settings retain automatic detection and accept an explicit Japanese language', () => {
  const { lyricsLanguage, ...previous } = DEFAULT_SETTINGS;
  assert.equal(validateSettings(previous).settings.lyricsLanguage, 'auto');
  assert.equal(validateSettings({ ...previous, lyricsLanguage:'ja' }).settings.lyricsLanguage, 'ja');
  assert.equal(validateSettings({ ...previous, lyricsLanguage:'invalid' }).error, 'invalid');
});
