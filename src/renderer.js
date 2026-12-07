const get = (id) => document.getElementById(id);
const shell = get('shell');
const scan = get('scan');
const cover = get('cover');
const track = get('track');
const openTrack = get('open-track');
const copyTrack = get('copy-track');
const feedback = get('settings-feedback');
const form = get('settings-form');
const surface = new URLSearchParams(location.search).get('surface') === 'overlay' ? 'overlay' : 'desktop';
document.body.dataset.surface = surface;
const mac = window.songLens.platform === 'darwin';
if (mac) {
  document.body.dataset.platform = 'mac';
  get('login-setting').querySelector('span').textContent = '로그인 시 자동 시작';
}

const messages = {
  idle: ['지금 흐르는 음악'],
  listening: ['듣는 중'],
  extended: ['확장 검색 중'],
  'model-download': ['모델 받는 중'],
  'model-unavailable': ['가사 모델을 준비하지 못했어요', '인터넷 연결과 디스크 여유 공간을 확인해 주세요.'],
  'last-listen': ['다시 듣는 중'],
  transcribing: ['가사 듣는 중'],
  lyrics: ['가사로 찾는 중'],
  'lyrics-network': ['가사 검색에 연결할 수 없어요', '잠시 후 다시 시도해 주세요.'],
  'lyrics-model': ['가사를 추출할 수 없어요', mac ? '앱의 가사 인식 엔진과 모델 파일을 확인해 주세요.' : 'Windows의 Visual C++ x64 런타임과 앱 파일을 확인해 주세요.'],
  'lyrics-timeout': ['가사 추출이 오래 걸려요', '보컬이 선명한 구간에서 다시 시도해 보세요.'],
  cancelled: ['검색을 취소했어요'],
  silent: ['재생 소리가 들리지 않아요', mac ? '음악 재생과 시스템 오디오 녹음 권한을 확인해 주세요.' : '음악을 재생한 뒤 다시 찾아보세요.'],
  'mac-audio': ['시스템 오디오를 열 수 없어요', '시스템 설정에서 SongLens의 시스템 오디오 녹음을 허용한 뒤 다시 열어 주세요.'],
  device: ['출력 장치를 열 수 없어요', '스피커나 이어폰 연결을 확인해 주세요.'],
  'no-match': ['곡을 찾지 못했어요', '멜로디가 선명한 구간에서 다시 검색해 보세요.'],
  'rate-limit': ['잠시 후 다시 검색해 주세요', 'Shazam 요청이 제한됐어요.'],
  network: ['Shazam에 연결할 수 없어요', '인터넷 연결을 확인해 주세요.'],
  error: ['검색을 완료하지 못했어요'],
};

let phase;
const busyPhases = new Set(['listening', 'extended', 'model-download', 'transcribing', 'lyrics', 'last-listen']);
let view = 'home';
let presented = false;
let preferences;
let requestPending = false;
let coverRequest = 0;
let textMotion;
let coverMotion;
let buttonMotion;
const media = get('media');
const artwork = get('artwork');
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
const rotation = gsap.to('.record-label', {
  rotation: 360, duration: 7, repeat: -1, ease: 'none', paused: true, force3D: false,
}).timeScale(0);

function updateRotation() {
  const running = view === 'home' && motionEnabled() && busyPhases.has(phase);
  if (running) rotation.paused(false);
  gsap.to(rotation, {
    timeScale: running ? 1 : 0, duration: motionEnabled() ? 0.65 : 0, overwrite: true, ease: 'power2.out',
    onComplete: () => { if (!running) rotation.pause(); },
  });
}

function motionEnabled() {
  return presented && !systemMotion.matches && !preferences?.settings.reduceMotion;
}

function revealText() {
  textMotion?.kill();
  const elements = view === 'settings'
    ? [get('settings-title')]
    : phase === 'match'
      ? [get('track-title'), get('track-artist'), get('track-actions')]
      : [get('status-title'), get('status-detail')];
  const visible = elements.filter((element) => !element.hidden);
  if (!motionEnabled()) {
    gsap.set(visible, { opacity: 1, y: 0, filter: 'blur(0px)' });
    return;
  }
  textMotion = gsap.fromTo(visible, {
    opacity: 0, y: 7, filter: 'blur(6px)',
  }, {
    opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.58,
    stagger: 0.082, ease: 'power2.out', force3D: false,
  });
}

function revealCover() {
  coverMotion?.kill();
  if (!motionEnabled() || view !== 'home' || artwork.hidden) {
    gsap.set(artwork, { opacity: 1, xPercent: 0, clipPath: 'inset(0%)' });
    gsap.set(cover, { scale: 1, filter: 'blur(0px)' });
    return;
  }
  coverMotion = gsap.timeline({ defaults: { ease: 'power3.out', force3D: false } });
  coverMotion.fromTo(artwork, {
    xPercent: 7, opacity: 0, clipPath: 'inset(0% 0% 0% 32%)',
  }, {
    xPercent: 0, opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.76,
  }).fromTo(cover, {
    scale: 1.09, filter: 'blur(8px)',
  }, {
    scale: 1, filter: 'blur(0px)', duration: 0.9,
  }, 0);
}

