/* GraceVoice Local AI Speech Recognition Worker (Moonshine-Tiny ONNX, 100% same-origin, China-proof) */
let pipelineFn = null;
let transcriber = null;
let loadingPromise = null;

async function ensureModel() {
  if (transcriber) return transcriber;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const baseHref = self.location.href;
    const libUrl = new URL('./lib/transformers.min.js', baseHref).href;
    const wasmDir = new URL('./lib/', baseHref).href;
    const modelsDir = new URL('./models/', baseHref).href;

    self.postMessage({ type: 'progress', pct: 5, text: '正在加载本地 AI 语音引擎…' });
    const mod = await import(libUrl);
    const { pipeline, env } = mod;

    env.allowLocalModels = false;
    env.allowRemoteModels = true;
    env.remoteHost = modelsDir;
    env.remotePathTemplate = '{model}/';
    env.useBrowserCache = true;
    if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
      env.backends.onnx.wasm.wasmPaths = wasmDir;
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.proxy = false;
    }

    const fileLoaded = {};
    const TOTAL_EXPECTED_BYTES = 32100000; // ~30.6 MB total across Moonshine-Tiny q8 files
    let maxPct = 6;
    pipelineFn = pipeline;
    transcriber = await pipeline('automatic-speech-recognition', 'moonshine-tiny', {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (info) => {
        if (!info) return;
        if (info.status === 'progress' && info.file) {
          fileLoaded[info.file] = Math.max(fileLoaded[info.file] || 0, info.loaded || 0);
          let loaded = 0;
          Object.values(fileLoaded).forEach((v) => { loaded += v; });
          const pct = Math.min(98, Math.max(maxPct, Math.round((loaded / TOTAL_EXPECTED_BYTES) * 100)));
          if (pct > maxPct) {
            maxPct = pct;
            self.postMessage({
              type: 'progress',
              pct,
              text: `首次下载本地 AI 语音模型 ${pct}%（约 30MB，完成后永久缓存离线秒用）`
            });
          }
        } else if (info.status === 'done' && maxPct >= 95) {
          self.postMessage({ type: 'progress', pct: 99, text: '正在初始化本地 AI 语音引擎…' });
        }
      }
    });
    self.postMessage({ type: 'ready' });
    return transcriber;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    loadingPromise = null;
    throw err;
  }
}

self.onmessage = async (ev) => {
  const msg = ev.data || {};
  if (msg.type === 'preload') {
    try {
      await ensureModel();
    } catch (err) {
      self.postMessage({ type: 'error', id: msg.id || 0, message: err && err.message ? err.message : String(err) });
    }
    return;
  }

  if (msg.type === 'transcribe') {
    const { id, audio } = msg;
    try {
      const asr = await ensureModel();
      self.postMessage({ type: 'status', id, text: '本地 AI 正在听辨并分析你的每个单词发音…' });
      let floatAudio = audio instanceof Float32Array ? audio : new Float32Array(audio);
      // Cap at 28s per chunk to stay fast and safe on mobile RAM
      const MAX_SAMPLES = 16000 * 28;
      if (floatAudio.length > MAX_SAMPLES) {
        floatAudio = floatAudio.subarray(0, MAX_SAMPLES);
      }
      const out = await asr(floatAudio, { max_new_tokens: 192 });
      const text = (out && out.text ? out.text : '').trim();
      self.postMessage({ type: 'result', id, text });
    } catch (err) {
      self.postMessage({ type: 'error', id, message: err && err.message ? err.message : String(err) });
    }
  }
};
