const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_SETTINGS = Object.freeze({
  openShortcut: 'Alt+Space',
  searchShortcut: 'Ctrl+Shift+Space',
  captureSeconds: 10,
  position: 'top',
  hideOnBlur: true,
  searchOnOpen: false,
  reduceMotion: false,
  lyricsFallback: true,
  lyricsLanguage: 'auto',
});

const DURATIONS = new Set([6, 8, 10, 12]);
const MODIFIERS = new Map([
  ['ctrl', 'Ctrl'], ['control', 'Ctrl'], ['alt', 'Alt'], ['shift', 'Shift'],
  ['win', 'Super'], ['super', 'Super'], ['meta', 'Super'],
]);
const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Super'];

function normalizeShortcut(value) {
  if (typeof value !== 'string' || value.length > 64) return null;
  const parts = value.trim().toLowerCase().split(/\s*\+\s*/);
  const key = parts.pop();
  const modifiers = new Set(parts.map((part) => MODIFIERS.get(part)));
  if (modifiers.has(undefined) || modifiers.size !== parts.length
    || !['Ctrl', 'Alt', 'Super'].some((modifier) => modifiers.has(modifier))) return null;
  if (key !== 'space' && !/^(?:[a-z0-9]|f(?:[1-9]|1\d|2[0-4]))$/.test(key)) return null;
  return [...MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier)), key === 'space' ? 'Space' : key.toUpperCase()].join('+');
}

function validateSettings(input) {
  if (!input || typeof input !== 'object') return { error: 'invalid' };
  const openShortcut = normalizeShortcut(input.openShortcut);
  const searchShortcut = normalizeShortcut(input.searchShortcut);
  if (!openShortcut) return { error: 'shortcut', field: 'openShortcut' };
  if (!searchShortcut) return { error: 'shortcut', field: 'searchShortcut' };
  if (openShortcut === searchShortcut) return { error: 'duplicate', field: 'searchShortcut' };
  const lyricsLanguage = input.lyricsLanguage ?? 'auto';
  if (!['auto', 'ja', 'ko', 'en', 'zh'].includes(lyricsLanguage)
    || !DURATIONS.has(input.captureSeconds) || !['top', 'center'].includes(input.position)
    || ['hideOnBlur', 'searchOnOpen', 'reduceMotion', 'lyricsFallback'].some((key) => typeof input[key] !== 'boolean')) {
    return { error: 'invalid' };
  }
  return {
    settings: {
      openShortcut, searchShortcut, captureSeconds: input.captureSeconds, position: input.position,
      hideOnBlur: input.hideOnBlur, searchOnOpen: input.searchOnOpen, reduceMotion: input.reduceMotion,
      lyricsFallback: input.lyricsFallback, lyricsLanguage,
    },
  };
}

function readSettings(filename) {
  try {
    const saved = JSON.parse(fs.readFileSync(filename, 'utf8'));
    return validateSettings({ ...DEFAULT_SETTINGS, ...saved }).settings ?? { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(filename, settings) {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const temporary = filename + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2), 'utf8');
  fs.renameSync(temporary, filename);
}

function createShortcutManager(globalShortcut, handlers) {
  const fields = ['openShortcut', 'searchShortcut'];
  const fallbacks = {
    openShortcut: ['Ctrl+Alt+Space', 'Alt+Shift+Space'],
    searchShortcut: ['Ctrl+Alt+M', 'Ctrl+Shift+F9'],
  };
  let active = { openShortcut: null, searchShortcut: null };

  function register(accelerator) {
    try {
      return globalShortcut.register(accelerator, () => {
        const field = fields.find((key) => active[key] === accelerator);
        if (field) handlers[field]();
      });
    } catch {
      return false;
    }
  }

  function start(settings) {
    for (const field of fields) {
      const other = fields.find((key) => key !== field);
      const choices = [settings[field], ...fallbacks[field]];
      active[field] = choices.find((chord) => chord !== settings[other] && chord !== active[other] && register(chord)) ?? null;
    }
  }

  function update(next, previous, persist) {
    const proposed = Object.fromEntries(fields.map((field) => [
      field, next[field] === previous[field] ? active[field] : next[field],
    ]));
    if (proposed.openShortcut && proposed.openShortcut === proposed.searchShortcut) {
      return { error: 'conflict', field: next.openShortcut === previous.openShortcut ? 'searchShortcut' : 'openShortcut' };
    }

    const kept = new Set(Object.values(active).filter(Boolean));
    const added = [];
    for (const field of fields) {
      const chord = proposed[field];
      if (!chord || kept.has(chord)) continue;
      if (!register(chord)) {
        added.forEach((entry) => globalShortcut.unregister(entry));
        return { error: 'conflict', field };
      }
      added.push(chord);
    }

    try {
      persist(next);
    } catch {
      added.forEach((entry) => globalShortcut.unregister(entry));
      return { error: 'write' };
    }

    active = proposed;
    kept.forEach((chord) => {
      if (!Object.values(active).includes(chord)) globalShortcut.unregister(chord);
    });
    return {};
  }

  return { start, update, getActive: () => ({ ...active }) };
}

module.exports = { DEFAULT_SETTINGS, validateSettings, readSettings, writeSettings, createShortcutManager };
