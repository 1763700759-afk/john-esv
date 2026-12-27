/* GraceVoice · John ESV Pronunciation Coach — Main Application */
(function () {
  'use strict';

  const STORAGE_KEY = 'gracevoice.john.v1';
  const VERSES = window.JOHN_VERSES || [];
  const PLANS = window.JOHN_PLANS || [];
  const PROPER = window.JOHN_PROPER || [];
  const Speech = window.GraceSpeech;
  const ENV = Speech.detectEnvironment();

  const QUICK_VERSES = [
    { c: 1, v: 1, label: '1:1 太初有道' },
    { c: 1, v: 14, label: '1:14 道成肉身' },
    { c: 3, v: 16, label: '3:16 神爱世人' },
    { c: 8, v: 12, label: '8:12 世界的光' },
    { c: 10, v: 11, label: '10:11 好牧人' },
    { c: 11, v: 35, label: '11:35 耶稣哭了' },
    { c: 14, v: 6, label: '14:6 道路真理' },
    { c: 15, v: 5, label: '15:5 真葡萄树' },
    { c: 16, v: 33, label: '16:33 胜过世界' },
    { c: 20, v: 31, label: '20:31 写经目的' }
  ];

  const WEAKNESS_LABELS = {
    th_sound: { name: 'th 咬舌音（/θ/ /ð/）', example: 'the, through, truth, with, Bethany' },
    l_r_mix: { name: '边音与卷舌音（/l/ vs /r/）', example: 'light, Word, world, glory, grace' },
    v_w_mix: { name: '唇齿音与圆唇音（/v/ vs /w/）', example: 'vine, love, living, overcome, voice' },
    vowel_len: { name: '长短元音与梅花音（/iː,ɪ,æ/）', example: 'live/leave, sheep, sin, man' },
    final_cons: { name: '词尾辅音与连缀收音', example: 'wept, light, Christ, darkness' },
    proper_noun: { name: '圣经专有名词重音', example: 'Nicodemus, Pharisees, Capernaum' }
  };

  const $ = (id) => document.getElementById(id);

  // 默认共享腾讯云智聆（新版 SOE）签名云函数 URL — 全团契打开网址零配置直接用！
  const DEFAULT_SOE_PROXY_URL = 'https://1580295163-i383vazvr3.ap-guangzhou.tencentscf.com';

  // ---------- Persistent State ----------
  const defaultState = {
    cur: 0,
    scope: 'curated', // 'curated' | 'all'
    showProsody: true,
    stars: [],
    scores: {},     // "c:v" -> { best, count, lastAt }
    days: [],       // ["YYYY-MM-DD", ...]
    mistakes: {},   // lowWord -> { word, ipa, zh, tip, misses, streak, mastered }
    weakness: {},   // cat -> hit count
    customEsv: {},  // "c:v" -> custom pasted ESV text
    settings: {
      engineMode: 'auto', // 'auto' | 'tencent_soe' | 'azure' | 'browser' | 'local'
      soeProxyUrl: '',
      soeAccessCode: '',
      azureKey: '',
      azureRegion: 'eastasia',
      slowRate: 0.75
    }
  };

  let state = loadState();
  let activeTab = 'practice';
  let activeClauseIdx = -1; // -1 = full verse, >=0 = specific clause
  let hideEnglish = false;
  let slowMode = false;
  let repeat3Mode = false;

  // Audio playback state
  let esvAudio = null;
  let playToken = 0;
  let playTimer = null;
  let leadTimer = null;
  let cueCtx = null;
  let cueOsc = null;
  let myAudio = null;
  let myRecordingUrl = null;
  let lastRecordedPcm16k = null;
  let lastRecordedAcoustic = null;
  let lastEval = null;
  let lastTokens = [];
  let selectedWordClean = '';
  let selectedEvalWord = null;
  let drillQueue = [];
  let activeCoachBtn = null;
  let coachSpeakTimer = null;
  let coachAudioEl = null;
  let coachAudioResolve = null;
  const COACH_AUDIO_BASES = [
    './coach-audio/',
    'https://fastly.jsdelivr.net/gh/1763700759-afk/john-esv@main/coach-audio/',
    'https://gcore.jsdelivr.net/gh/1763700759-afk/john-esv@main/coach-audio/'
  ];
  let preferredCoachBaseIdx = 0;

  // Recording / Recognition state
  let isRecording = false;
  let recordMode = ''; // 'azure' | 'browser' | 'local'
  let wavRecorder = null;
  let recognition = null;
  let recTranscriptFinal = '';
  let recTranscriptInterim = '';
  let recAlternatives = [];
  let recConfidenceSum = 0;
  let recConfidenceCnt = 0;
  let recStartTime = 0;
  let recNetworkFailed = false;
  let recLastError = '';
  let recEndResolve = null;
  let waveHistory = new Array(68).fill(0.04);
  let waveAnimId = null;

  // Single-word test state
  let wordTestActive = false;
  let wordTestRec = null;
  let wordTestWav = null;

  // Vocab sub-tab state
  let vocabSub = 'mistakes';
  let properCat = '全部';

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        ...defaultState,
        ...raw,
        settings: { ...defaultState.settings, ...(raw.settings || {}) },
        scores: raw.scores || {},
        mistakes: raw.mistakes || {},
        weakness: raw.weakness || {},
        customEsv: raw.customEsv || {},
        stars: Array.isArray(raw.stars) ? raw.stars : [],
        days: Array.isArray(raw.days) ? raw.days : []
      };
    } catch {
      return JSON.parse(JSON.stringify(defaultState));
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function pad3(n) {
    return ('00' + n).slice(-3);
  }

  function esvCode(c, v) {
    return '43' + pad3(c) + pad3(v);
  }

  function esvAudioUrl(c1, v1, c2, v2) {
    return `https://audio.esv.org/hw/${esvCode(c1, v1)}-${esvCode(c2 ?? c1, v2 ?? v1)}.mp3`;
  }

  function esvRefUrl(c, v) {
    return `https://www.esv.org/verses/John%20${c}:${v}/`;
  }

  function esvEmbedUrl(c, v) {
    return `https://www.esv.org/crossref/John%20${c}:${v}/?body_font_size=21&body_font_color=163A34`;
  }

  function showToast(msg, ms = 2400) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), ms);
  }

  function getVerseKey(idx) {
    const row = VERSES[idx];
    return row ? `${row[0]}:${row[1]}` : '';
  }

  function getVerseEsvText(idx) {
    const row = VERSES[idx];
    if (!row) return '';
    const key = `${row[0]}:${row[1]}`;
    if (state.customEsv[key]) return state.customEsv[key];
    return row[4] || '';
  }

  function getActiveTargetText() {
    const full = getVerseEsvText(state.cur);
    if (!full) return '';
    if (activeClauseIdx < 0) return full;
    const clauses = Speech.splitIntoClauses(full);
    return clauses[activeClauseIdx] || full;
  }

  function getVisibleIndices() {
    if (state.scope === 'all') return VERSES.map((_, i) => i);
    return VERSES.map((r, i) => (r[4] || state.customEsv[`${r[0]}:${r[1]}`] ? i : -1)).filter((i) => i >= 0);
  }

  function getSoeProxyUrl() {
    return (state.settings.soeProxyUrl || DEFAULT_SOE_PROXY_URL || '').trim();
  }

  function resolveEngine() {
    const mode = state.settings.engineMode || 'auto';
    const hasSoe = Boolean(getSoeProxyUrl());
    const hasAzure = Boolean((state.settings.azureKey || '').trim());
    if (mode === 'local') return { id: 'local', label: '纯本地录音对比', ok: true };
    if (mode === 'tencent_soe') {
      return hasSoe
        ? { id: 'tencent_soe', label: '腾讯云智聆音素级（国内直连）', ok: true }
        : { id: 'local', label: '待接入腾讯云智聆（点此设置）', ok: false };
    }
    if (mode === 'azure') {
      return hasAzure
        ? { id: 'azure', label: `Azure 音素级 (${state.settings.azureRegion})`, ok: true }
        : { id: 'local', label: '未填 Azure 密钥（点此设置）', ok: false };
    }
    if (mode === 'browser') {
      if (ENV.hasWebSpeech) return { id: 'browser', label: ENV.isIOS || ENV.isSafari ? 'Safari 系统语音纠音' : (ENV.isEdge ? 'Edge 系统语音纠音' : '浏览器自带语音'), ok: true };
      return { id: 'local', label: '当前浏览器仅支持录音对比', ok: false };
    }
    // auto mode: Tencent SOE (best for multi-user China) -> Azure -> Safari/Edge system speech -> local guide
    if (hasSoe) return { id: 'tencent_soe', label: '腾讯云智聆音素级（国内直连）', ok: true };
    if (hasAzure) return { id: 'azure', label: `Azure 音素级 (${state.settings.azureRegion})`, ok: true };
    if (ENV.hasWebSpeech && (ENV.isIOS || ENV.isSafari || ENV.isEdge)) {
      return { id: 'browser', label: ENV.isEdge ? 'Edge 免费直连纠音' : 'Safari 免费直连纠音', ok: true };
    }
    if (ENV.hasWebSpeech) {
      return { id: 'browser', label: '待配专业引擎（点右上角接入腾讯云）', ok: false };
    }
    return { id: 'local', label: '待配专业引擎（点右上角接入腾讯云）', ok: false };
  }

  function updateEngineBadges() {
    const eng = resolveEngine();
    $('studioEngineLabel').textContent = eng.label;
    $('engineDot').className = eng.ok ? 'dot' : 'dot warn';
    $('studioEngineDot').className = eng.ok ? 'dot' : 'dot warn';
    if (eng.id === 'local') {
      $('micLabel').textContent = isRecording ? '停止并生成对比' : '开始录音对比';
    } else if (!isRecording) {
      $('micLabel').textContent = '开始跟读纠音';
    }
    const envBanner = $('envTipBanner');
    if (envBanner) {
      if (ENV.isWeChat) {
        envBanner.hidden = false;
        envBanner.innerHTML = '检测到微信内置浏览器：请点右上角 <strong>···</strong> 选择 <strong>在默认浏览器打开（Safari / Edge）</strong>，即可正常使用麦克风纠音并添加到桌面。';
      } else if (!getSoeProxyUrl() && !(state.settings.azureKey || '').trim()) {
        envBanner.hidden = false;
        envBanner.innerHTML = '💡 <strong>多人专业纠音待接入</strong>：点右上角 <strong>⚙ 引擎</strong> 填入你的<strong>腾讯云智聆（SOE）云函数地址</strong>（¥9.9 / 1万次，国内直连零延迟、精确到每个音标和重音）；暂未接入前可用 <strong>iPhone Safari / Edge</strong> 免费体验。';
      } else {
        envBanner.hidden = true;
      }
    }
  }

  // ---------- Gentle Ready Chime ----------
  function stopCue() {
    if (!cueOsc) return;
    try { cueOsc.stop(); } catch {}
    try { cueOsc.disconnect(); } catch {}
    cueOsc = null;
  }

  function playReadyChime() {
    stopCue();
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!cueCtx || cueCtx.state === 'closed') cueCtx = new AC();
      if (cueCtx.state !== 'running') cueCtx.resume().catch(() => {});
      const t = cueCtx.currentTime;
      const g = cueCtx.createGain();
      const osc = cueCtx.createOscillator();
      osc.frequency.value = 523.25;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.035, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(cueCtx.destination);
      cueOsc = osc;
      osc.onended = () => { g.disconnect(); osc.disconnect(); if (cueOsc === osc) cueOsc = null; };
      osc.start(t);
      osc.stop(t + 0.36);
    } catch { stopCue(); }
  }

  // ---------- Stop All Playback ----------
  function stopAllAudio() {
    playToken++;
    clearTimeout(playTimer);
    clearTimeout(leadTimer);
    stopCue();
    if (esvAudio) {
      esvAudio.pause();
      esvAudio.oncanplay = esvAudio.onplaying = esvAudio.onended = esvAudio.onerror = null;
      esvAudio.removeAttribute('src');
      esvAudio.load();
      esvAudio = null;
    }
    if (myAudio) {
      myAudio.pause();
      myAudio = null;
    }
    if (coachAudioEl) {
      coachAudioEl.pause();
      coachAudioEl.onended = coachAudioEl.onerror = null;
    }
    if (coachAudioResolve) {
      const fn = coachAudioResolve;
      coachAudioResolve = null;
      fn();
    }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch {}
    clearTimeout(coachSpeakTimer);
    if (activeCoachBtn) {
      activeCoachBtn.classList.remove('speaking');
      if (activeCoachBtn.dataset.idleLabel) activeCoachBtn.textContent = activeCoachBtn.dataset.idleLabel;
      activeCoachBtn = null;
    }
    $('btnPlayEsv').textContent = '▶ 听 ESV 原声';
    $('btnPlayContext').textContent = '连上一节听';
    $('btnAbMine').textContent = '▶ 听我的录音';
  }

  // ---------- Studio Mandarin Chinese Coaching Audio (per-clip streaming MP3 + multi-mirror fallback) ----------
  function sanitizeWordForAudio(raw) {
    return String(raw || '')
      .replace(/[’‘`]/g, "'")
      .replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, '')
      .trim();
  }

  function pickVoice(langPrefix) {
    try {
      const voices = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
      // Strictly avoid remote Google TTS voices which fail silently in Mainland China!
      const usable = voices.filter((v) => !/Google/i.test(v.name || ''));
      if (langPrefix === 'zh') {
        return (
          usable.find((v) => /^zh[-_]CN/i.test(v.lang) && v.localService) ||
          usable.find((v) => /^zh[-_]CN/i.test(v.lang)) ||
          usable.find((v) => /^zh/i.test(v.lang)) ||
          null
        );
      }
      return (
        usable.find((v) => /en[-_]US/i.test(v.lang) && v.localService) ||
        usable.find((v) => /en[-_]US/i.test(v.lang)) ||
        usable.find((v) => /^en/i.test(v.lang)) ||
        null
      );
    } catch {
      return null;
    }
  }

  function speakEnglishViaSynth(text, rate = 0.88, onDone) {
    if (!text) return false;
    try {
      const synth = window.speechSynthesis;
      if (!synth) return false;
      synth.cancel();
      try { synth.resume(); } catch {}
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = rate;
      const v = pickVoice('en');
      if (v) u.voice = v;
      window._gvActiveUtt = u; // prevent Chromium GC bug before onend fires
      let done = false;
      const fin = () => {
        if (done) return;
        done = true;
        if (window._gvActiveUtt === u) window._gvActiveUtt = null;
        if (onDone) onDone();
      };
      u.onend = fin;
      u.onerror = fin;
      synth.speak(u);
      return true;
    } catch {
      return false;
    }
  }

  // For single English words, play studio human US pronunciation via China-direct Youdao CDN
  // with instant automatic fallback to local speechSynthesis if offline or multi-word clause.
  function speakEnglish(text, rate = 0.88, onDone) {
    if (!text) return false;
    const trimmed = String(text).trim();
    const single = !/\s/.test(trimmed) ? sanitizeWordForAudio(trimmed) : '';
    if (single) {
      stopAllAudio();
      const myToken = playToken;
      if (!coachAudioEl) {
        coachAudioEl = new Audio();
        coachAudioEl.preload = 'auto';
      }
      const a = coachAudioEl;
      const safeRate = Math.max(0.65, Math.min(1.2, rate || 0.92));
      const url = `https://dict.youdao.com/dictvoice?type=2&audio=${encodeURIComponent(single)}`;
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled && myToken === playToken) {
          settled = true;
          a.pause();
          a.onended = a.onerror = a.onplaying = null;
          speakEnglishViaSynth(single, safeRate, onDone);
        }
      }, 3200);
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        a.onended = a.onerror = a.onplaying = null;
        if (!ok && myToken === playToken) {
          speakEnglishViaSynth(single, safeRate, onDone);
        } else if (onDone && myToken === playToken) {
          onDone();
        }
      };
      a.onended = () => finish(true);
      a.onerror = () => finish(false);
      a.onplaying = () => {
        clearTimeout(timer);
        a.preservesPitch = true;
        a.playbackRate = safeRate;
      };
      a.src = url;
      a.preservesPitch = true;
      a.defaultPlaybackRate = safeRate;
      a.playbackRate = safeRate;
      const p = a.play();
      if (p && p.catch) p.catch(() => finish(false));
      return true;
    }
    return speakEnglishViaSynth(trimmed, rate, onDone);
  }

  function waitCoachMs(ms, myToken) {
    return new Promise((resolve) => {
      if (myToken !== playToken) { resolve(); return; }
      clearTimeout(coachSpeakTimer);
      coachSpeakTimer = setTimeout(resolve, ms);
    });
  }

  function playSrcOnCoach(src, rate, myToken, loadTimeoutMs = 4800, onStarted = null) {
    return new Promise((resolve) => {
      if (myToken !== playToken || !src) { resolve(false); return; }
      if (!coachAudioEl) {
        coachAudioEl = new Audio();
        coachAudioEl.preload = 'auto';
      }
      const a = coachAudioEl;
      const safeRate = Math.max(0.65, Math.min(1.2, rate || 1));
      let finished = false;
      let started = false;
      const timer = loadTimeoutMs > 0 ? setTimeout(() => {
        if (!started && !finished) {
          try { a.pause(); } catch {}
          done(false);
        }
      }, loadTimeoutMs) : null;
      const done = (ok = true) => {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        if (coachAudioResolve === abortDone) coachAudioResolve = null;
        a.onended = a.onerror = a.onplaying = null;
        resolve(ok);
      };
      const abortDone = () => done(false);
      coachAudioResolve = abortDone;
      a.onplaying = () => {
        started = true;
        if (timer) clearTimeout(timer);
        a.preservesPitch = true;
        a.playbackRate = safeRate;
        if (onStarted) {
          try { onStarted(); } catch {}
        }
      };
      a.onended = () => done(true);
      a.onerror = () => done(false);
      a.src = src;
      a.preservesPitch = true;
      a.defaultPlaybackRate = safeRate;
      a.playbackRate = safeRate;
      const p = a.play();
      if (p && p.catch) p.catch(() => done(false));
    });
  }

  // Stream a single tiny MP3 clip (15-66 KB) directly — no 2MB JS bundle wait!
  // Automatically tries local/GitHub Pages first, then Fastly/Gcore jsDelivr China mirrors if slow.
  async function playCoachClip(clipKey, myToken, onStarted = null) {
    const key = clipKey || 'general_tip';
    const order = [preferredCoachBaseIdx];
    for (let i = 0; i < COACH_AUDIO_BASES.length; i++) {
      if (i !== preferredCoachBaseIdx) order.push(i);
    }
    for (const idx of order) {
      if (myToken !== playToken) return false;
      const base = COACH_AUDIO_BASES[idx];
      const url = base.startsWith('./')
        ? `${base}${key}.mp3?v=10`
        : `${base}${key}.mp3`;
      const ok = await playSrcOnCoach(url, 1.0, myToken, 4800, () => {
        preferredCoachBaseIdx = idx;
        if (onStarted) onStarted();
      });
      if (myToken !== playToken) return false;
      if (ok) return true;
    }
    return false;
  }

  function speakZhSynthPromise(text, myToken) {
    return new Promise((resolve) => {
      if (myToken !== playToken || !text || !window.speechSynthesis) { resolve(false); return; }
      const zhVoice = pickVoice('zh');
      if (!zhVoice) { resolve(false); return; }
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        try { synth.resume(); } catch {}
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'zh-CN';
        u.rate = 0.95;
        u.voice = zhVoice;
        window._gvActiveUtt = u;
        let done = false;
        const fin = (ok) => {
          if (done) return;
          done = true;
          if (window._gvActiveUtt === u) window._gvActiveUtt = null;
          resolve(ok);
        };
        u.onend = () => fin(true);
        u.onerror = () => fin(false);
        setTimeout(() => fin(false), 12000);
        synth.speak(u);
      } catch { resolve(false); }
    });
  }

  function speakEnglishSynthPromise(word, rate, myToken) {
    return new Promise((resolve) => {
      if (myToken !== playToken || !word || !window.speechSynthesis) { resolve(); return; }
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        try { synth.resume(); } catch {}
        const u = new SpeechSynthesisUtterance(word);
        u.lang = 'en-US';
        u.rate = rate;
        const v = pickVoice('en');
        if (v) u.voice = v;
        window._gvActiveUtt = u;
        let done = false;
        const fin = () => {
          if (done) return;
          done = true;
          if (window._gvActiveUtt === u) window._gvActiveUtt = null;
          resolve();
        };
        u.onend = fin;
        u.onerror = fin;
        setTimeout(fin, 4200);
        synth.speak(u);
      } catch { resolve(); }
    });
  }

  async function playEnglishWordDemo(rawWord, rate, myToken) {
    const word = sanitizeWordForAudio(rawWord);
    if (!word || myToken !== playToken) return;
    const url = `https://dict.youdao.com/dictvoice?type=2&audio=${encodeURIComponent(word)}`;
    const played = await playSrcOnCoach(url, rate, myToken, 3800);
    if (!played && myToken === playToken) {
      await speakEnglishSynthPromise(word, rate, myToken);
    }
  }

  // Zero-basis Chinese Voice Coach (v10):
  // 1) Streams a tiny 15-66 KB studio Mandarin MP3 clip immediately on click (sync gesture-safe for iOS/Chrome, cache-first in SW, 3-mirror fallback)
  // 2) Announces "请听这个词的标准发音："
  // 3) Plays studio human American English word pronunciation (China-direct Youdao CDN on same <audio>, offline synth fallback)
  async function speakCoachSequence(items, triggerBtn, idleLabel) {
    const wasSame = activeCoachBtn && activeCoachBtn === triggerBtn;
    stopAllAudio();
    if (wasSame) return;

    const myToken = playToken;
    const markPlaying = () => {
      if (myToken === playToken && activeCoachBtn === triggerBtn && triggerBtn) {
        triggerBtn.textContent = '■ 停止';
      }
    };
    if (triggerBtn) {
      triggerBtn.dataset.idleLabel = idleLabel || triggerBtn.textContent;
      triggerBtn.classList.add('speaking');
      triggerBtn.textContent = '⏳ 连接语音…';
      activeCoachBtn = triggerBtn;
    }

    const cleanup = () => {
      if (myToken !== playToken) return;
      if (activeCoachBtn === triggerBtn && triggerBtn) {
        triggerBtn.classList.remove('speaking');
        triggerBtn.textContent = triggerBtn.dataset.idleLabel || idleLabel || '🔊 听中文指导';
        activeCoachBtn = null;
      }
    };

    try {
      const seenClips = new Set();
      let anyChinesePlayed = false;
      for (let i = 0; i < items.length; i++) {
        if (myToken !== playToken) return;
        const it = items[i];
        const demoWord = sanitizeWordForAudio(it.word || (it.evalWord && (it.evalWord.clean || it.evalWord.word)) || '');
        const clipKey = Speech.matchCoachClipKey(it.tip || '', demoWord, it.evalWord || null);
        if (items.length > 1 && seenClips.has(clipKey) && !demoWord) continue;
        seenClips.add(clipKey);

        // 1) Stream crystal-clear Mandarin Chinese mouth/tongue coaching MP3 directly!
        let zhOk = await playCoachClip(clipKey, myToken, markPlaying);
        if (myToken !== playToken) return;
        if (!zhOk) {
          // Offline fallback: use local OS Chinese voice if the device has one installed
          const zhText = Speech.toSpeakableChinese(it.tip || '', demoWord);
          if (zhText) {
            markPlaying();
            zhOk = await speakZhSynthPromise(zhText, myToken);
            if (myToken !== playToken) return;
          }
        }
        if (zhOk) anyChinesePlayed = true;

        // 2) Always demonstrate the English word clearly via China-direct human US MP3 on the same <audio> element!
        if (demoWord) {
          markPlaying();
          await waitCoachMs(180, myToken);
          if (myToken !== playToken) return;
          if (zhOk) {
            await playCoachClip('demo_cue', myToken);
            if (myToken !== playToken) return;
            await waitCoachMs(140, myToken);
            if (myToken !== playToken) return;
          }
          await playEnglishWordDemo(demoWord, 0.94, myToken);
          if (myToken !== playToken) return;
          if (items.length === 1) {
            await waitCoachMs(350, myToken);
            if (myToken !== playToken) return;
            await playEnglishWordDemo(demoWord, 0.76, myToken);
          } else {
            await waitCoachMs(300, myToken);
          }
        }
      }
      if (!anyChinesePlayed && myToken === playToken) {
        showToast('中文语音网络较慢，已先为你播放英文发音，可稍后再试', 3200);
      }
    } finally {
      cleanup();
    }
  }

  // ---------- ESV Native Studio Audio ----------
  function playEsvNative(pairWithPrev = false) {
    stopAllAudio();
    const key = playToken;
    const row = VERSES[state.cur];
    if (!row) return;

    // If user selected a specific sub-clause of a long verse (and not pairWithPrev), speak that exact clause cleanly
    if (!pairWithPrev && activeClauseIdx >= 0) {
      const clauseText = getActiveTargetText();
      $('audioStatus').textContent = `正在朗读第 ${activeClauseIdx + 1} 分句…`;
      $('btnPlayEsv').textContent = '■ 停止';
      const ok = speakEnglish(clauseText, slowMode ? state.settings.slowRate : 0.92, () => {
        if (key !== playToken) return;
        $('btnPlayEsv').textContent = '▶ 听本句';
        $('audioStatus').textContent = '轮到你按下方麦克风跟读这一分句！';
      });
      if (!ok) $('audioStatus').textContent = '设备不支持语音合成，请切回「整节」收听 ESV 真人录音。';
      return;
    }

    const [c, v] = row;
    const prevRow = pairWithPrev && state.cur > 0 ? VERSES[state.cur - 1] : row;
    const url = esvAudioUrl(prevRow[0], prevRow[1], c, v);
    $('esvAudioDirect').href = url;
    $('esvAudioDirect').hidden = true;

    const total = repeat3Mode && !pairWithPrev ? 3 : 1;
    let round = 1;
    const a = (esvAudio = new Audio());
    a.preload = 'auto';
    a.preservesPitch = true;

    $('btnPlayEsv').textContent = '■ 停止';
    if (pairWithPrev) $('btnPlayContext').textContent = `■ 停止连听 (${prevRow[0]}:${prevRow[1]}–${c}:${v})`;
    $('audioStatus').textContent = '正在加载 ESV 真人原声…';

    function onFail() {
      if (key !== playToken) return;
      stopAllAudio();
      $('esvAudioDirect').hidden = false;
      const target = getActiveTargetText();
      if (target && speakEnglish(target, slowMode ? state.settings.slowRate : 0.92)) {
        $('audioStatus').textContent = 'ESV 在线录音加载受阻，已自动切换为设备英文朗读。';
      } else {
        $('audioStatus').textContent = 'ESV 录音暂无法播放，请检查网络或点下方「直开原声 MP3」。';
      }
    }

    function startRound() {
      if (key !== playToken) return;
      clearTimeout(playTimer);
      playTimer = setTimeout(onFail, 14000);
      a.currentTime = 0;
      a.playbackRate = slowMode ? state.settings.slowRate : 1;
      a.play().catch((err) => {
        if (key !== playToken) return;
        if (err && err.name === 'NotAllowedError') {
          clearTimeout(playTimer);
          $('audioStatus').textContent = '录音已就绪，请再次点击「听 ESV 原声」播放。';
          $('btnPlayEsv').textContent = '▶ 听 ESV 原声';
          return;
        }
        onFail();
      });
    }

    function cueAndPlay() {
      if (key !== playToken) return;
      clearTimeout(playTimer);
      a.oncanplay = null;
      playReadyChime();
      $('audioStatus').textContent = pairWithPrev ? '准备连听上一节与本节…' : `准备播放第 ${round}/${total} 遍…`;
      leadTimer = setTimeout(startRound, 500);
    }

    a.onerror = onFail;
    a.onplaying = () => {
      if (key !== playToken) return;
      clearTimeout(playTimer);
      $('audioStatus').textContent = pairWithPrev
        ? `正在连听 John ${prevRow[0]}:${prevRow[1]}–${c}:${v}`
        : `正在播放 ESV 真人范读 · 第 ${round}/${total} 遍${slowMode ? '（慢速）' : ''}`;
    };
    a.onended = () => {
      if (key !== playToken) return;
      if (round >= total) {
        stopAllAudio();
        $('audioStatus').textContent = '播放完毕 — 现在点下方麦克风跟读纠音！';
        return;
      }
      round++;
      const pauseMs = Math.max(3200, Math.min(28000, ((a.duration || 4) * 1250) / a.playbackRate + 700));
      $('audioStatus').textContent = `轮到你跟读一遍…（${Math.round(pauseMs / 1000)} 秒后播放第 ${round} 遍）`;
      playTimer = setTimeout(cueAndPlay, pauseMs);
    };

    playTimer = setTimeout(onFail, 12000);
    a.src = url;
    const unlock = a.play();
    a.pause();
    if (unlock) unlock.catch(() => {});
    if (a.readyState >= 3) cueAndPlay();
    else a.oncanplay = cueAndPlay;
  }

  // ---------- Render Quick Golden Verses ----------
  function renderQuickVerses() {
    const wrap = $('quickVerses');
    wrap.replaceChildren();
    const curRow = VERSES[state.cur];
    QUICK_VERSES.forEach((q) => {
      const idx = VERSES.findIndex((r) => r[0] === q.c && r[1] === q.v);
      if (idx < 0) return;
      const btn = document.createElement('button');
      btn.className = 'quick-chip' + (curRow && curRow[0] === q.c && curRow[1] === q.v ? ' active' : '');
      btn.textContent = q.label;
      btn.onclick = () => gotoVerse(idx);
      wrap.appendChild(btn);
    });
  }

  // ---------- Populate Chapter & Verse Selects ----------
  function populateSelectors() {
    const visible = getVisibleIndices();
    const curRow = VERSES[state.cur] || VERSES[0];
    const chapters = Array.from(new Set(visible.map((i) => VERSES[i][0])));

    const selC = $('selChapter');
    selC.replaceChildren();
    chapters.forEach((ch) => {
      selC.add(new Option(`第 ${ch} 章`, String(ch)));
    });
    selC.value = String(curRow[0]);

    const selV = $('selVerse');
    selV.replaceChildren();
    visible.forEach((idx) => {
      const r = VERSES[idx];
      if (r[0] === curRow[0]) {
        const key = `${r[0]}:${r[1]}`;
        const best = state.scores[key] ? ` · ${state.scores[key].best}分` : '';
        const mark = state.scope === 'all' && (r[4] || state.customEsv[key]) ? '★ ' : '';
        selV.add(new Option(`${mark}第 ${r[1]} 节${best}`, String(idx)));
      }
    });
    selV.value = String(state.cur);
  }

  // ---------- Render Interactive ESV Words ----------
  function renderEsvWords(evalResult = null) {
    const targetText = getActiveTargetText();
    const container = $('esvWords');
    container.replaceChildren();
    lastTokens = Speech.annotateVerseTokens(targetText);
    const wordMap = {};
    if (evalResult && Array.isArray(evalResult.wordResults)) {
      evalResult.wordResults.forEach((w) => { wordMap[w.index] = w; });
    }

    lastTokens.forEach((tok) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'word-token';
      btn.lang = 'en';
      btn.dataset.idx = String(tok.index);

      if (state.showProsody) {
        if (tok.isWeak) btn.classList.add('is-weak');
        if (tok.isStress) btn.classList.add('is-stress');
        if (tok.isTricky) btn.classList.add('has-tricky');
      }

      const wr = wordMap[tok.index];
      if (wr) {
        if (wr.status === 'ok') btn.classList.add('score-ok');
        else if (wr.status === 'warn') btn.classList.add('score-warn');
        else if (wr.status === 'omit') btn.classList.add('score-omit');
        else btn.classList.add('score-err');
      }

      if (selectedWordClean && tok.clean === selectedWordClean) {
        btn.classList.add('selected');
      }

      btn.appendChild(document.createTextNode(tok.raw));
      if (wr && wr.status !== 'ok') {
        const sub = document.createElement('span');
        sub.className = 'word-subscore';
        sub.textContent = wr.status === 'omit' ? '漏' : String(wr.score);
        btn.appendChild(sub);
      }

      btn.onclick = () => openWordCoach(tok.clean || tok.raw, wr || null);
      container.appendChild(btn);

      if (state.showProsody && tok.linkAfter) {
        const arc = document.createElement('span');
        arc.className = 'link-arc';
        arc.textContent = '‿';
        arc.title = '自然辅元连读';
        container.appendChild(arc);
      }
      if (state.showProsody && tok.pauseAfter) {
        const bar = document.createElement('span');
        bar.className = 'pause-bar';
        bar.textContent = '|';
        bar.title = '意群短暂停顿';
        container.appendChild(bar);
      }
    });

    $('prosodyLegend').hidden = !state.showProsody;
  }

  // ---------- Render Clause Splitter Bar ----------
  function renderClauseBar() {
    const full = getVerseEsvText(state.cur);
    const clauses = Speech.splitIntoClauses(full);
    const bar = $('clauseBar');
    if (clauses.length <= 1 || hideEnglish) {
      bar.hidden = true;
      activeClauseIdx = -1;
      return;
    }
    bar.hidden = false;
    bar.replaceChildren();
    const lbl = document.createElement('span');
    lbl.className = 'label';
    lbl.textContent = '长句拆分练：';
    bar.appendChild(lbl);

    const allBtn = document.createElement('button');
    allBtn.className = 'clause-pill' + (activeClauseIdx === -1 ? ' active' : '');
    allBtn.textContent = '整节';
    allBtn.onclick = () => {
      activeClauseIdx = -1;
      lastEval = null;
      $('evalPanel').hidden = true;
      renderClauseBar();
      renderEsvWords();
      $('btnPlayEsv').textContent = '▶ 听 ESV 原声';
    };
    bar.appendChild(allBtn);

    clauses.forEach((_, i) => {
      const b = document.createElement('button');
      b.className = 'clause-pill' + (activeClauseIdx === i ? ' active' : '');
      b.textContent = `分句 ${i + 1}`;
      b.onclick = () => {
        activeClauseIdx = i;
        lastEval = null;
        $('evalPanel').hidden = true;
        renderClauseBar();
        renderEsvWords();
        $('btnPlayEsv').textContent = '▶ 听本句';
      };
      bar.appendChild(b);
    });
  }

  // ---------- Navigate to Verse ----------
  function gotoVerse(idx) {
    if (!VERSES[idx]) return;
    if (isRecording) stopRecording(true);
    stopAllAudio();
    stopWordTest();

    state.cur = idx;
    activeClauseIdx = -1;
    lastEval = null;
    selectedWordClean = '';
    drillQueue = [];
    saveState();

    const row = VERSES[idx];
    const [c, v, zh, hintWords] = row;
    const key = `${c}:${v}`;
    const esvText = getVerseEsvText(idx);
    const hasCustom = Boolean(state.customEsv[key]);

    $('verseRefLabel').textContent = `John ${c}:${v} · ESV`;
    $('esvLink').href = esvRefUrl(c, v);
    $('esvAudioDirect').href = esvAudioUrl(c, v);
    $('esvAudioDirect').hidden = true;
    $('zhText').textContent = zh;

    // Textual notes matching ESV
    const notice = $('verseNotice');
    notice.hidden = true;
    if (c === 5 && (v === 3 || v === 5)) {
      notice.textContent = '提示：ESV 正文从第 3 节直接衔接第 5 节，第 4 节置于官方脚注。';
      notice.hidden = false;
    } else if ((c === 7 && v === 53) || (c === 8 && v <= 11)) {
      notice.textContent = '提示：ESV 注明早期古抄本不含 7:53–8:11，本站按节号保留以便对照学习。';
      notice.hidden = false;
    }

    // Mode badge & interactive vs official embed
    if (esvText) {
      $('verseModeBadge').textContent = hasCustom ? '已解锁自定义逐词纠音' : '支持逐词纠音';
      $('verseModeBadge').className = 'pill-badge';
      $('esvInteractiveWrap').hidden = hideEnglish;
      $('esvEmbedWrap').hidden = true;
      $('esvCover').hidden = !hideEnglish;
      $('btnProsody').hidden = false;
      $('btnEditCustom').hidden = !hasCustom;
      renderClauseBar();
      renderEsvWords();
    } else {
      $('verseModeBadge').textContent = '官方窗口 · 可导入解锁';
      $('verseModeBadge').className = 'pill-badge gold';
      $('esvInteractiveWrap').hidden = true;
      $('clauseBar').hidden = true;
      $('esvEmbedWrap').hidden = hideEnglish;
      $('esvCover').hidden = !hideEnglish;
      $('esvFrame').src = esvEmbedUrl(c, v);
      $('customEsvInput').value = '';
      $('btnClearCustom').hidden = true;
      $('btnProsody').hidden = true;
      $('btnEditCustom').hidden = true;
    }

    // Word Coach, Evaluation, Audio reset
    $('wordCoach').hidden = true;
    $('evalPanel').hidden = true;
    $('liveTranscript').hidden = true;
    $('fallbackNotice').hidden = true;
    $('abBar').hidden = true;
    if (myRecordingUrl) {
      URL.revokeObjectURL(myRecordingUrl);
      myRecordingUrl = null;
    }
    drawIdleWave();

    // Word Chips (prefer tokens from ESV text if present, else Enyu hintWords)
    renderWordChips(esvText, hintWords);

    // Navigation buttons
    const vis = getVisibleIndices();
    const pos = vis.indexOf(idx);
    $('btnPrev').disabled = pos <= 0;
    $('btnNext').disabled = pos < 0 || pos >= vis.length - 1;
    $('btnPlayContext').hidden = idx === 0;
    updateStarButton();
    populateSelectors();
    renderQuickVerses();
    updateEngineBadges();
  }

  function renderWordChips(esvText, hintWords) {
    const wrap = $('wordChips');
    wrap.replaceChildren();
    let list = [];
    if (esvText) {
      const seen = new Set();
      Speech.annotateVerseTokens(esvText).forEach((t) => {
        if (t.clean && t.clean.length >= 2 && !seen.has(t.clean)) {
          seen.add(t.clean);
          list.push(t.clean);
        }
      });
    } else {
      list = (hintWords || []).slice();
    }
    list.forEach((w) => {
      const b = document.createElement('button');
      b.lang = 'en';
      const entry = Speech.lookupLex(w);
      b.textContent = entry ? entry[0] : w;
      b.dataset.w = w;
      b.onclick = () => openWordCoach(w, null);
      wrap.appendChild(b);
    });
  }

  function updateStarButton() {
    const starred = state.stars.includes(state.cur);
    $('btnStar').textContent = starred ? '★ 已收藏' : '＋ 收藏复习';
    $('starCount').textContent = state.stars.length ? `(${state.stars.length})` : '';
  }

  // ---------- Word Coach Inline Drawer ----------
  function openWordCoach(word, evalWordResult) {
    stopWordTest();
    const clean = Speech.cleanWord(word);
    if (!clean) return;
    selectedWordClean = clean;
    selectedEvalWord = evalWordResult || null;
    if (getActiveTargetText()) renderEsvWords(lastEval);

    const entry = Speech.lookupLex(clean);
    const proper = Speech.getProperEntry(clean);
    const display = proper ? proper.word : (entry ? entry[0] : word);
    const ipa = proper ? proper.ipa : (entry && entry[1] ? entry[1] : '');
    const zh = proper ? proper.zh : (entry && entry[2] ? entry[2] : '暂未收录该词释义，可尝试输入词干查询。');
    const syl = Speech.splitSyllablesApprox(display, ipa);
    const tricky = Speech.getTrickyInfo(clean);

    $('wcTerm').textContent = display;
    $('wcIpa').textContent = ipa ? `/${ipa}/` : '';
    $('wcSyl').textContent = `音节拆解：${syl}`;
    $('wcZh').textContent = zh;

    let tipText = '';
    if (evalWordResult && evalWordResult.status !== 'ok') {
      tipText = `⚠️ 本次纠音诊断：${evalWordResult.tip}`;
    } else {
      tipText = `💡 发音要领：${tricky.tip}`;
    }
    $('wcTip').textContent = tipText;

    // Render phoneme breakdown if Tencent SOE / Azure returned phonemes (with plain-Chinese names for beginners!)
    const phBox = $('wcPhonemes');
    if (evalWordResult && evalWordResult.phonemes && evalWordResult.phonemes.length) {
      phBox.hidden = false;
      phBox.replaceChildren();
      evalWordResult.phonemes.forEach((p) => {
        const pill = document.createElement('div');
        const cls = p.score >= 82 ? 'ok' : (p.score >= 60 ? 'warn' : 'err');
        const plain = Speech.getPlainPhonemeName(p.symbol);
        pill.className = `phoneme-pill ${cls}`;
        pill.title = plain ? `${plain}（${p.score}分）` : `${p.score}分`;
        pill.innerHTML = `<strong>/${p.symbol}/</strong><span>${p.score}分</span>${plain ? `<span style="font-size:10px;font-weight:500;opacity:.85">${plain.slice(0, 4)}</span>` : ''}`;
        phBox.appendChild(pill);
      });
    } else {
      phBox.hidden = true;
    }

    const inMistakes = Boolean(state.mistakes[clean] && !state.mistakes[clean].mastered);
    $('wcAddMistake').textContent = inMistakes ? '✓ 已在错词本' : '＋ 错词本';
    $('wcTestStatus').textContent = '';
    $('wordCoach').hidden = false;

    // Auto-speak word gently when clicked
    stopAllAudio();
    speakEnglish(display, 0.85);

    if ($('wordCoach').getBoundingClientRect().bottom > window.innerHeight) {
      $('wordCoach').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function addWordToMistakes(word, customTip = '') {
    const clean = Speech.cleanWord(word);
    if (!clean || clean.length < 2) return;
    const entry = Speech.lookupLex(clean);
    const proper = Speech.getProperEntry(clean);
    const existing = state.mistakes[clean];
    state.mistakes[clean] = {
      word: proper ? proper.word : (entry ? entry[0] : word),
      ipa: proper ? proper.ipa : (entry ? entry[1] : ''),
      zh: proper ? proper.zh : (entry ? entry[2] : ''),
      tip: customTip || (proper ? proper.tip : Speech.getTrickyInfo(clean).tip),
      misses: (existing ? existing.misses : 0) + 1,
      streak: 0,
      mastered: false
    };
    saveState();
    updateMistakeBadge();
  }

  function updateMistakeBadge() {
    const activeCount = Object.values(state.mistakes).filter((m) => !m.mastered).length;
    const badge = $('mistakeBadge');
    badge.textContent = String(activeCount);
    badge.hidden = activeCount === 0;
  }

  // ---------- Single-Word Instant Pronunciation Check ----------
  function stopWordTest() {
    wordTestActive = false;
    try { if (wordTestRec) wordTestRec.abort(); } catch {}
    wordTestRec = null;
    if (wordTestWav) {
      try { wordTestWav.stop(1); } catch {}
      wordTestWav = null;
    }
    $('wcTest').textContent = '🎙 单读此词纠音';
  }

  async function runSingleWordCheck(targetWord, statusEl, onPass) {
    if (wordTestActive) {
      // Stop WAV recording and evaluate single word with Tencent SOE or Azure
      if (wordTestWav) {
        const wav = wordTestWav;
        wordTestWav = null;
        wordTestActive = false;
        $('wcTest').textContent = '🎙 单读此词纠音';
        const engNow = resolveEngine();
        try {
          const { wavBlob } = wav.stop(1);
          if (engNow.id === 'tencent_soe') {
            statusEl.textContent = '正在提交腾讯云智聆音素评测…';
            const res = await Speech.evaluateWithTencentSoe({
              wavBlob,
              targetText: targetWord,
              proxyUrl: getSoeProxyUrl(),
              accessCode: state.settings.soeAccessCode,
              singleWord: true
            });
            handleSingleWordResult(targetWord, res, statusEl, onPass);
          } else {
            statusEl.textContent = '正在用 Azure 音素评估这个单词…';
            const res = await Speech.evaluateWithAzure({
              wavBlob,
              targetText: targetWord,
              key: state.settings.azureKey,
              region: state.settings.azureRegion
            });
            handleSingleWordResult(targetWord, res, statusEl, onPass);
          }
        } catch (err) {
          statusEl.textContent = `评估失败：${err.message}`;
        }
        return;
      }
      stopWordTest();
      return;
    }

    stopAllAudio();
    const eng = resolveEngine();
    if (eng.id === 'tencent_soe' || eng.id === 'azure') {
      try {
        wordTestWav = new Speech.WavRecorder();
        await wordTestWav.start();
        wordTestActive = true;
        $('wcTest').textContent = '■ 读完点此评分';
        statusEl.textContent = `🎙 请清晰读出 "${targetWord}"，读完后再点按钮（或 3.5 秒自动评分）…`;
        setTimeout(() => {
          if (wordTestActive && wordTestWav) runSingleWordCheck(targetWord, statusEl, onPass);
        }, 3500);
      } catch (err) {
        statusEl.textContent = `麦克风启动失败：${err.message}`;
      }
      return;
    }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      statusEl.textContent = '当前浏览器不支持免配置单字语音识别；可换用 Safari / Edge，或右上角配置免费 Azure 引擎。';
      return;
    }
    const rec = new SR();
    rec.lang = 'en-US';
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    wordTestRec = rec;
    wordTestActive = true;
    $('wcTest').textContent = '🎙 正在聆听…';
    statusEl.textContent = `请清晰读出 "${targetWord}"…`;

    rec.onresult = (ev) => {
      const r = ev.results[0];
      const best = r[0].transcript || '';
      const alts = Array.from(r).map((x) => x.transcript);
      const res = Speech.evaluateTranscript({
        targetText: targetWord,
        transcript: best,
        alternatives: alts,
        confidence: r[0].confidence || 0.9,
        durationSec: 1
      });
      handleSingleWordResult(targetWord, res, statusEl, onPass);
    };
    rec.onerror = (ev) => {
      if (ev.error === 'network') {
        statusEl.textContent = 'Chrome 默认谷歌语音在中国大陆受限。请换用 Edge / iPhone Safari，或在右上角「⚙ 引擎」配置免费 Azure 密钥。';
      } else if (ev.error === 'no-speech') {
        statusEl.textContent = '未听到声音，请靠近麦克风重试。';
      } else {
        statusEl.textContent = `识别中断（${ev.error}），请重试。`;
      }
    };
    rec.onend = () => {
      wordTestActive = false;
      wordTestRec = null;
      $('wcTest').textContent = '🎙 单读此词纠音';
    };
    try { rec.start(); } catch { stopWordTest(); }
  }

  function handleSingleWordResult(targetWord, res, statusEl, onPass) {
    const w = res.wordResults[0];
    const clean = Speech.cleanWord(targetWord);
    if (w && w.status === 'ok') {
      statusEl.innerHTML = `<span style="color:var(--ok);font-weight:700">✅ 读得很标准（${w.score}分）！</span> 识别结果：“${res.transcript || targetWord}”`;
      if (state.mistakes[clean] && !state.mistakes[clean].mastered) {
        state.mistakes[clean].streak = (state.mistakes[clean].streak || 0) + 1;
        if (state.mistakes[clean].streak >= 2) {
          state.mistakes[clean].mastered = true;
          showToast(`🎉 已攻克错词 ${state.mistakes[clean].word}！`);
        }
        saveState();
        updateMistakeBadge();
      }
      if (onPass) onPass();
    } else if (w) {
      statusEl.innerHTML = `<span style="color:var(--err);font-weight:700">⚠️ 还差一点（${w.score}分）</span> — 听成了 “${res.transcript || '未识别'}”。${w.tip}`;
      if (w.phonemes && w.phonemes.length) {
        const phBox = $('wcPhonemes');
        phBox.hidden = false;
        phBox.replaceChildren();
        w.phonemes.forEach((p) => {
          const pill = document.createElement('div');
          const cls = p.score >= 82 ? 'ok' : (p.score >= 60 ? 'warn' : 'err');
          pill.className = `phoneme-pill ${cls}`;
          pill.innerHTML = `<strong>/${p.symbol}/</strong><span>${p.score}</span>`;
          phBox.appendChild(pill);
        });
      }
    }
  }

  // ---------- Live & Static Waveform Renderer ----------
  function drawWaveBars(bars, color = '#1b6d5b') {
    const canvas = $('waveCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const n = bars.length;
    const gap = 3;
    const barW = Math.max(2, (w - gap * (n + 1)) / n);
    ctx.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const val = Math.max(0.06, Math.min(1, bars[i]));
      const bh = val * (h - 12);
      const x = gap + i * (barW + gap);
      const y = (h - bh) / 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, barW, bh, 3);
      else ctx.rect(x, y, barW, bh);
      ctx.fill();
    }
  }

  function drawIdleWave() {
    const idle = [];
    for (let i = 0; i < 68; i++) idle.push(0.08 + 0.05 * Math.sin(i * 0.4));
    drawWaveBars(idle, '#bdd4c9');
  }

  function startWaveLoop(synthetic = false) {
    cancelAnimationFrame(waveAnimId);
    let tick = 0;
    const step = () => {
      if (!isRecording) return;
      if (synthetic) {
        tick += 0.14;
        waveHistory.shift();
        waveHistory.push(0.22 + 0.35 * Math.abs(Math.sin(tick)) + Math.random() * 0.18);
      }
      drawWaveBars(waveHistory, '#c83d30');
      waveAnimId = requestAnimationFrame(step);
    };
    waveAnimId = requestAnimationFrame(step);
  }

  // ---------- Main Verse Recording & Evaluation ----------
  async function startRecording(forceLocal = false) {
    if (isRecording) return;
    stopAllAudio();
    stopWordTest();

    const targetText = getActiveTargetText();
    const eng = forceLocal ? { id: 'local' } : resolveEngine();
    if (!targetText && eng.id !== 'local') {
      showToast('本节尚未导入 ESV 英文文本，已为你开启「本地录音对比模式」', 3200);
      recordMode = 'local';
    } else {
      recordMode = eng.id;
    }

    waveHistory = new Array(68).fill(0.06);
    recTranscriptFinal = '';
    recTranscriptInterim = '';
    recAlternatives = [];
    recConfidenceSum = 0;
    recConfidenceCnt = 0;
    recNetworkFailed = false;
    recLastError = '';
    recEndResolve = null;
    recStartTime = Date.now();
    $('fallbackNotice').hidden = true;
    $('evalPanel').hidden = true;

    const btn = $('btnRecord');

    if (recordMode === 'tencent_soe' || recordMode === 'azure' || recordMode === 'local') {
      try {
        wavRecorder = new Speech.WavRecorder((lvl) => {
          waveHistory.shift();
          waveHistory.push(Math.max(0.06, lvl));
        });
        await wavRecorder.start();
        isRecording = true;
        btn.classList.add('recording');
        $('micIcon').textContent = '⏹';
        $('micLabel').textContent = recordMode === 'local'
          ? '停止并对比原声'
          : (recordMode === 'tencent_soe' ? '读完点击音素纠音' : '读完点击评分（Azure）');
        $('liveTranscript').hidden = false;
        $('liveTranscript').textContent = recordMode === 'local'
          ? '🎙 正在本地录音，读完后点击停止即可与 ESV 原声 1:1 对比…'
          : (recordMode === 'tencent_soe'
            ? '🎙 正在清晰收音，读完经文后点击红色按钮，腾讯云智聆将立刻逐词、逐音标纠音…'
            : '🎙 正在录制高保真 16kHz 音频，读完后点击按钮即刻进行音素级打分…');
        startWaveLoop(false);
      } catch (err) {
        showToast(err.message || '无法访问麦克风，请允许浏览器麦克风权限', 3500);
        wavRecorder = null;
      }
      return;
    }

    // Browser Web Speech API mode: start SpeechRecognition SYNCHRONOUSLY inside user click gesture first!
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      return startRecording(true);
    }

    const rec = new SR();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    recognition = rec;

    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) {
          recTranscriptFinal += (recTranscriptFinal ? ' ' : '') + r[0].transcript.trim();
          if (r[0].confidence) {
            recConfidenceSum += r[0].confidence;
            recConfidenceCnt++;
          }
          for (let a = 1; a < r.length; a++) {
            if (r[a].transcript) recAlternatives.push(r[a].transcript.trim());
          }
        } else {
          interim += r[0].transcript;
        }
      }
      recTranscriptInterim = interim;
      $('liveTranscript').hidden = false;
      $('liveTranscript').textContent = (recTranscriptFinal + ' ' + recTranscriptInterim).trim() || '🎙 正在聆听你的英语朗读…';
    };

    rec.onerror = (ev) => {
      recLastError = ev.error || '';
      if (ev.error === 'network') {
        recNetworkFailed = true;
        $('liveTranscript').hidden = false;
        $('liveTranscript').textContent = wavRecorder
          ? '⚠️ 浏览器内置语音服务当前无法连通（网络受限），已自动保持本地录音，读完点停止可与原声对比'
          : '⚠️ 浏览器内置语音服务无法连通（网络受限），建议点右上角「⚙ 引擎」配置免费微软 Azure 密钥（国内直连）';
      } else if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        showToast('请允许浏览器使用麦克风权限', 3200);
        stopRecording(true);
      }
    };

    rec.onend = () => {
      if (recEndResolve) {
        const fn = recEndResolve;
        recEndResolve = null;
        fn();
        return;
      }
      // On continuous timeouts while user is still reading, keep going cleanly
      if (isRecording && !recNetworkFailed && recognition === rec) {
        try { rec.start(); } catch {}
      }
    };

    try {
      rec.start();
      isRecording = true;
      btn.classList.add('recording');
      $('micIcon').textContent = '⏹';
      $('micLabel').textContent = '读完点击评分';
      $('liveTranscript').hidden = false;
      $('liveTranscript').textContent = '🎙 正在实时识别，请自然大声朗读经文（屏幕上会实时出现识别出的英文）…';
      startWaveLoop(true);

      // On non-iOS desktop, also attach local WAV recorder asynchronously for waveform + A/B playback
      if (!ENV.isIOS && ENV.hasMic) {
        const wr = new Speech.WavRecorder((lvl) => {
          waveHistory.shift();
          waveHistory.push(Math.max(0.06, lvl));
        });
        wr.start().then(() => {
          if (isRecording && recordMode === 'browser') {
            wavRecorder = wr;
            startWaveLoop(false);
          } else {
            try { wr.stop(0); } catch {}
          }
        }).catch(() => {});
      }
    } catch (err) {
      showToast('无法启动语音识别，已切换为本地录音对比模式');
      return startRecording(true);
    }
  }

  async function stopRecording(abortOnly = false) {
    if (!isRecording) return;
    isRecording = false;
    cancelAnimationFrame(waveAnimId);

    const btn = $('btnRecord');
    btn.classList.remove('recording');
    $('micIcon').textContent = '🎙';
    updateEngineBadges();

    const durationSec = (Date.now() - recStartTime) / 1000;
    const targetText = getActiveTargetText();
    const targetWordCount = (targetText.match(/[A-Za-z]+/g) || []).length;

    const rec = recognition;
    recognition = null;
    let recEndPromise = Promise.resolve();
    if (rec) {
      if (abortOnly) {
        rec.onend = null;
        try { rec.abort(); } catch {}
      } else {
        recEndPromise = new Promise((resolve) => {
          recEndResolve = resolve;
          setTimeout(() => {
            if (recEndResolve) {
              const fn = recEndResolve;
              recEndResolve = null;
              fn();
            }
          }, 900);
        });
        try { rec.stop(); } catch { if (recEndResolve) { recEndResolve(); recEndResolve = null; } }
      }
    }

    let wavResult = null;
    if (wavRecorder) {
      const w = wavRecorder;
      wavRecorder = null;
      try { wavResult = w.stop(targetWordCount); } catch {}
    }

    if (abortOnly) {
      drawIdleWave();
      return;
    }

    if (wavResult && wavResult.wavBlob) {
      if (myRecordingUrl) URL.revokeObjectURL(myRecordingUrl);
      myRecordingUrl = URL.createObjectURL(wavResult.wavBlob);
      lastRecordedPcm16k = wavResult.pcm16k || null;
      lastRecordedAcoustic = wavResult.acoustic || null;
      drawWaveBars(wavResult.acoustic.peaks, '#175e4f');
    } else {
      lastRecordedPcm16k = null;
      lastRecordedAcoustic = null;
      drawIdleWave();
    }

    if (recordMode === 'tencent_soe') {
      if (!wavResult || durationSec < 0.35 || !wavResult.wavBlob) {
        showToast('录音时间太短，请清晰读出经文后再点击停止');
        return;
      }
      if (wavResult.acoustic && wavResult.acoustic.peakMax < 0.004) {
        renderLocalAcousticOnly(wavResult.acoustic, '未检测到明显声音（已自动拦截，未消耗腾讯云评测次数）。请确认麦克风未静音并靠近朗读。');
        return;
      }
      $('liveTranscript').hidden = false;
      $('liveTranscript').textContent = '⏳ 正在提交腾讯云智聆（SOE）逐词音素评测…';
      try {
        const res = await Speech.evaluateWithTencentSoe({
          wavBlob: wavResult.wavBlob,
          targetText,
          proxyUrl: getSoeProxyUrl(),
          accessCode: state.settings.soeAccessCode,
          singleWord: false
        });
        renderEvaluationResult(res, wavResult.acoustic);
      } catch (err) {
        renderLocalAcousticOnly(wavResult.acoustic, `腾讯云评测未完成：${err.message}`);
      }
      return;
    }

    if (recordMode === 'azure') {
      if (!wavResult || durationSec < 0.4) {
        showToast('录音时间太短，请至少读出经文后再点击停止');
        return;
      }
      $('liveTranscript').textContent = '⏳ 正在提交微软 Azure 音素级评估…';
      try {
        const res = await Speech.evaluateWithAzure({
          wavBlob: wavResult.wavBlob,
          targetText,
          key: state.settings.azureKey,
          region: state.settings.azureRegion
        });
        renderEvaluationResult(res, wavResult.acoustic);
      } catch (err) {
        renderLocalAcousticOnly(wavResult.acoustic, `Azure 评估未完成：${err.message}`);
      }
      return;
    }

    if (recordMode === 'browser') {
      await recEndPromise;
      const fullSpoken = (recTranscriptFinal + ' ' + recTranscriptInterim).trim();
      if (recNetworkFailed || !fullSpoken) {
        const reason = recNetworkFailed
          ? '浏览器自带的语音识别服务当前无法连通（常见于中国大陆网络访问谷歌/云端语音受限）。建议：① 直接点下方「听我的录音」与 ESV 原声对比；② 用 iPhone Safari 试一下；③ 点下方按钮填入免费的微软 Azure 语音密钥（每月 5 小时永久免费，中国大陆直连，全浏览器支持音素级精准纠音）。'
          : `未识别到清晰英文语音${recLastError ? '（原因：' + recLastError + '）' : ''}。请确认麦克风已开启并靠近朗读；如果在电脑端始终无法识别，建议点下方按钮配置免费微软 Azure 引擎（国内直连最稳）。`;
        renderLocalAcousticOnly(wavResult ? wavResult.acoustic : null, reason);
        return;
      }

      const avgConf = recConfidenceCnt ? recConfidenceSum / recConfidenceCnt : 0.9;
      const res = Speech.evaluateTranscript({
        targetText,
        transcript: fullSpoken,
        alternatives: recAlternatives,
        confidence: avgConf,
        durationSec,
        acoustic: wavResult ? wavResult.acoustic : null
      });
      renderEvaluationResult(res, wavResult ? wavResult.acoustic : null);
      return;
    }

    // Local recording comparison mode
    renderLocalAcousticOnly(wavResult ? wavResult.acoustic : null, '');
  }

  function renderLocalAcousticOnly(acoustic, warningMsg) {
    $('evalPanel').hidden = false;
    $('resultWordsBox').hidden = true;
    $('btnSpeakAllTips').hidden = true;
    $('abBar').hidden = !myRecordingUrl;
    $('btnDrillMistakes').hidden = true;

    const ring = $('scoreRing');
    ring.style.setProperty('--pct', 100);
    ring.style.setProperty('--ring-color', '#296b5c');
    $('scoreOverall').textContent = '录音';
    $('scoreGrade').textContent = '仅对比';

    $('mAccLabel').textContent = '录音总时长';
    $('mAcc').textContent = acoustic ? `${acoustic.durationSec.toFixed(1)} 秒` : '--';
    $('mCompLabel').textContent = '收音清晰度';
    $('mComp').textContent = acoustic ? (acoustic.tooQuiet ? '音量偏小' : '清晰') : '--';
    $('mFluLabel').textContent = '有效发音 / 语速';
    $('mFlu').textContent = acoustic && acoustic.estWpm ? `${acoustic.activeSec.toFixed(1)}秒 · ~${acoustic.estWpm}词/分` : '--';
    $('mProLabel').textContent = '长停顿次数';
    $('mPro').textContent = acoustic ? `${acoustic.longPauses} 次` : '--';

    $('liveTranscript').hidden = false;
    $('liveTranscript').textContent = warningMsg
      ? `⚠️ ${warningMsg}`
      : '✅ 已完成本地录音对比（未启用语音打分；要逐词标错纠音，请点绿色「🎙 开始跟读纠音」）。';

    $('coachBoxTitle').textContent = warningMsg ? '🔊 本地录音已保留（未完成自动纠音）' : '🔊 录音对比提示';
    const list = $('coachList');
    list.replaceChildren();
    const tips = [];
    if (acoustic && acoustic.tooQuiet) tips.push('录音音量偏小，建议靠近麦克风并打开喉咙自信朗读。');
    if (acoustic && acoustic.longPauses >= 2) tips.push(`检测到 ${acoustic.longPauses} 处较长停顿，可以先点上方「分句」把长句拆开练熟。`);
    tips.push('点上方「▶ 听 ESV 原声」和「▶ 听我的录音」交替对比，也可以用「0.75×」慢速听出自己吞掉的尾音。');
    tips.forEach((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      list.appendChild(li);
    });

    const fb = $('fallbackNotice');
    if (warningMsg) {
      fb.hidden = false;
      const peakPct = acoustic ? Math.round((acoustic.peakMax || 0) * 100) : 0;
      fb.innerHTML = `<strong>诊断信息（v10 · 峰值音量 ${peakPct}%）：</strong>${warningMsg}<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap"><button class="mini-btn" style="background:var(--brand);color:#fff;border-color:var(--brand)" id="btnOpenSettingsFromFb">⚙ 接入腾讯云智聆 SOE / 切换引擎</button></div>`;
      const jump = $('btnOpenSettingsFromFb');
      if (jump) jump.onclick = openSettingsDialog;
    } else {
      fb.hidden = false;
      fb.innerHTML = '提示：刚才使用的是<strong>「仅录音自听对比」</strong>，所以不会逐词标错。想要系统自动标出读错的词、音标与舌位指导，请点击上方绿色大按钮 <strong>🎙 开始跟读纠音</strong>。';
    }
  }

  function renderEvaluationResult(res, acoustic) {
    lastEval = res;
    renderEsvWords(res);

    $('evalPanel').hidden = false;
    $('fallbackNotice').hidden = true;
    $('abBar').hidden = !myRecordingUrl;
    $('liveTranscript').hidden = false;
    $('liveTranscript').textContent = `识别到你的朗读：“${res.transcript || ''}”`;

    const color = res.overall >= 85 ? '#157347' : (res.overall >= 65 ? '#b36b0a' : '#b42318');
    const grade = res.overall >= 90 ? '非常标准' : (res.overall >= 80 ? '优秀' : (res.overall >= 65 ? '继续打磨' : '重点跟练'));
    const ring = $('scoreRing');
    ring.style.setProperty('--pct', res.overall);
    ring.style.setProperty('--ring-color', color);
    $('scoreOverall').textContent = String(res.overall);
    $('scoreGrade').textContent = grade;

    $('mAccLabel').textContent = '准确度';
    $('mAcc').textContent = `${res.accuracy} 分`;
    $('mCompLabel').textContent = '完整度';
    $('mComp').textContent = `${res.completeness}%`;
    $('mFluLabel').textContent = res.wpm ? '流利 / 语速' : '流利度';
    $('mFlu').textContent = res.wpm ? `${res.fluency} (${res.wpm}词/分)` : `${res.fluency} 分`;
    $('mProLabel').textContent = res.prosody !== null ? '韵律语调' : '评估引擎';
    $('mPro').textContent = res.prosody !== null ? `${res.prosody} 分` : res.engineLabel;

    // Render inline word-by-word color-coded correction grid right inside the result card!
    const rwBox = $('resultWordsBox');
    const rwGrid = $('resultWordsGrid');
    rwGrid.replaceChildren();
    if (res.wordResults && res.wordResults.length) {
      rwBox.hidden = false;
      res.wordResults.forEach((w) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `rw-pill ${w.status}`;
        let sub = `${w.score}分`;
        if (w.status === 'omit') sub = '漏读';
        else if (w.phonemes && w.phonemes.length) {
          const worstP = w.phonemes.filter((p) => p.score < 72 && p.symbol).sort((a, b) => a.score - b.score)[0];
          if (worstP) {
            const pName = Speech.getPlainPhonemeName(worstP.symbol);
            sub = `${w.score}分 · ${pName ? pName.slice(0, 4) : '/' + worstP.symbol + '/'}`;
          } else if (w.stressMissed) sub = `${w.score}分 · 重音`;
          else if (w.status === 'ok') sub = `${w.score} ✓`;
        } else if (w.status === 'err' && w.spoken && w.spoken !== w.clean) sub = `听成 ${w.spoken}`;
        else if (w.status === 'warn' && w.spoken && w.spoken !== w.clean) sub = `近似 ${w.spoken}`;
        else if (w.status === 'ok') sub = '✓';
        btn.innerHTML = `<span>${w.word}</span><small>${sub}</small>`;
        btn.onclick = () => {
          openWordCoach(w.clean || w.word, w);
          $('wordCoach').scrollIntoView({ behavior: 'smooth', block: 'center' });
        };
        rwGrid.appendChild(btn);
      });
    } else {
      rwBox.hidden = true;
    }

    $('coachBoxTitle').textContent = '💡 逐词纠音建议（点右侧按钮可语音播报）';
    const speakAllBtn = $('btnSpeakAllTips');
    speakAllBtn.hidden = !res.feedback.length;
    speakAllBtn.onclick = () => {
      const seq = res.feedback.map((item) => ({
        word: item.clean || (/[A-Za-z]/.test(item.word || '') ? item.word : ''),
        tip: item.text,
        evalWord: item.clean
          ? (res.wordResults.find((w) => w.clean === item.clean && w.status !== 'ok') || res.wordResults.find((w) => w.clean === item.clean))
          : null
      }));
      speakCoachSequence(seq, speakAllBtn, '🔊 朗读全部建议');
    };

    // Coaching feedback list — each item has its own spoken Mandarin teacher voice button!
    const list = $('coachList');
    list.replaceChildren();
    res.feedback.forEach((item) => {
      const li = document.createElement('li');
      const body = document.createElement('div');
      body.className = 'coach-item-body';
      const matchWord = item.clean
        ? (res.wordResults.find((w) => w.clean === item.clean && w.status !== 'ok') || res.wordResults.find((w) => w.clean === item.clean))
        : null;
      if (item.clean) {
        const badge = document.createElement('span');
        badge.className = item.level === 'err' ? 'bad-word' : 'warn-word';
        badge.textContent = item.word;
        badge.title = '点击精练这个词';
        badge.onclick = () => openWordCoach(item.clean, matchWord || null);
        body.appendChild(badge);
      }
      body.appendChild(document.createTextNode(item.text));
      li.appendChild(body);

      const spBtn = document.createElement('button');
      spBtn.type = 'button';
      spBtn.className = 'speak-tip-btn';
      spBtn.textContent = '🔊 听中文指导';
      spBtn.title = '先听普通话发音嘴型指导，再听两遍标准美式英文示范';
      spBtn.onclick = () => {
        const demoW = item.clean || (/[A-Za-z]/.test(item.word || '') ? item.word : '');
        speakCoachSequence([{ word: demoW, tip: item.text, evalWord: matchWord }], spBtn, '🔊 听中文指导');
      };
      li.appendChild(spBtn);
      list.appendChild(li);
    });

    // Record progress, auto-collect mistakes & weakness profile
    const key = getVerseKey(state.cur);
    const prev = state.scores[key];
    state.scores[key] = {
      best: prev ? Math.max(prev.best, res.overall) : res.overall,
      count: (prev ? prev.count : 0) + 1,
      lastAt: Date.now()
    };
    const today = todayStr();
    if (!state.days.includes(today)) state.days.push(today);

    const troubleWords = [];
    res.wordResults.forEach((w) => {
      if ((w.status === 'err' || w.status === 'omit') && w.clean && w.clean.length >= 2) {
        addWordToMistakes(w.clean, w.tip);
        troubleWords.push(w);
      }
    });
    Object.entries(res.weaknessHits || {}).forEach(([cat, cnt]) => {
      state.weakness[cat] = (state.weakness[cat] || 0) + cnt;
    });

    saveState();
    populateSelectors();
    updateMistakeBadge();

    drillQueue = troubleWords;
    $('btnDrillMistakes').hidden = troubleWords.length === 0;
    if (troubleWords.length) {
      $('btnDrillMistakes').textContent = `只练本次错词（${troubleWords.length}）`;
    }
  }

  // ---------- 21-Day Plan View ----------
  function renderPlanView() {
    const grid = $('planGrid');
    grid.replaceChildren();
    let completedDays = 0;

    PLANS.forEach(([chap, zhTitle, enTitle, verseNums]) => {
      const doneCnt = verseNums.filter((vn) => state.scores[`${chap}:${vn}`]).length;
      if (doneCnt >= verseNums.length) completedDays++;
      const pct = Math.round((doneCnt / verseNums.length) * 100);

      const card = document.createElement('div');
      card.className = 'plan-card';
      card.innerHTML = `
        <div class="plan-top">
          <span class="plan-day">Day ${chap} · 第 ${chap} 章</span>
          <span style="font-size:12.5px;font-weight:700;color:${pct === 100 ? 'var(--ok)' : 'var(--ink-muted)'}">${doneCnt}/${verseNums.length} 节已练</span>
        </div>
        <div class="plan-title">${zhTitle}</div>
        <div class="plan-en">${enTitle}</div>
        <div class="plan-progress"><div style="width:${pct}%"></div></div>
        <div class="plan-verses"></div>
      `;
      const vWrap = card.querySelector('.plan-verses');
      verseNums.forEach((vn) => {
        const idx = VERSES.findIndex((r) => r[0] === chap && r[1] === vn);
        if (idx < 0) return;
        const sc = state.scores[`${chap}:${vn}`];
        const b = document.createElement('button');
        b.className = 'plan-vbtn' + (sc ? ' done' : '');
        b.textContent = sc ? `${chap}:${vn} (${sc.best}分)` : `${chap}:${vn}`;
        b.onclick = () => {
          switchTab('practice');
          gotoVerse(idx);
        };
        vWrap.appendChild(b);
      });
      grid.appendChild(card);
    });

    $('planOverallBadge').textContent = `已完成 ${completedDays} / 21 天`;
  }

  // ---------- Vocab & Proper Nouns View ----------
  function renderVocabView() {
    $('subMistakes').setAttribute('aria-pressed', String(vocabSub === 'mistakes'));
    $('subProper').setAttribute('aria-pressed', String(vocabSub === 'proper'));
    $('mistakesPane').hidden = vocabSub !== 'mistakes';
    $('properPane').hidden = vocabSub !== 'proper';

    if (vocabSub === 'mistakes') {
      const items = Object.entries(state.mistakes)
        .filter(([, m]) => !m.mastered)
        .sort((a, b) => (b[1].misses || 0) - (a[1].misses || 0));
      $('mistakesEmpty').hidden = items.length > 0;
      const list = $('mistakesList');
      list.replaceChildren();

      items.forEach(([key, m]) => {
        const div = document.createElement('div');
        div.className = 'vocab-item';
        div.innerHTML = `
          <div class="vocab-top">
            <div><span class="vocab-word" lang="en">${m.word}</span><span class="vocab-ipa">${m.ipa ? '/' + m.ipa + '/' : ''}</span></div>
            <span class="pill-badge gold">错 ${m.misses} 次 · 闯关 ${m.streak || 0}/2</span>
          </div>
          <div class="vocab-meta">${m.zh || ''}</div>
          <div class="vocab-tip">💡 ${m.tip || Speech.getTrickyInfo(key).tip}</div>
          <div class="vocab-actions">
            <button class="btn btn-primary" data-act="play">🔊 听读音</button>
            <button class="btn" data-act="slow">🐢 慢速</button>
            <button class="btn" data-act="explain">🗣 听中文讲解</button>
            <button class="btn btn-soft" data-act="test">🎙 闯关测试</button>
            <button class="btn" data-act="done">✓ 标为已掌握</button>
          </div>
          <div class="audio-status" data-role="st" style="text-align:left;margin-top:6px"></div>
        `;
        const stEl = div.querySelector('[data-role="st"]');
        div.querySelector('[data-act="play"]').onclick = () => speakEnglish(m.word, 0.88);
        div.querySelector('[data-act="slow"]').onclick = () => speakEnglish(m.word, 0.62);
        const expBtn = div.querySelector('[data-act="explain"]');
        expBtn.onclick = () => speakCoachSequence([{ word: m.word, tip: m.tip || Speech.getTrickyInfo(key).tip }], expBtn, '🗣 听中文讲解');
        div.querySelector('[data-act="test"]').onclick = () => runSingleWordCheck(m.word, stEl, () => setTimeout(renderVocabView, 900));
        div.querySelector('[data-act="done"]').onclick = () => {
          state.mistakes[key].mastered = true;
          saveState();
          updateMistakeBadge();
          renderVocabView();
          showToast(`已掌握 ${m.word}`);
        };
        list.appendChild(div);
      });
    } else {
      const cats = ['全部', '易错音', '人物', '地名', '核心词', '称谓', '群体', '节期'];
      const fWrap = $('properFilters');
      fWrap.replaceChildren();
      cats.forEach((cat) => {
        const b = document.createElement('button');
        b.className = properCat === cat ? 'active' : '';
        b.textContent = cat;
        b.onclick = () => { properCat = cat; renderVocabView(); };
        fWrap.appendChild(b);
      });

      const list = $('properList');
      list.replaceChildren();
      const filtered = properCat === '全部' ? PROPER : PROPER.filter((x) => x.cat === properCat);
      filtered.forEach((p) => {
        const div = document.createElement('div');
        div.className = 'vocab-item';
        div.innerHTML = `
          <div class="vocab-top">
            <div><span class="vocab-word" lang="en">${p.word}</span><span class="vocab-ipa">/${p.ipa}/</span></div>
            <span class="pill-badge">${p.cat}</span>
          </div>
          <div class="vocab-meta"><strong>${p.zh}</strong> · 音节：<code>${p.syllables}</code></div>
          <div class="vocab-tip">💡 ${p.tip}</div>
          <div class="vocab-actions">
            <button class="btn btn-primary" data-act="play">🔊 标准读音</button>
            <button class="btn" data-act="slow">🐢 慢速拆解</button>
            <button class="btn" data-act="explain">🗣 听中文讲解</button>
            <button class="btn btn-soft" data-act="test">🎙 单读测试</button>
            <button class="btn" data-act="add">＋ 错词本</button>
          </div>
          <div class="audio-status" data-role="st" style="text-align:left;margin-top:6px"></div>
        `;
        const stEl = div.querySelector('[data-role="st"]');
        div.querySelector('[data-act="play"]').onclick = () => speakEnglish(p.word, 0.86);
        div.querySelector('[data-act="slow"]').onclick = () => speakEnglish(p.word, 0.62);
        const expBtn = div.querySelector('[data-act="explain"]');
        expBtn.onclick = () => speakCoachSequence([{ word: p.word, tip: `${p.zh}。${p.tip}` }], expBtn, '🗣 听中文讲解');
        div.querySelector('[data-act="test"]').onclick = () => runSingleWordCheck(p.word, stEl);
        div.querySelector('[data-act="add"]').onclick = () => {
          addWordToMistakes(p.word, p.tip);
          showToast(`已将 ${p.word} 加入错词本`);
        };
        list.appendChild(div);
      });
    }
  }

  // ---------- Progress & Phoneme Weakness View ----------
  function computeStreak() {
    if (!state.days.length) return 0;
    const set = new Set(state.days);
    let streak = 0;
    const d = new Date();
    for (let i = 0; i < 365; i++) {
      const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (set.has(s)) {
        streak++;
      } else if (i > 0) {
        break;
      }
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }

  function renderProgressView() {
    const scoreVals = Object.values(state.scores);
    const avg = scoreVals.length ? Math.round(scoreVals.reduce((a, b) => a + b.best, 0) / scoreVals.length) : null;
    const masteredCnt = Object.values(state.mistakes).filter((m) => m.mastered).length;

    $('stVerses').textContent = String(scoreVals.length);
    $('stAvg').textContent = avg !== null ? `${avg} 分` : '--';
    $('stStreak').textContent = `${computeStreak()} 天`;
    $('stMastered').textContent = String(masteredCnt);

    // Weakness chart
    const wBox = $('weaknessChart');
    wBox.replaceChildren();
    const entries = Object.entries(WEAKNESS_LABELS).map(([k, info]) => ({
      key: k,
      count: state.weakness[k] || 0,
      ...info
    })).sort((a, b) => b.count - a.count);
    const maxCnt = Math.max(1, ...entries.map((e) => e.count));

    if (entries.every((e) => e.count === 0)) {
      const p = document.createElement('p');
      p.style.cssText = 'margin:6px 0;font-size:13.5px;color:var(--ink-muted)';
      p.textContent = '完成几次经文跟读纠音后，这里会自动生成你的个人薄弱音素分析报告。';
      wBox.appendChild(p);
    } else {
      entries.forEach((e) => {
        const row = document.createElement('div');
        row.className = 'weak-row';
        const pct = Math.round((e.count / maxCnt) * 100);
        row.innerHTML = `
          <div class="weak-row-top">
            <span>${e.name}</span>
            <span style="color:var(--ink-muted)">${e.count} 次提示</span>
          </div>
          <div class="weak-bar"><div style="width:${pct}%"></div></div>
          <div style="font-size:12px;color:var(--ink-muted);margin-top:2px">高频例词：${e.example}</div>
        `;
        wBox.appendChild(row);
      });
    }

    // 21-Chapter Heatmap
    const map = $('chapHeatmap');
    map.replaceChildren();
    for (let ch = 1; ch <= 21; ch++) {
      const practiced = Object.keys(state.scores).filter((k) => k.startsWith(ch + ':')).length;
      const cell = document.createElement('button');
      cell.className = 'chap-cell' + (practiced >= 6 ? ' lvl3' : practiced >= 3 ? ' lvl2' : practiced >= 1 ? ' lvl1' : '');
      cell.innerHTML = `第${ch}章<div style="font-size:10.5px;font-weight:500;opacity:.85">${practiced}节</div>`;
      cell.onclick = () => {
        const vis = getVisibleIndices();
        const firstIdx = vis.find((i) => VERSES[i][0] === ch) ?? VERSES.findIndex((r) => r[0] === ch);
        if (firstIdx >= 0) {
          switchTab('practice');
          gotoVerse(firstIdx);
        }
      };
      map.appendChild(cell);
    }
  }

  // ---------- Dialogs ----------
  function openVerseListDialog(savedOnly = false) {
    const dlg = $('listDialog');
    const body = $('listDialogBody');
    body.replaceChildren();
    const curChap = VERSES[state.cur][0];
    $('listDialogTitle').textContent = savedOnly ? `我的收藏经文（${state.stars.length}）` : `约翰福音 · 第 ${curChap} 章`;

    const list = savedOnly
      ? state.stars
      : VERSES.map((r, i) => (r[0] === curChap ? i : -1)).filter((i) => i >= 0);

    if (!list.length) {
      body.innerHTML = '<p style="color:var(--ink-muted);text-align:center;padding:24px 0">还没有收藏经文，在精读页点「＋ 收藏复习」即可加入。</p>';
    } else {
      list.forEach((idx) => {
        const r = VERSES[idx];
        const key = `${r[0]}:${r[1]}`;
        const hasEsv = Boolean(r[4] || state.customEsv[key]);
        const sc = state.scores[key];
        const btn = document.createElement('button');
        btn.className = 'verse-list-btn' + (idx === state.cur ? ' active' : '');
        btn.innerHTML = `
          <span class="vnum">${savedOnly ? key : r[1]}</span>
          <span>${r[2]}</span>
          ${sc ? `<span class="vflag" style="background:var(--ok-bg);color:var(--ok)">${sc.best}分</span>` : (hasEsv ? '<span class="vflag">精练</span>' : '')}
        `;
        btn.onclick = () => {
          dlg.close();
          if (!hasEsv && state.scope === 'curated') {
            state.scope = 'all';
            updateScopeToggle();
          }
          switchTab('practice');
          gotoVerse(idx);
        };
        body.appendChild(btn);
      });
    }
    if (dlg.showModal) dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function openSettingsDialog() {
    const dlg = $('settingsDialog');
    const radios = dlg.querySelectorAll('input[name="engineMode"]');
    radios.forEach((r) => { r.checked = r.value === (state.settings.engineMode || 'auto'); });
    $('soeProxyUrl').value = state.settings.soeProxyUrl || DEFAULT_SOE_PROXY_URL || '';
    $('soeAccessCode').value = state.settings.soeAccessCode || '';
    $('soeTestMsg').textContent = '';
    $('azureKey').value = state.settings.azureKey || '';
    $('azureRegion').value = state.settings.azureRegion || 'eastasia';
    $('slowRate').value = String(state.settings.slowRate || 0.75);
    $('azureTestMsg').textContent = '';
    if (dlg.showModal) dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  // ---------- Tab & Scope Switching ----------
  function switchTab(tab) {
    activeTab = tab;
    ['practice', 'plan', 'vocab', 'progress'].forEach((t) => {
      const cap = t[0].toUpperCase() + t.slice(1);
      $('tab' + cap).setAttribute('aria-selected', String(t === tab));
      $('view' + cap).hidden = t !== tab;
    });
    if (tab === 'plan') renderPlanView();
    if (tab === 'vocab') renderVocabView();
    if (tab === 'progress') renderProgressView();
  }

  function updateScopeToggle() {
    $('scopeCurated').setAttribute('aria-pressed', String(state.scope === 'curated'));
    $('scopeAll').setAttribute('aria-pressed', String(state.scope === 'all'));
  }

  // ---------- Event Bindings ----------
  function bindEvents() {
    // Tabs
    ['tabPractice', 'tabPlan', 'tabVocab', 'tabProgress'].forEach((id) => {
      $(id).onclick = () => switchTab($(id).dataset.tab);
    });

    // Scope Toggle
    $('scopeCurated').onclick = () => {
      state.scope = 'curated';
      updateScopeToggle();
      const vis = getVisibleIndices();
      if (!vis.includes(state.cur) && vis.length) gotoVerse(vis[0]);
      else { saveState(); populateSelectors(); }
      showToast(`已切换为「精练篇」（${vis.length} 节精选逐词纠音）`);
    };
    $('scopeAll').onclick = () => {
      state.scope = 'all';
      updateScopeToggle();
      saveState();
      populateSelectors();
      showToast('已切换为「约翰福音全 21 章」（878 节）');
    };

    // Chapter & Verse Selects
    $('selChapter').onchange = () => {
      const ch = Number($('selChapter').value);
      const vis = getVisibleIndices();
      const target = vis.find((i) => VERSES[i][0] === ch);
      if (target !== undefined) gotoVerse(target);
    };
    $('selVerse').onchange = () => gotoVerse(Number($('selVerse').value));
    $('btnChapterList').onclick = () => openVerseListDialog(false);
    $('btnSaved').onclick = () => openVerseListDialog(true);
    $('btnCloseList').onclick = () => $('listDialog').close();

    // Prev / Next / Star
    $('btnPrev').onclick = () => {
      const vis = getVisibleIndices();
      const pos = vis.indexOf(state.cur);
      if (pos > 0) gotoVerse(vis[pos - 1]);
    };
    $('btnNext').onclick = () => {
      const vis = getVisibleIndices();
      const pos = vis.indexOf(state.cur);
      if (pos >= 0 && pos < vis.length - 1) gotoVerse(vis[pos + 1]);
    };
    $('btnStar').onclick = () => {
      if (state.stars.includes(state.cur)) state.stars = state.stars.filter((x) => x !== state.cur);
      else state.stars.push(state.cur);
      saveState();
      updateStarButton();
    };

    // Prosody & Recall Hide
    $('btnProsody').onclick = () => {
      state.showProsody = !state.showProsody;
      $('btnProsody').setAttribute('aria-pressed', String(state.showProsody));
      saveState();
      renderEsvWords(lastEval);
    };
    $('btnHideEn').onclick = () => {
      hideEnglish = !hideEnglish;
      $('btnHideEn').setAttribute('aria-pressed', String(hideEnglish));
      $('btnHideEn').textContent = hideEnglish ? '显示英文' : '遮住英文';
      const hasEsv = Boolean(getVerseEsvText(state.cur));
      $('esvInteractiveWrap').hidden = hideEnglish || !hasEsv;
      $('esvEmbedWrap').hidden = hideEnglish || hasEsv;
      $('esvCover').hidden = !hideEnglish;
      renderClauseBar();
    };

    // Custom ESV text import for non-curated verses
    $('btnSaveCustom').onclick = () => {
      const txt = $('customEsvInput').value.trim().replace(/\s+/g, ' ');
      if (txt.length < 4) {
        showToast('请先粘贴本节英文文本');
        return;
      }
      state.customEsv[getVerseKey(state.cur)] = txt;
      saveState();
      showToast('已解锁本节逐词纠音！');
      gotoVerse(state.cur);
    };
    $('btnEditCustom').onclick = () => {
      const key = getVerseKey(state.cur);
      $('esvInteractiveWrap').hidden = true;
      $('esvEmbedWrap').hidden = false;
      $('esvFrame').src = esvEmbedUrl(VERSES[state.cur][0], VERSES[state.cur][1]);
      $('customEsvInput').value = state.customEsv[key] || '';
      $('btnClearCustom').hidden = false;
    };
    $('btnClearCustom').onclick = () => {
      delete state.customEsv[getVerseKey(state.cur)];
      saveState();
      gotoVerse(state.cur);
    };

    // ESV Audio Player
    $('btnPlayEsv').onclick = () => {
      if (esvAudio || (window.speechSynthesis && window.speechSynthesis.speaking)) {
        stopAllAudio();
        $('audioStatus').textContent = '已停止播放';
      } else {
        playEsvNative(false);
      }
    };
    $('btnPlayContext').onclick = () => {
      if (esvAudio) {
        stopAllAudio();
      } else {
        playEsvNative(true);
      }
    };
    $('btnSlow').onclick = () => {
      slowMode = !slowMode;
      $('btnSlow').setAttribute('aria-pressed', String(slowMode));
      $('btnSlow').textContent = slowMode ? `慢速 ${state.settings.slowRate}× ✓` : `慢速 ${state.settings.slowRate}×`;
      if (esvAudio) esvAudio.playbackRate = slowMode ? state.settings.slowRate : 1;
    };
    $('btnRepeat3').onclick = () => {
      repeat3Mode = !repeat3Mode;
      $('btnRepeat3').setAttribute('aria-pressed', String(repeat3Mode));
      $('btnRepeat3').textContent = repeat3Mode ? '跟读 3 遍 ✓' : '跟读 3 遍';
    };
    $('btnSpeakTts').onclick = () => {
      const txt = getActiveTargetText();
      if (!txt) {
        showToast('本节暂未导入英文文本，请先听 ESV 原声或导入英文');
        return;
      }
      stopAllAudio();
      speakEnglish(txt, slowMode ? state.settings.slowRate : 0.9);
      $('audioStatus').textContent = '正在用设备英文语音朗读本节…';
    };

    // Recording Console
    $('btnRecord').onclick = () => {
      if (isRecording) stopRecording(false);
      else startRecording(false);
    };
    $('btnRecordLocal').onclick = () => {
      if (isRecording) stopRecording(false);
      else startRecording(true);
    };

    // A/B Comparison Playback
    $('btnAbNative').onclick = () => playEsvNative(false);
    const playMine = (rate) => {
      if (!myRecordingUrl) return;
      stopAllAudio();
      myAudio = new Audio(myRecordingUrl);
      myAudio.preservesPitch = true;
      myAudio.playbackRate = rate;
      $('btnAbMine').textContent = '■ 停止我的录音';
      myAudio.onended = () => { $('btnAbMine').textContent = '▶ 听我的录音'; myAudio = null; };
      myAudio.play().catch(() => {});
    };
    $('btnAbMine').onclick = () => {
      if (myAudio) { stopAllAudio(); return; }
      playMine(1);
    };
    $('btnAbMineSlow').onclick = () => playMine(state.settings.slowRate || 0.75);

    // Drill Mistakes Queue
    $('btnDrillMistakes').onclick = () => {
      if (!drillQueue.length) return;
      const next = drillQueue.shift();
      drillQueue.push(next);
      openWordCoach(next.clean, next);
      showToast(`开始精练错词：${next.word}（点「单读此词纠音」攻克）`);
    };

    // Word Coach Controls
    $('wcClose').onclick = () => {
      stopWordTest();
      selectedWordClean = '';
      $('wordCoach').hidden = true;
      if (getActiveTargetText()) renderEsvWords(lastEval);
    };
    $('wcPlay').onclick = () => speakEnglish($('wcTerm').textContent, 0.88);
    $('wcSlow').onclick = () => speakEnglish($('wcTerm').textContent, 0.6);
    $('wcSpeakTip').onclick = () => {
      speakCoachSequence([{ word: $('wcTerm').textContent, tip: $('wcTip').textContent, evalWord: selectedEvalWord }], $('wcSpeakTip'), '🔊 听讲解');
    };
    $('wcTest').onclick = () => runSingleWordCheck($('wcTerm').textContent, $('wcTestStatus'));
    $('wcAddMistake').onclick = () => {
      const w = $('wcTerm').textContent;
      addWordToMistakes(w);
      $('wcAddMistake').textContent = '✓ 已在错词本';
      showToast(`已将 ${w} 加入错词本`);
    };

    // Quick Word Search
    $('btnToggleSearch').onclick = () => {
      $('lookupForm').hidden = !$('lookupForm').hidden;
      if (!$('lookupForm').hidden) $('lookupInput').focus();
    };
    $('lookupForm').onsubmit = (ev) => {
      ev.preventDefault();
      const w = Speech.cleanWord($('lookupInput').value);
      if (!w) { showToast('请输入一个英文单词'); return; }
      openWordCoach(w, null);
    };

    // Vocab Sub-Tabs
    $('subMistakes').onclick = () => { vocabSub = 'mistakes'; renderVocabView(); };
    $('subProper').onclick = () => { vocabSub = 'proper'; renderVocabView(); };

    // Settings Dialog
    $('btnSettings').onclick = openSettingsDialog;
    $('btnEngineQuick').onclick = openSettingsDialog;
    $('btnCloseSettings').onclick = () => $('settingsDialog').close();
    $('btnTestSoe').onclick = async () => {
      const url = $('soeProxyUrl').value.trim();
      const code = $('soeAccessCode').value.trim();
      $('soeTestMsg').style.color = 'var(--ink-soft)';
      $('soeTestMsg').textContent = '正在测试腾讯云智聆云函数连通性…';
      const res = await Speech.testTencentSoeConnection(url, code);
      $('soeTestMsg').style.color = res.ok ? 'var(--ok)' : 'var(--err)';
      $('soeTestMsg').textContent = res.message;
    };
    $('btnTestAzure').onclick = async () => {
      const key = $('azureKey').value.trim();
      const region = $('azureRegion').value;
      $('azureTestMsg').style.color = 'var(--ink-soft)';
      $('azureTestMsg').textContent = '正在直连测试微软 Azure 语音服务…';
      const res = await Speech.testAzureConnection(key, region);
      $('azureTestMsg').style.color = res.ok ? 'var(--ok)' : 'var(--err)';
      $('azureTestMsg').textContent = res.message;
    };
    $('btnSaveSettings').onclick = () => {
      const checked = $('settingsDialog').querySelector('input[name="engineMode"]:checked');
      state.settings.engineMode = checked ? checked.value : 'auto';
      state.settings.soeProxyUrl = $('soeProxyUrl').value.trim();
      state.settings.soeAccessCode = $('soeAccessCode').value.trim();
      state.settings.azureKey = $('azureKey').value.trim();
      state.settings.azureRegion = $('azureRegion').value;
      state.settings.slowRate = Number($('slowRate').value) || 0.75;
      saveState();
      updateEngineBadges();
      $('btnSlow').textContent = slowMode ? `慢速 ${state.settings.slowRate}× ✓` : `慢速 ${state.settings.slowRate}×`;
      $('settingsDialog').close();
      showToast('引擎设置已保存');
    };

    // Data Export / Reset
    $('btnExportData').onclick = () => {
      const copy = JSON.parse(JSON.stringify(state));
      copy.settings.azureKey = ''; // never leak secret key in export
      copy.settings.soeAccessCode = '';
      const blob = new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gracevoice-john-progress-${todayStr()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    $('btnResetData').onclick = () => {
      if (!confirm('确定清空所有练习记录、评分与错词本吗？（引擎设置会保留）')) return;
      const keepSettings = state.settings;
      state = JSON.parse(JSON.stringify(defaultState));
      state.settings = keepSettings;
      saveState();
      updateMistakeBadge();
      gotoVerse(0);
      renderProgressView();
      showToast('已清空练习进度');
    };

    window.addEventListener('keydown', (ev) => {
      const tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ($('listDialog').open || $('settingsDialog').open) return;
      if (activeTab !== 'practice') return;
      if (ev.key === 'ArrowLeft' && !$('btnPrev').disabled) $('btnPrev').click();
      else if (ev.key === 'ArrowRight' && !$('btnNext').disabled) $('btnNext').click();
    });

    window.addEventListener('pagehide', () => {
      stopAllAudio();
      if (isRecording) stopRecording(true);
    });
  }

  // ---------- Boot ----------
  function init() {
    if (!VERSES.length) {
      $('zhText').textContent = '经文数据加载失败，请刷新页面重试。';
      return;
    }
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    // Pre-warm browser voice list
    try { if (window.speechSynthesis) window.speechSynthesis.getVoices(); } catch {}

    $('btnProsody').setAttribute('aria-pressed', String(state.showProsody));
    $('btnSlow').textContent = `慢速 ${state.settings.slowRate}×`;
    updateScopeToggle();
    updateMistakeBadge();
    bindEvents();

    // Ensure initial verse is visible in current scope
    const vis = getVisibleIndices();
    if (!VERSES[state.cur] || !vis.includes(state.cur)) {
      state.cur = vis[0] || 0;
    }
    gotoVerse(state.cur);
  }

  init();
})();
