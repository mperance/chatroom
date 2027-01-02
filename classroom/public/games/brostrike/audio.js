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
                case "pin_pull":
                    this.playTone("square", 980, 1420, 0.055, 0.055);
                    break;
                case "grenade_bounce":
                    this.playTone("triangle", 520, 290, 0.045, 0.05);
                    break;
                case "crate_smash":
                    this.playNoise(0.11, 0.16, 860, "bandpass", 180);
                    this.playTone("square", 170, 68, 0.09, 0.1);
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
                case "fear_scream":
                    this.playTone("square", 680, 980, 0.06, 0.045, 0);
                    this.playTone("sawtooth", 860, 410, 0.14, 0.045, 0.06);
                    break;
                case "lock_on":
                    this.playTone("square", 1120, 1480, 0.045, 0.04, 0);
                    break;
                case "minigun_spin":
                    this.playTone("sawtooth", 70, 190, 0.14, 0.07);
                    this.playNoise(0.12, 0.06, 900, "bandpass", 1800);
                    break;
                case "minigun":
                    this.playNoise(0.055, 0.16, 1750, "bandpass", 360);
                    this.playTone("sawtooth", 215, 58, 0.048, 0.1);
                    break;
                case "t800_transform":
                    this.playTone("sawtooth", 140, 42, 0.45, 0.2);
                    this.playTone("square", 660, 220, 0.16, 0.08, 0.05);
                    this.playTone("triangle", 880, 110, 0.3, 0.12, 0.14);
                    this.playNoise(0.32, 0.2, 700, "bandpass", 140);
                    break;
                case "robocop_charge":
                    this.playTone("sine", 340, 720, 0.18, 0.055);
                    this.playTone("triangle", 170, 360, 0.18, 0.04);
                    break;
                case "robocop_burst":
                    this.playNoise(0.05, 0.12, 2200, "bandpass", 600);
                    this.playTone("square", 280, 95, 0.045, 0.08);
                    break;
                case "robocop_ap":
                    this.playNoise(0.08, 0.18, 2800, "bandpass", 420);
                    this.playTone("sawtooth", 420, 88, 0.07, 0.12);
                    break;
                case "wick_shot":
                    this.playNoise(0.045, 0.14, 1900, "bandpass", 450);
                    this.playTone("triangle", 340, 90, 0.045, 0.08);
                    break;
                case "wick_exec":
                    this.playNoise(0.16, 0.28, 1600, "lowpass", 110);
                    this.playTone("sawtooth", 240, 36, 0.15, 0.18);
                    this.playTone("square", 720, 180, 0.07, 0.08);
                    break;
                case "wick_dash":
                    this.playNoise(0.14, 0.1, 1400, "bandpass", 280);
                    this.playTone("triangle", 260, 120, 0.12, 0.06);
                    break;
                case "whip_crack":
                    this.playNoise(0.04, 0.18, 3600, "highpass", 1200);
                    this.playNoise(0.07, 0.24, 4800, "bandpass", 900);
                    this.playTone("triangle", 980, 140, 0.05, 0.09);
                    break;
                case "revolver_boom":
                    this.playNoise(0.24, 0.3, 1100, "lowpass", 90);
                    this.playTone("sawtooth", 170, 34, 0.22, 0.2);
                    this.playTone("sine", 120, 28, 0.26, 0.2);
                    break;
                case "pickaxe_dig":
                    this.playNoise(0.07, 0.15, 1800, "bandpass", 340);
                    this.playTone("square", 860, 220, 0.06, 0.07);
                    break;
                case "lawgiver_shot":
                    this.playNoise(0.07, 0.15, 2100, "bandpass", 520);
                    this.playTone("square", 360, 110, 0.06, 0.09);
                    break;
                case "rc_launch":
                    this.playNoise(0.24, 0.2, 1200, "bandpass", 240);
                    this.playTone("sawtooth", 180, 520, 0.22, 0.09);
                    this.playTone("square", 980, 1320, 0.05, 0.05, 0.08);
                    break;
                case "rc_boost":
                    this.playNoise(0.28, 0.24, 1800, "bandpass", 220);
                    this.playTone("sawtooth", 240, 680, 0.22, 0.14);
                    break;
                case "taser_zap":
                    this.playNoise(0.09, 0.15, 3800, "highpass", 1400);
                    this.playTone("sawtooth", 920, 280, 0.08, 0.08);
                    this.playTone("square", 1480, 420, 0.05, 0.06, 0.02);
                    break;
                case "grapple_cast":
                    this.playNoise(0.08, 0.1, 2100, "bandpass", 700);
                    this.playTone("triangle", 390, 820, 0.06, 0.06);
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
