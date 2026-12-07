const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ensureModel } = require('./model.cjs');
const { hasKana, japanesePhrases, japaneseKeywords, japaneseEvidence } = require('./japanese.cjs');

class LyricsError extends Error {
  constructor(code, cause) {
    super(code, { cause });
    this.code = code;
  }
}

async function transcribe(audio, directory, model, language, signal) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'songlens-lyrics-'));
  const output = path.join(workspace, 'transcript');
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(150_000)]);
  try {
    deadline.throwIfAborted();
    await new Promise((resolve, reject) => {
      // The CLI decodes the captured WAV from stdin. Only its token scores and text go to the temp file.
      const child = spawn(path.join(directory, process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'), [
        '-m', model, '-l', language, '-ng', '-np', '-ojf', '-of', output, '-f', '-',
      ], { cwd: directory, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
      const cancel = () => child.kill();
      deadline.addEventListener('abort', cancel, { once: true });
      let failure;
      child.once('error', (error) => { failure = error; });
      child.stdin.on('error', (error) => { failure = error; });
      child.once('close', (code) => {
        deadline.removeEventListener('abort', cancel);
        if (deadline.aborted) reject(deadline.reason);
        else if (failure || code !== 0) reject(failure ?? new Error('Whisper exit ' + code));
        else resolve();
      });
      child.stdin.end(audio);
    });
    deadline.throwIfAborted();
    const result = JSON.parse(await fs.readFile(output + '.json', 'utf8'));
    if (!Array.isArray(result.transcription)) throw new Error('Invalid transcription');
    return { segments: result.transcription, language: result.result?.language ?? language };
  } catch (error) {
    signal.throwIfAborted();
    throw new LyricsError(deadline.aborted ? 'lyrics-timeout' : 'lyrics-model', error);
  } finally {
    await fs.rm(workspace, { force: true, recursive: true, maxRetries: 3, retryDelay: 50 });
  }
}

const compact = (value) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

function windows(value, width) {
  const set = new Set();
  for (let offset = 0; offset + width <= value.length; offset++) set.add(value.slice(offset, offset + width));
  return set;
}

function excerpts(segments, japanese) {
  const phrases = [];
  const lines = [];
  const japaneseLines = [];
  for (const segment of segments) {
    const tokens = (segment.tokens ?? []).filter((token) => !token.text.startsWith('[_') && /\p{L}/u.test(token.text));
    if (!tokens.length) continue;
    const confidence = tokens.reduce((sum, token) => sum + token.p, 0) / tokens.length;
    if (confidence < (japanese ? 0.36 : 0.5)) continue;
    const line = segment.text.normalize('NFKC').replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/gu, ' ')
      .replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}'\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!line || /thanks? (?:you )?for watching|thank you for watching|시청해\s*주셔서|자막\s*(?:제공|제작)|amara\.?org|ご視聴ありがとうございました/i.test(line)) continue;
    lines.push(line);
    if (japanese) {
      japaneseLines.push({ text: line, confidence });
      continue;
    }
    const unspaced = !line.includes(' ') && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(line);
    const words = unspaced ? Array.from(line) : line.split(' ');
    const width = Math.min(words.length, unspaced ? 12 : 5);
    for (let start = 0; start + width <= words.length; start++) {
      const phrase = words.slice(start, start + width).join(unspaced ? '' : ' ');
      const key = compact(phrase);
      if (key.length < (/[^\x00-\x7F]/.test(key) ? 7 : 12) || new Set(key).size < 5 || phrase.length > 80) continue;
      phrases.push({ phrase, key, weight: confidence * Math.min(key.length, 23), line: lines.length, start, width });
    }
  }
  if (japanese) return {
    phrases: japanesePhrases(japaneseLines), scoreJapanese: japaneseEvidence(lines.join(' ')),
    keywords: signal => japaneseKeywords(japaneseLines, signal),
  };
  const selected = [];
  for (const item of phrases.sort((a, b) => b.weight - a.weight)) {
    if (selected.some((old) => old.phrase === item.phrase ||
      (old.line === item.line && Math.abs(old.start - item.start) < item.width))) continue;
    selected.push(item);
    if (selected.length === 3) break;
  }
  return { phrases: selected, reference: windows(compact(lines.join(' ')), 8) };
}

function baseTitle(title) {
  // Collapse release labels while preserving subtitles that belong to the composition.
  return title.replace(/\s*[([][^()[\]]*\b(?:version|remaster(?:ed)?|remix|live|edit|acoustic|mono|stereo)\b[^()[\]]*[)\]]/gi, '').trim() || title;
}

async function getJson(url, signal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
    headers: { Accept: 'application/json', 'User-Agent': 'SongLens/1.8 (music recognition)' },
  });
  if (!response.ok) throw new Error(url.hostname + ' HTTP ' + response.status);
  return response.json();
}

async function catalog(phrase, country, signal) {
  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('country', country);
  if (country === 'JP') url.searchParams.set('lang', 'ja_jp');
  url.searchParams.set('media', 'music');
  url.searchParams.set('entity', 'song');
  url.searchParams.set('limit', '10');
  url.searchParams.set('term', phrase);
  const { results } = await getJson(url, signal);
  if (!Array.isArray(results)) throw new Error('Invalid catalog response');
  return results.filter(row => row.kind === 'song' && row.trackName && row.artistName && Number.isSafeInteger(row.trackId));
}

