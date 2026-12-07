const { Shazam, NoMatchesFoundError, ShazamNetworkError } = require('shazamio-api');
const { capturePlayback, CaptureError, QUICK_SECONDS } = require('./capture.cjs');
const { findByLyrics, LyricsError } = require('./lyrics.cjs');

const shazam = new Shazam({
  language: 'ko-KR',
  endpointCountry: 'KR',
  timezone: 'Asia/Seoul',
});

function safeUrl(value, hostPattern) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && hostPattern.test(url.host)) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

async function recognizeTrack(wav, duration, signal) {
  const deadline = AbortSignal.timeout(12_000);
  const result = await shazam.recognize(wav, {
    offset: 0,
    seconds: duration,
    signal: AbortSignal.any([signal, deadline]),
  });
  const track = result.track;
  if (typeof track?.title !== 'string' || !track.title.trim()) {
    throw new NoMatchesFoundError();
  }

  const songPage = safeUrl(track.url, /^(?:www\.)?shazam\.com$/i);
  const cover = safeUrl(track.images?.coverart, /^(?:[a-z0-9-]+\.)+mzstatic\.com$/i);
  return {
    title: track.title.trim(),
    artist: typeof track.subtitle === 'string' ? track.subtitle.trim() : '',
    songPage,
    cover,
  };
}

const FINAL_SECONDS = 12;

async function identifyPlayback(duration, signal, onPhase, lyricsOptions) {
  const recorder = new AbortController();
  try {
    const quick = Promise.withResolvers();
    const extended = capturePlayback({
      duration, signal: AbortSignal.any([signal, recorder.signal]), onFirstSample: quick.resolve,
    });
    // A device error or cancellation can arrive before the first buffer.
    extended.catch(quick.reject);
    const initial = await quick.promise;
    let fingerprintError;
    if (initial) {
      try {
        return await recognizeTrack(initial, QUICK_SECONDS, signal);
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof NoMatchesFoundError || error instanceof ShazamNetworkError)) throw error;
        fingerprintError = error;
      }
    }
    signal.throwIfAborted();
    onPhase('extended');
    let audio;
    try {
      audio = await extended;
    } catch (error) {
      if (!initial || !(error instanceof CaptureError) || error.code !== 'silent') throw error;
    }
    signal.throwIfAborted();
    // A rate limit or service outage already affected this search. Use the longer sample for lyrics.
    if (audio && !(fingerprintError instanceof ShazamNetworkError)) {
      try {
        return await recognizeTrack(audio.sample, duration, signal);
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof NoMatchesFoundError || error instanceof ShazamNetworkError)) throw error;
      }
    }
    let lyricsError;
    if (lyricsOptions) {
      try {
        const candidate = await findByLyrics(audio ? audio.fullSample() : initial, lyricsOptions, signal, onPhase);
        if (candidate) return candidate;
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof LyricsError)) throw error;
        lyricsError = error;
      }
    }
    signal.throwIfAborted();
    onPhase('last-listen');
    let last;
    try {
      last = await capturePlayback({ duration: FINAL_SECONDS, signal });
      signal.throwIfAborted();
      return await recognizeTrack(last.sample, FINAL_SECONDS, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof CaptureError && error.code === 'silent') throw lyricsError ?? new NoMatchesFoundError();
      if (last && lyricsOptions && !lyricsError && (error instanceof NoMatchesFoundError || error instanceof ShazamNetworkError)) {
        const candidate = await findByLyrics(last.sample, lyricsOptions, signal, onPhase);
        if (candidate) return candidate;
      }
      if (error instanceof NoMatchesFoundError && lyricsError) throw lyricsError;
      throw error;
    }
  } finally {
    recorder.abort();
  }
}

module.exports = { identifyPlayback, NoMatchesFoundError, ShazamNetworkError };
