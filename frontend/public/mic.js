// Runs beside the page: turns the microphone into 16-bit samples, 16,000 a second, in pieces of 80 ms
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.out = new Int16Array(1280); this.n = 0; this.sum = 0; this.count = 0; this.at = 0 }
  process([[sound]]) {
    for (const x of sound ?? []) {
      this.sum += x; this.count++; this.at += 16000 / sampleRate
      if (this.at < 1) continue
      this.at -= 1
      this.out[this.n++] = Math.max(-1, Math.min(1, this.sum / this.count)) * 32767
      this.sum = this.count = 0
      if (this.n === this.out.length) { this.port.postMessage(this.out.buffer.slice(0)); this.n = 0 }
    }
    return true
  }
}
registerProcessor('mic', Mic)
