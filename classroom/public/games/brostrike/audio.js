"use strict";
/* Procedural retro arcade WebAudio SFX for BROSTRIKE (武装突击队). */
(() => {
    "use strict";
    class BroAudioImpl {
        constructor() {
            this.ctx = null;
            this.noiseBuf = null;
            this.active = true;
            this.muted = typeof localStorage !== "undefined" && localStorage.getItem("brostrike_muted") === "true";
            if (typeof window !== "undefined") {
                const unlock = () => this.ensure();
                ["pointerdown", "keydown", "touchstart"].forEach((ev) => {
                    window.addEventListener(ev, unlock, { passive: true, once: true });
                });
            }
        }
        ensure() {
            if (typeof window === "undefined")
                return null;
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC)
                return null;
            if (!this.ctx) {
                this.ctx = new AC();
                this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.6, this.ctx.sampleRate);
                const data = this.noiseBuf.getChannelData(0);
                for (let i = 0; i < data.length; i++)
                    data[i] = Math.random() * 2 - 1;
            }
            if (this.ctx.state === "suspended")
                this.ctx.resume().catch(() => { });
            return this.ctx;
        }
        toggleMute() {
            this.muted = !this.muted;
            if (typeof localStorage !== "undefined") {
                localStorage.setItem("brostrike_muted", String(this.muted));
            }
            return this.muted;
        }
        playNoise(dur, vol, filterFreq, filterType = "lowpass", endFreq = 80) {
            if (this.muted || !this.active)
                return;
            const ctx = this.ensure();
            if (!ctx || !this.noiseBuf)
                return;
            const t = ctx.currentTime;
            const src = ctx.createBufferSource();
            src.buffer = this.noiseBuf;
            const filter = ctx.createBiquadFilter();
            filter.type = filterType;
            filter.frequency.setValueAtTime(filterFreq, t);
            filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(vol, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            src.start(t);
            src.stop(t + dur + 0.02);
        }
        playTone(type, f0, f1, dur, vol, delay = 0) {
            if (this.muted || !this.active)
                return;
            const ctx = this.ensure();
            if (!ctx)
                return;
            const t = ctx.currentTime + delay;
            const osc = ctx.createOscillator();
            osc.type = type;
            osc.frequency.setValueAtTime(f0, t);
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(vol, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + dur + 0.02);
        }
        play(name) {
            if (this.muted || !this.active)
                return;
            switch (name) {
                case "hmg":
                    this.playNoise(0.075, 0.14, 1400, "bandpass", 280);
                    this.playTone("sawtooth", 190, 62, 0.06, 0.08);
                    break;
                case "shotgun":
                    this.playNoise(0.18, 0.24, 1200, "lowpass", 140);
                    this.playTone("square", 140, 40, 0.14, 0.12);
                    break;
                case "rpg":
                    this.playNoise(0.28, 0.18, 900, "bandpass", 220);
                    this.playTone("triangle", 260, 75, 0.25, 0.12);
                    break;
                case "flame":
                    this.playNoise(0.16, 0.11, 680, "bandpass", 320);
                    break;
                case "ignite":
                    this.playNoise(0.11, 0.09, 2400, "highpass", 1100);
                    this.playTone("triangle", 620, 920, 0.07, 0.04);
                    break;
                case "boulder_rumble":
                    this.playNoise(0.16, 0.14, 240, "lowpass", 90);
                    break;
                case "boulder_crush":
                    this.playNoise(0.18, 0.22, 380, "lowpass", 70);
                    this.playTone("triangle", 115, 36, 0.14, 0.16);
                    break;
                case "boulder_land":
                    this.playNoise(0.22, 0.24, 280, "lowpass", 55);
                    this.playTone("sine", 95, 28, 0.2, 0.2);
                    break;
                case "boom":
                    this.playNoise(0.36, 0.28, 520, "lowpass", 55);
                    this.playTone("sine", 110, 28, 0.34, 0.24);
                    break;
                case "big_boom":
                    this.playNoise(0.55, 0.34, 460, "lowpass", 42);
                    this.playTone("sawtooth", 88, 22, 0.52, 0.2);
                    this.playTone("sine", 130, 26, 0.48, 0.26);
                    break;
                case "slash":
                    this.playNoise(0.09, 0.12, 2600, "highpass", 800);
                    this.playTone("triangle", 640, 180, 0.08, 0.08);
                    break;
                case "jump":
                    this.playTone("square", 190, 410, 0.09, 0.06);
                    break;
                case "throw":
                    this.playTone("triangle", 320, 560, 0.08, 0.06);
                    break;
                case "hurt":
                    this.playNoise(0.12, 0.18, 600, "lowpass", 120);
                    this.playTone("sawtooth", 240, 70, 0.16, 0.14);
                    break;
                case "enemy_die":
                    this.playTone("square", 280, 90, 0.12, 0.07);
                    this.playNoise(0.08, 0.09, 900, "lowpass", 180);
                    break;
                case "ricochet":
                    this.playTone("sine", 1450, 620, 0.07, 0.07);
                    break;
                case "pickup":
                    this.playTone("square", 523, 659, 0.08, 0.07, 0);
                    this.playTone("square", 784, 1046, 0.12, 0.07, 0.06);
                    break;
                case "rescue":
                    this.playTone("square", 523, 523, 0.08, 0.09, 0);
                    this.playTone("square", 659, 659, 0.08, 0.09, 0.08);
                    this.playTone("square", 784, 784, 0.08, 0.09, 0.16);
                    this.playTone("square", 1046, 1046, 0.22, 0.1, 0.24);
                    break;
                case "checkpoint":
                    this.playTone("triangle", 440, 440, 0.09, 0.09, 0);
                    this.playTone("triangle", 554, 554, 0.09, 0.09, 0.09);
                    this.playTone("triangle", 659, 659, 0.2, 0.1, 0.18);
                    break;
                case "boss_alert":
                    this.playTone("sawtooth", 220, 165, 0.2, 0.12, 0);
                    this.playTone("sawtooth", 220, 165, 0.2, 0.12, 0.24);
                    this.playTone("sawtooth", 260, 190, 0.3, 0.14, 0.48);
                    break;
                case "chopper":
                    for (let i = 0; i < 4; i++) {
                        this.playTone("triangle", 76, 52, 0.09, 0.07, i * 0.11);
                    }
                    this.playNoise(0.45, 0.10, 420, "lowpass", 180);
                    break;
                case "victory":
                    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => {
                        this.playTone("square", f, f * 1.01, i === 5 ? 0.36 : 0.12, 0.09, i * 0.11);
                    });
                    break;
                default:
                    break;
            }
        }
    }
    if (typeof window !== "undefined") {
        window.BroAudio = new BroAudioImpl();
    }
})();