function clearCover() {
  coverRequest++;
  coverMotion?.kill();
  media.classList.remove('has-cover');
  artwork.hidden = true;
  cover.hidden = true;
  cover.removeAttribute('src');
}

function showTrack(song) {
  get('match-origin').hidden = song.source !== 'lyrics';
  get('track-service').textContent = song.source === 'lyrics' ? 'Apple Music' : 'Shazam';
  get('track-title').textContent = song.title;
  get('track-artist').textContent = song.artist;
  get('track-artist').hidden = !song.artist;
  openTrack.hidden = !song.songPage;
  copyTrack.textContent = '복사';
  get('action-status').textContent = '';
  clearCover();
  if (!song.cover) return;
  const request = coverRequest;
  cover.src = song.cover;
  cover.decode().then(() => {
    if (request !== coverRequest) return;
    artwork.hidden = false;
    cover.hidden = false;
    media.classList.add('has-cover');
    revealCover();
  }).catch(() => {
    if (request === coverRequest) clearCover();
  });
}

function renderRecognition(state) {
  if (state.phase === 'model-download') {
    get('status-detail').textContent = '574 MB · ' + (state.progress ?? 0) + '%';
  }
  if (phase === state.phase) return;
  const oldButton = scan.getBoundingClientRect();
  buttonMotion?.cancel();
  phase = state.phase;
  document.body.dataset.phase = phase;
  const busy = busyPhases.has(phase);
  document.body.dataset.searching = String(busy);
  const matched = phase === 'match';
  scan.dataset.action = busy ? 'cancel' : 'start';
  get('scan-label').textContent = busy ? '취소' : matched ? '다시 찾기' : '노래 찾기';
  get('status').hidden = matched;
  track.hidden = !matched;
  get('track-actions').hidden = !matched;
  if (matched) {
    showTrack(state.track);
  } else {
    clearCover();
    const [title, detail] = messages[phase] ?? messages.error;
    get('status-title').textContent = title;
    const description = get('status-detail');
    if (phase !== 'model-download') description.textContent = detail ?? '';
    description.hidden = !detail && phase !== 'model-download';
  }
  if (view === 'home') revealText();
  updateRotation();
  if (view === 'home' && motionEnabled()) {
    const newButton = scan.getBoundingClientRect();
    const offset = `${oldButton.x - newButton.x}px ${oldButton.y - newButton.y}px`;
    buttonMotion = scan.animate([{ translate: offset }, { translate: '0px 0px' }], {
      duration: 360, easing: 'cubic-bezier(.2,.75,.2,1)',
    });
  }
}

function setFeedback(text = '', error = false) {
  feedback.textContent = text;
  feedback.dataset.error = String(error);
}

function populateSettings() {
  if (!preferences) return;
  setFeedback();
  get('login-setting').hidden = preferences.startAtLogin == null;
  form.elements.startAtLogin.checked = preferences.startAtLogin === true;
  for (const [field, value] of Object.entries(preferences.settings)) {
    const input = form.elements.namedItem(field);
    if (typeof value === 'boolean') input.checked = value;
    else input.value = value;
    input.removeAttribute('aria-invalid');
  }
  for (const field of ['openShortcut', 'searchShortcut']) {
    const indicator = get(field + '-current');
    const active = preferences.shortcuts[field];
    const edit = get(field + '-edit');
    edit.textContent = active ? active.replaceAll('+', ' · ') : '단축키 지정';
    edit.setAttribute('aria-label', edit.title + ' ' + edit.textContent);
    edit.hidden = false;
    get(field).hidden = true;
    indicator.hidden = true;
    indicator.textContent = active && active !== preferences.settings[field]
      ? `현재 ${active} 사용 중` : '키 조합을 입력해 주세요.';
  }
}

function editShortcut(field) {
  get(field + '-edit').hidden = true;
  const input = get(field);
  input.hidden = false;
  get(field + '-current').hidden = false;
  input.focus();
  input.select();
}

for (const edit of form.querySelectorAll('.shortcut-edit')) {
  edit.addEventListener('click', () => editShortcut(edit.dataset.field));
}

function renderSettings(model) {
  preferences = model;
  document.body.dataset.reduced = String(model.settings.reduceMotion);
  if (!motionEnabled()) {
    textMotion?.progress(1).kill();
    coverMotion?.progress(1).kill();
    buttonMotion?.cancel();
  }
  updateRotation();
  if (view === 'settings') populateSettings();
}

