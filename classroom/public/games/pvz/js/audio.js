// Audio manager for Tri-Realm Day-Night Siege (supports classroom force-mute & live lock silence)
(function (global) {
  const BGM_MAP = {
    menu: 'assets/audio/bgm/ChooseYourSeeds.mp3',
    lawn_day: 'assets/audio/bgm/Grasswalk.mp3',
    lawn_night: 'assets/audio/bgm/Moongrains.mp3',
    pool_day: 'assets/audio/bgm/WateryGraves.mp3',
    pool_night: 'assets/audio/bgm/RigorMormist.mp3',
    roof_day: 'assets/audio/bgm/GrazeTheRoof2.mp3',
    roof_night: 'assets/audio/bgm/GrazeTheRoof2.mp3',
  };

  class SoundManager {
    constructor() {
      this.muted = false;
      this.forceMuted = false;
      this.bgmVolume = 0.42;
      this.sfxVolume = 0.65;
      this.currentBgmKey = null;
      this.bgmAudio = null;
      this.lastPlayTime = {};
      this.unlocked = false;
    }

    isEffectivelyMuted() {
      return this.muted || this.forceMuted;
    }

    unlock() {
      if (this.unlocked) return;
      this.unlocked = true;
      if (this.bgmAudio && this.bgmAudio.paused && !this.isEffectivelyMuted()) {
        this.bgmAudio.muted = false;
        this.bgmAudio.play().catch(() => {});
      }
    }

    setForceMuted(flag) {
      this.forceMuted = !!flag;
      const effMuted = this.isEffectivelyMuted();
      if (this.bgmAudio) {
        this.bgmAudio.muted = effMuted;
        if (effMuted) {
          try { this.bgmAudio.pause(); } catch (e) {}
        } else if (this.unlocked && this.currentBgmKey && this.bgmAudio.paused) {
          this.bgmAudio.play().catch(() => {});
        }
      }
    }

    setMuted(flag) {
      this.muted = !!flag;
      const effMuted = this.isEffectivelyMuted();
      if (this.bgmAudio) {
        this.bgmAudio.muted = effMuted;
        if (effMuted) {
          try { this.bgmAudio.pause(); } catch (e) {}
        } else if (this.unlocked && this.currentBgmKey && this.bgmAudio.paused) {
          this.bgmAudio.play().catch(() => {});
        }
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    playBGM(key) {
      if (!BGM_MAP[key]) return;
      const effMuted = this.isEffectivelyMuted();
      if (this.currentBgmKey === key && this.bgmAudio) {
        this.bgmAudio.muted = effMuted;
        if (!effMuted && this.bgmAudio.paused) {
          this.bgmAudio.play().catch(() => {});
        }
        return;
      }
      this.currentBgmKey = key;
      if (this.bgmAudio) {
        try {
          this.bgmAudio.pause();
          this.bgmAudio.currentTime = 0;
        } catch (e) {}
      }
      const audio = new Audio(BGM_MAP[key]);
      audio.loop = true;
      audio.volume = this.bgmVolume;
      audio.muted = effMuted;
      this.bgmAudio = audio;
      if (!effMuted) {
        audio.play().catch(() => {});
      }
    }

    stopBGM() {
      if (this.bgmAudio) {
        try {
          this.bgmAudio.pause();
        } catch (e) {}
      }
      this.currentBgmKey = null;
    }

    syncSceneBGM(mapId, isNight) {
      const key = `${mapId}_${isNight ? 'night' : 'day'}`;
      this.playBGM(key);
    }

    playSFX(name, minIntervalMs = 55, volumeScale = 1) {
      if (this.isEffectivelyMuted()) return;
      const now = performance.now();
      if (minIntervalMs > 0 && this.lastPlayTime[name] && now - this.lastPlayTime[name] < minIntervalMs) {
        return;
      }
      this.lastPlayTime[name] = now;
      const audio = new Audio(`assets/audio/sfx/${name}.ogg`);
      audio.volume = Math.max(0, Math.min(1, this.sfxVolume * volumeScale));
      audio.play().catch(() => {});
    }

    playRandomSFX(names, minIntervalMs = 60, volumeScale = 1) {
      const pick = names[Math.floor(Math.random() * names.length)];
      this.playSFX(pick, minIntervalMs, volumeScale);
    }
  }

  global.PVZAudio = new SoundManager();
})(window);
