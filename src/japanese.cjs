const path = require('node:path');

const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
const hasKana = text => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
const fold = text => text.normalize('NFKC').toLowerCase()
  .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96))
  .replace(/[^\p{L}\p{N}]/gu, '');

function japanesePhrases(lines) {
  const options = [];
  for (const [line, { text, confidence }] of lines.entries()) {
    const words = [...segmenter.segment(text)].filter(w => w.isWordLike);
    for (let start = 0; start < words.length; start++) {
      let phrase = '';
      for (let end = start; end < words.length; end++) {
        phrase += words[end].segment;
        if (phrase.length > 12) break;
        const key = fold(phrase);
        const diversity = new Set(key).size;
        if (key.length < 5 || diversity < 4 || !/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(phrase)) continue;
        const weight = confidence * (diversity + Math.min(9, key.length) - Math.abs(9 - key.length) * 0.6);
        options.push({ phrase, key, line, start, end, weight });
      }
    }
  }
  const chosen = [];
  for (const item of options.sort((a, b) => b.weight - a.weight)) {
    if (chosen.some(other => other.key === item.key ||
      (other.line === item.line && other.start <= item.end && item.start <= other.end))) continue;
    chosen.push(item);
    if (chosen.length === 3) break;
  }
  return chosen;
}

let dictionary;
function getDictionary() {
  dictionary ??= new Promise((resolve, reject) => {
    const kuromoji = require('kuromoji');
    const dicPath = path.join(path.dirname(require.resolve('kuromoji/package.json')), 'dict');
    kuromoji.builder({ dicPath }).build((error, tokenizer) => error ? reject(error) : resolve(tokenizer));
  }).catch(error => { dictionary = undefined; throw error; });
  return dictionary;
}

async function japaneseKeywords(lines, signal) {
  const tokenizer = await getDictionary();
  signal.throwIfAborted();
  const queries = new Map();
  for (const { text, confidence } of lines) {
    const words = tokenizer.tokenize(text)
      .filter(t => ['名詞', '動詞', '形容詞', '副詞'].includes(t.pos) && /\p{Script=Han}/u.test(t.surface_form))
      .map(t => t.pos === '形容詞' && t.basic_form.endsWith('い') ? t.basic_form.slice(0, -1) : t.surface_form);
    const unique = [...new Set(words)].filter(Boolean);
    for (let start = 0; start < unique.length - 1; start++) {
      const terms = unique.slice(start, start + 4);
      const phrase = terms.join(' ');
      if (phrase.length > 45) continue;
      const weight = confidence * (terms.length * 3 + new Set(terms.join('')).size);
      if (weight > (queries.get(phrase) || 0)) queries.set(phrase, weight);
    }
  }
  return [...queries].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([phrase]) => ({ phrase }));
}

// Local alignment rewards evidence in playback order, allowing small ASR substitutions and omissions.
// Repeated chants or a single short catalog query cannot establish a match by themselves.
function alignment(heard, lyric, minimum) {
  const shared = new Set();
  for (let i = 0; i + 4 <= heard.length; i++) {
    const gram = heard.slice(i, i + 4);
    if (lyric.includes(gram)) shared.add(gram);
  }
  if (shared.size < 6) return 0;
  const row = new Int16Array(heard.length + 1);
  let best = 0;
  for (const char of lyric) {
    let diagonal = 0;
    for (let j = 1; j < row.length; j++) {
      const up = row[j];
      row[j] = Math.max(0, diagonal + (heard[j - 1] === char ? 2 : -2), up - 2, row[j - 1] - 2);
      diagonal = up;
      if (row[j] > best) best = row[j];
    }
  }
  return best >= minimum ? best / (2 * heard.length) : 0;
}

function japaneseEvidence(text) {
  const heard = fold(text).slice(0, 220);
  let phoneticHeard;
  const scores = new Map();
  return async (raw, signal) => {
    if (scores.has(raw)) return scores.get(raw);
    const lyric = raw.slice(0, 8000);
    if (!/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(lyric)) return 0;
    let score = alignment(heard, fold(lyric), 28);
    if (!score && /[\p{Script=Han}]/u.test(text + lyric)) {
      const tokenizer = await getDictionary();
      signal.throwIfAborted();
      const reading = value => fold(tokenizer.tokenize(value).map(t => t.pronunciation || t.reading || t.surface_form).join(''));
      phoneticHeard ??= reading(text).slice(0, 280);
      score = alignment(phoneticHeard, reading(lyric), 36) * 0.96;
    }
    scores.set(raw, score);
    return score;
  };
}

module.exports = { hasKana, japanesePhrases, japaneseKeywords, japaneseEvidence };