function renderPresentation(state) {
  const changed = view !== state.view;
  const opening = state.visible && !presented;
  const closing = !state.visible && presented && surface === 'overlay';
  presented = state.visible;
  view = state.view;
  document.body.dataset.visible = String(presented);
  document.body.dataset.view = view;
  if (closing) {
    const transitions = shell.getAnimations().map((animation) => animation.finished);
    Promise.allSettled(transitions).then(() => {
      if (!presented) void window.songLens.dismissed(state.dismissal);
    });
  }
  const inSettings = view === 'settings';
  get('show-settings').setAttribute('aria-pressed', String(inSettings));
  get('home').hidden = inSettings;
  get('settings').hidden = !inSettings;
  if (inSettings && changed) populateSettings();
  if (presented && (changed || opening)) {
    if (changed) revealText();
    requestAnimationFrame(() => {
      get(view).focus({ preventScroll: true });
    });
  }
  updateRotation();
}

async function runScanAction() {
  if (requestPending) return;
  requestPending = true;
  try {
    if (busyPhases.has(phase)) await window.songLens.cancel();
    else await window.songLens.start();
  } catch {
    renderRecognition({ phase: 'error' });
  } finally {
    requestPending = false;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const save = get('settings-save');
  save.disabled = true;
  setFeedback();
  for (const input of form.elements) input.removeAttribute('aria-invalid');
  try {
    const fields = new FormData(form);
    const result = await window.songLens.saveSettings({
      openShortcut: fields.get('openShortcut'),
      searchShortcut: fields.get('searchShortcut'),
      captureSeconds: Number(fields.get('captureSeconds')),
      position: fields.get('position'),
      hideOnBlur: fields.has('hideOnBlur'),
      searchOnOpen: fields.has('searchOnOpen'),
      reduceMotion: fields.has('reduceMotion'),
      lyricsFallback: fields.has('lyricsFallback'),
      lyricsLanguage: fields.get('lyricsLanguage'),
      startAtLogin: fields.has('startAtLogin'),
    });
    if (result.ok) {
      setFeedback('저장됨');
      return;
    }
    const errors = {
      shortcut: 'Alt+Space처럼 보조 키와 키를 조합해 입력해 주세요.',
      duplicate: '두 동작에 서로 다른 단축키를 입력해 주세요.',
      conflict: '이미 사용 중이거나 등록할 수 없는 단축키예요.',
      invalid: '설정 값을 확인해 주세요.',
    };
    setFeedback(errors[result.error] ?? '설정을 저장하지 못했어요.', true);
    if (result.field) {
      const input = form.elements.namedItem(result.field);
      editShortcut(result.field);
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }
  } catch {
    setFeedback('설정을 저장하지 못했어요.', true);
  } finally {
    save.disabled = false;
  }
});

form.addEventListener('input', (event) => {
  event.target.removeAttribute('aria-invalid');
  setFeedback();
});

systemMotion.addEventListener('change', () => {
  if (preferences) renderSettings(preferences);
});
scan.addEventListener('click', runScanAction);
get('open-overlay').addEventListener('click', () => window.songLens.openOverlay());
get('hide-overlay').addEventListener('click', () => window.songLens.hide());
get('show-settings').addEventListener('click', () => window.songLens.view(view === 'home' ? 'settings' : 'home'));
get('settings-back').addEventListener('click', () => window.songLens.view('home'));

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && (view === 'settings' || surface === 'overlay')) {
    event.preventDefault();
    if (view === 'settings') void window.songLens.view('home');
    else if (surface === 'overlay') void window.songLens.hide();
  } else if (event.key === 'Enter' && view === 'home' && !event.repeat
    && !event.target.closest('button, input, select')) {
    event.preventDefault();
    void runScanAction();
  }
});

copyTrack.addEventListener('click', async () => {
  try {
    if (await window.songLens.copyTrack()) {
      copyTrack.textContent = '복사됨';
      get('action-status').textContent = '곡 정보를 복사했어요.';
    }
  } catch {
    get('action-status').textContent = '곡 정보를 복사하지 못했어요.';
  }
});
openTrack.addEventListener('click', async () => {
  try {
    await window.songLens.openTrack();
  } catch {
    get('action-status').textContent = '곡 페이지를 열지 못했어요.';
  }
});

window.songLens.onState(renderRecognition);
window.songLens.onPresentation(renderPresentation);
window.songLens.onSettings(renderSettings);
window.songLens.model().then((model) => {
  renderSettings(model);
  renderPresentation(model);
  renderRecognition(model.recognition);
});

if (surface === 'overlay') {
  new ResizeObserver(() => {
    const gutter = parseFloat(getComputedStyle(document.body).paddingTop);
    void window.songLens.resize(Math.ceil(shell.offsetHeight + 2 * gutter));
  }).observe(shell);
}
