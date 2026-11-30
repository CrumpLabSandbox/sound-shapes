// Main-thread side of the synth: starts the audio, forwards voice and panel
// settings to the worklet, and exposes the two output channels for drawing.

export class Synth {
  // voiceOuts: how many voices also get their own mono output (outputs 1..n),
  // for pages that place each voice in space themselves.
  constructor({ voiceOuts = 0 } = {}) {
    this.voiceOuts = voiceOuts;
    this.ctx = null;
    this.node = null;
    this.params = {};
    this.table_ = null;
  }

  async start() {
    if (this.node) {
      if (this.ctx.state !== 'running') await this.ctx.resume();
      return;
    }
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await this.ctx.audioWorklet.addModule('js/synth-worklet.js');
    this.node = new AudioWorkletNode(this.ctx, 'shape-synth', {
      numberOfInputs: 0,
      numberOfOutputs: 1 + this.voiceOuts,
      outputChannelCount: [2, ...new Array(this.voiceOuts).fill(1)],
    });
    this.node.connect(this.ctx.destination);
    const split = this.ctx.createChannelSplitter(2);
    this.node.connect(split);
    this.anL = this.ctx.createAnalyser();
    this.anR = this.ctx.createAnalyser();
    this.anL.fftSize = this.anR.fftSize = 2048;
    split.connect(this.anL, 0);
    split.connect(this.anR, 1);
    this.bufL = new Float32Array(2048);
    this.bufR = new Float32Array(2048);
    this.node.port.postMessage({ type: 'params', params: this.params });
    if (this.table_) this.node.port.postMessage(this.table_);
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  setParams(p) {
    Object.assign(this.params, p);
    if (this.node) this.node.port.postMessage({ type: 'params', params: p });
  }

  voice(i, s) {
    if (this.node) this.node.port.postMessage({ type: 'v', i, ...s });
  }

  table(x, y) {
    this.table_ = { type: 'table', x, y };
    if (this.node) this.node.port.postMessage(this.table_);
  }

  allOff() {
    if (!this.node) return;
    this.node.port.postMessage({ type: 'off' });
    for (let i = 0; i < 16; i++) this.voice(i, { shep: false, wt: false });
  }

  scope() {
    if (!this.node) return null;
    this.anL.getFloatTimeDomainData(this.bufL);
    this.anR.getFloatTimeDomainData(this.bufR);
    return [this.bufL, this.bufR];
  }
}
