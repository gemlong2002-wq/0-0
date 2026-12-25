// 辨識引擎：在使用者自己的電腦上跑 Whisper，聲音不會上傳
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

env.allowLocalModels = false;

const MODELS = {
  turbo: { id: 'onnx-community/whisper-large-v3-turbo', device: 'webgpu', dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' } },
  small: { id: 'onnx-community/whisper-small', device: 'wasm', dtype: 'q8' },
  base: { id: 'onnx-community/whisper-base', device: 'wasm', dtype: 'q8' },
};

let asr = null, loaded = null;

async function load(key) {
  if (loaded === key) return;
  if (asr) { await asr.dispose(); asr = null; loaded = null; }
  const m = MODELS[key];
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

let chain = Promise.resolve();
onmessage = ({ data }) => {
  chain = chain.then(async () => {
    try {
      if (data.type === 'load') {
        await load(data.model);
        postMessage({ type: 'ready', id: data.id });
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
