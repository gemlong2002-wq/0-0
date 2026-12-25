// 把聲音切成小塊送回主程式（單聲道）
registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1600); this.n = 0; }
  process([input]) {
    if (!input.length) return true;
    const c = input.length;
    for (let i = 0; i < input[0].length; i++) {
      let s = 0;
      for (let k = 0; k < c; k++) s += input[k][i];
      this.buf[this.n++] = s / c;
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
});
