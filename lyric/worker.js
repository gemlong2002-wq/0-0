// 辨識引擎：在使用者自己的電腦上跑 Whisper，聲音不會上傳
import { pipeline, env, Tensor } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

env.allowLocalModels = false;

const MODELS = {
  // fp16 比 q4 快 3 倍以上也更準（2026-12-25 在 Boss 的 Mac 實測）；顯示晶片不支援時才用 q4
  turbo: { id: 'onnx-community/whisper-large-v3-turbo', device: 'webgpu', dtype: { encoder_model: 'fp16', decoder_model_merged: 'fp16' } },
  turboQ4: { id: 'onnx-community/whisper-large-v3-turbo', device: 'webgpu', dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' } },
  small: { id: 'onnx-community/whisper-small', device: 'wasm', dtype: 'q8' },
  base: { id: 'onnx-community/whisper-base', device: 'wasm', dtype: 'q8' },
};

let asr = null, loaded = null;

async function load(key) {
  if (loaded === key) return;
  if (asr) { await asr.dispose(); asr = null; loaded = null; }
  let m = MODELS[key];
  if (key === 'turbo' && !(await navigator.gpu?.requestAdapter())?.features.has('shader-f16')) m = MODELS.turboQ4;
  const files = {};
  asr = await pipeline('automatic-speech-recognition', m.id, {
    device: m.device,
    dtype: m.dtype,
    progress_callback: p => {
      if (p.status !== 'progress' || !p.total) return;
      files[p.file] = [p.loaded, p.total];
      const v = Object.values(files);
      postMessage({ type: 'progress', got: v.reduce((n, x) => n + x[0], 0), total: v.reduce((n, x) => n + x[1], 0) });
    },
  });
  loaded = key;
}

// 套件沒有自動判斷語言，這裡直接問模型「第一個字最可能是哪國話」
const LANGS = { en: 'english', zh: 'chinese', yue: 'chinese', ja: 'japanese', ko: 'korean' };
async function detect(audio) {
  try {
    const inputs = await asr.processor(audio);
    const { logits } = await asr.model({ ...inputs, decoder_input_ids: new Tensor('int64', BigInt64Array.from([50258n]), [1, 1]) });
    const ids = asr.model.generation_config.lang_to_id;
    let best = 'en', top = -Infinity;
    for (const l of Object.keys(LANGS)) {
      const v = Number(logits.data[ids[`<|${l}|>`]]);
      if (v > top) { top = v; best = l; }
    }
    return LANGS[best];
  } catch (e) { console.warn('語言判斷失敗', e); return null; }
}

let chain = Promise.resolve();
onmessage = ({ data }) => {
  chain = chain.then(async () => {
    try {
      if (data.type === 'load') {
        await load(data.model);
        postMessage({ type: 'ready', id: data.id });
      } else if (data.type === 'detect') {
        postMessage({ type: 'result', id: data.id, language: await detect(data.audio) });
      } else {
        const opt = { return_timestamps: true, task: 'transcribe' };
        if (data.language) opt.language = data.language;
        const out = await asr(data.audio, opt);
        postMessage({ type: 'result', id: data.id, chunks: out.chunks || [{ timestamp: [0, null], text: out.text }] });
      }
    } catch (e) {
      postMessage({ type: 'error', id: data.id, message: String(e?.message || e) });
    }
  });
};