async function verifyLyrics(candidate, { phrases, reference, scoreJapanese }, signal) {
  const url = new URL('https://lrclib.net/api/search');
  url.search = new URLSearchParams({ track_name: candidate.title, artist_name: candidate.artist });
  const rows = await getJson(url, signal);
  if (!Array.isArray(rows)) throw new Error('Invalid lyric response');
  let best = 0;
  const seen = new Set();
  for (const row of rows) {
    if (compact(baseTitle(row.trackName || '')) !== compact(candidate.title)
      || compact(row.artistName || '') !== compact(candidate.artist)) continue;
    const raw = row.plainLyrics || row.syncedLyrics?.replace(/[[<]\d+:\d+(?:[.:]\d+)?[\]>]/g, ' ');
    if (typeof raw !== 'string') continue;
    const lyric = compact(raw.slice(0, 40000));
    if (seen.has(lyric)) continue;
    seen.add(lyric);
    if (scoreJapanese) {
      best = Math.max(best, await scoreJapanese(raw, signal));
      continue;
    }
    const hits = phrases.filter(entry => lyric.includes(entry.key));
    if (!hits.length) continue;
    const corroboration = [...reference].filter(fragment => lyric.includes(fragment)).length;
    const extra = corroboration - Math.max(...hits.map(entry => windows(entry.key, 8).size));
    if (hits.length < 2 && extra < 5) continue;
    best = Math.max(best, hits.length + corroboration / Math.max(1, reference.size));
  }
  return best;
}

async function matchStore(queries, evidence, checkedScores, country, deadline, signal) {
  const searches = await Promise.allSettled(queries.map(entry => catalog(entry.phrase, country, deadline)));
  signal.throwIfAborted();
  if (searches.every(result => result.status === 'rejected')) throw new LyricsError('lyrics-network');
  const candidates = new Map();
  for (const result of searches) {
    if (result.status !== 'fulfilled') continue;
    const seen = new Set();
    for (const [rank, row] of result.value.entries()) {
      const title = baseTitle(row.trackName);
      const key = compact(title) + '/' + compact(row.artistName);
      if (seen.has(key)) continue;
      seen.add(key);
      const candidate = candidates.get(key) ?? { title, artist: row.artistName, id: row.trackId, weight: 0 };
      candidate.weight += 1 / (1 + rank);
      candidates.set(key, candidate);
    }
  }
  const shortlist = [...candidates.values()].sort((a, b) => b.weight - a.weight).slice(0, 5);
  if (!shortlist.length) return null;
  const checked = [];
  let successfulChecks = 0;
  for (let start = 0; start < shortlist.length; start += 2) {
    const group = shortlist.slice(start, start + 2);
    const results = await Promise.allSettled(group.map(async candidate => {
      const key = compact(candidate.title) + '/' + compact(candidate.artist);
      if (!checkedScores.has(key)) checkedScores.set(key, await verifyLyrics(candidate, evidence, deadline));
      return checkedScores.get(key);
    }));
    signal.throwIfAborted();
    results.forEach((result, index) => {
      if (result.status !== 'fulfilled') return;
      successfulChecks++;
      if (result.value) checked.push({ ...group[index], score: result.value });
    });
  }
  if (!successfulChecks) throw new LyricsError('lyrics-network');
  checked.sort((a, b) => b.score - a.score || b.weight - a.weight);
  if (!checked.length) return null;
  const close = checked.filter(row => checked[0].score - row.score < (evidence.scoreJapanese ? 0.065 : 0.22));
  // A catalog can return both a composition and a medley containing that composition.
  const top = close.find(song => close.every(row => row.title.split(/\s+\/\s+/u)
    .some(part => compact(part) === compact(song.title)) || compact(row.title) === compact(song.title)));
  if (!top) return null;
  const ambiguousArtist = close.some(row => compact(row.artist) !== compact(top.artist));
  return {
    title: top.title, artist: ambiguousArtist ? '' : top.artist, source: 'lyrics', cover: null,
    songPage: 'https://music.apple.com/' + country.toLowerCase() +
      (ambiguousArtist ? '/search?term=' + encodeURIComponent(top.title) : '/song/' + top.id),
  };
}

async function lookupLyrics(segments, signal, onPhase, language = 'auto') {
  const japanese = language === 'ja' || segments.some(segment => hasKana(segment.text));
  const evidence = excerpts(segments, japanese);
  if (!evidence.phrases.length && !japanese) return null;
  onPhase('lyrics');
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(32_000)]);
  const phraseQuery = () => evidence.phrases;
  const rounds = japanese ? [['JP', phraseQuery], ['JP', evidence.keywords], ['US', phraseQuery]] : [['US', phraseQuery]];
  const checkedScores = new Map();
  let completed = false;
  for (const [country, makeQueries] of rounds) {
    try {
      const queries = await makeQueries(signal);
      if (!queries.length) { completed = true; continue; }
      const result = await matchStore(queries, evidence, checkedScores, country, deadline, signal);
      if (result) return result;
      completed = true;
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof LyricsError)) throw error;
    }
    if (deadline.aborted) break;
  }
  if (!completed) throw new LyricsError('lyrics-network');
  return null;
}

async function findByLyrics(audio, options, signal, onPhase) {
  let model;
  try {
    model = await ensureModel(options.cacheDirectory, signal, onPhase);
  } catch (error) {
    signal.throwIfAborted();
    throw new LyricsError('model-unavailable', error);
  }
  signal.throwIfAborted();
  onPhase('transcribing');
  const { segments, language } = await transcribe(audio, options.engineDirectory, model, options.language ?? 'auto', signal);
  signal.throwIfAborted();
  return lookupLyrics(segments, signal, onPhase, language);
}

module.exports = { findByLyrics, lookupLyrics, LyricsError };
