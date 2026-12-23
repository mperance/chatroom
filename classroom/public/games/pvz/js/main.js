// Bootstrap & Fixed-Cap Animation Loop for Tri-Realm Day-Night Siege
(function () {
  let ui = null;

  const engine = new window.TriRealmEngine({
    banner: (payload) => ui && ui.showBanner(payload),
    readyBanner: () => ui && ui.showReadySetPlant(),
    toast: (msg) => ui && ui.showToast(msg),
    pauseChange: (paused) => ui && ui.onPauseChange(paused),
    gameOver: (info) => ui && ui.onGameOver(info),
    decksUpdated: () => ui && ui.buildSeedSlots(),
    teacherLock: (locked) => ui && ui.onTeacherLock(locked),
    profileUpdated: (cloud) => ui && ui.onProfileUpdated(cloud),
  });

  ui = new window.TriRealmUI(engine);

  // Expose cleanly for debug/verification in console
  window.__PVZ__ = { engine, ui };

  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    engine.update(dt);
    ui.render(dt);

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
