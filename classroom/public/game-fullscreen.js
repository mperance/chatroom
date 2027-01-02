/* Shared presentation mode for the snake, arena, and drawing game stages. */
(() => {
  "use strict";

  const PRESENTING_CLASS = "game-stage-presenting";
  const ROOT_CLASS = "has-game-presentation";
  const configs = [
    {
      stage: document.getElementById("snake-game-stage"),
      button: document.getElementById("snake-fullscreen-btn"),
      content: () => document.querySelector("#snake-game-stage .snake-canvas-wrapper"),
      canvas: () => document.getElementById("snake-canvas")
    },
    {
      stage: document.getElementById("arena-game-stage"),
      button: document.getElementById("arena-fullscreen-btn"),
      content: () => document.querySelector("#arena-game-stage .arena-playfield"),
      canvas: () => document.getElementById("arena-canvas"),
      ratio: 16 / 9
    },
    {
      stage: document.getElementById("draw-game-stage"),
      button: document.getElementById("draw-fullscreen-btn"),
      content: () => document.querySelector("#draw-game-stage .game-canvas-wrapper"),
      canvas: () => document.getElementById("game-canvas")
    },
    {
      stage: document.getElementById("fps3d-game-stage"),
      button: document.getElementById("fps3d-fullscreen-btn"),
      content: () => document.querySelector("#fps3d-game-stage .fps3d-playfield"),
      canvas: () => document.getElementById("fps3d-canvas"),
      ratio: 16 / 9
    },
    {
      stage: document.getElementById("spire-game-stage"),
      button: document.getElementById("spire-fullscreen-btn"),
      content: () => document.querySelector("#spire-game-stage .spire-playfield"),
      canvas: () => null
    },
    {
      stage: document.getElementById("kd-game-stage"),
      button: document.getElementById("kd-fullscreen-btn"),
      content: () => document.querySelector("#kd-game-stage .spire-playfield"),
      canvas: () => null
    },
    {
      stage: document.getElementById("squire-game-stage"),
      button: document.getElementById("squire-fullscreen-btn"),
      content: () => document.querySelector("#squire-game-stage .spire-playfield"),
      canvas: () => null
    },
    {
      stage: document.getElementById("magepk-game-stage"),
      button: document.getElementById("magepk-fullscreen-btn"),
      content: () => document.querySelector("#magepk-game-stage .spire-playfield"),
      canvas: () => null
    },
    {
      stage: document.getElementById("brostrike-game-stage"),
      button: document.getElementById("brostrike-fullscreen-btn"),
      content: () => document.querySelector("#brostrike-game-stage .spire-playfield"),
      canvas: () => null
    }
  ].filter((config) => config.stage && config.button);

  const state = {
    stage: null,
    mode: "",
    observer: null,
    fitFrame: null,
    requestId: 0,
    savedCanvasStyles: new Map(),
    savedContentStyles: new Map()
  };

  function getConfig(stage) {
    return configs.find((config) => config.stage === stage) || null;
  }

  function isStageOpen(stage) {
    if (!stage || !stage.isConnected) return false;
    return window.getComputedStyle(stage).display !== "none";
  }

  function setButtonState(button, active) {
    if (!button) return;
    const label = button.querySelector(".fullscreen-label");
    const iconUse = button.querySelector("use");
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    button.title = active ? "退出全屏" : "全屏游戏";
    button.setAttribute("aria-label", active ? "退出全屏" : "全屏游戏");
    if (label) label.textContent = active ? "退出" : "全屏";
    if (iconUse) {
      iconUse.setAttribute(
        "href",
        active ? "assets/icons.svg#icon-minimize" : "assets/icons.svg#icon-maximize"
      );
    }
  }

  function syncButtons() {
    configs.forEach((config) => {
      setButtonState(config.button, state.stage === config.stage);
    });
  }

  function getNativeStage() {
    const element = document.fullscreenElement || document.webkitFullscreenElement || null;
    if (!element) return null;
    return configs.find((config) => config.stage === element)?.stage || null;
  }

  function rememberStyles(map, element) {
    if (!element || map.has(element)) return;
    map.set(element, {
      width: element.style.width,
      height: element.style.height,
      maxWidth: element.style.maxWidth,
      maxHeight: element.style.maxHeight
    });
  }

  function restoreStyles(map) {
    map.forEach((styles, element) => {
      element.style.width = styles.width;
      element.style.height = styles.height;
      element.style.maxWidth = styles.maxWidth;
      element.style.maxHeight = styles.maxHeight;
    });
    map.clear();
  }

  function fitCanvasStage(config) {
    const wrapper = config.content();
    const canvas = config.canvas();
    if (!wrapper || !canvas) return;

    const wrapperWidth = wrapper.clientWidth;
    const wrapperHeight = wrapper.clientHeight;
    if (wrapperWidth < 2 || wrapperHeight < 2) return;

    const style = window.getComputedStyle(wrapper);
    const horizontalPadding =
      (Number.parseFloat(style.paddingLeft) || 0) +
      (Number.parseFloat(style.paddingRight) || 0);
    const verticalPadding =
      (Number.parseFloat(style.paddingTop) || 0) +
      (Number.parseFloat(style.paddingBottom) || 0);
    const availableWidth = Math.max(1, wrapperWidth - horizontalPadding);
    const availableHeight = Math.max(1, wrapperHeight - verticalPadding);
    const sourceWidth = Number(canvas.width) || 1;
    const sourceHeight = Number(canvas.height) || 1;
    const ratio = sourceWidth / sourceHeight;
    const width = Math.max(1, Math.min(availableWidth, availableHeight * ratio));
    const height = Math.max(1, width / ratio);

    rememberStyles(state.savedCanvasStyles, canvas);
    canvas.style.width = `${Math.floor(width)}px`;
    canvas.style.height = `${Math.floor(height)}px`;
    canvas.style.maxWidth = "none";
    canvas.style.maxHeight = "none";
  }

  function fitArenaStage(config) {
    const stage = config.stage;
    const playfield = config.content();
    const header = stage.querySelector(".arena-stage-header");
    const controls = stage.querySelector(".arena-controls-bar");
    if (!playfield || !header || !controls) return;

    const availableWidth = stage.clientWidth;
    const availableHeight =
      stage.clientHeight - header.getBoundingClientRect().height - controls.getBoundingClientRect().height;
    if (availableWidth < 2 || availableHeight < 2) return;

    const ratio = config.ratio || 16 / 9;
    const width = Math.max(1, Math.min(availableWidth, availableHeight * ratio));
    const height = Math.max(1, width / ratio);

    rememberStyles(state.savedContentStyles, playfield);
    playfield.style.width = `${Math.floor(width)}px`;
    playfield.style.height = `${Math.floor(height)}px`;
    playfield.style.maxWidth = "none";
    playfield.style.maxHeight = "none";
  }

  function fitPresentation() {
    state.fitFrame = null;
    if (!state.stage) return;
    const config = getConfig(state.stage);
    if (!config) return;
    if (config.stage.id === "arena-game-stage") {
      fitArenaStage(config);
    } else {
      fitCanvasStage(config);
    }
  }

  function scheduleFit() {
    if (state.fitFrame !== null) return;
    state.fitFrame = window.requestAnimationFrame(fitPresentation);
  }

  function disconnectObserver() {
    if (!state.observer) return;
    state.observer.disconnect();
    state.observer = null;
  }

  function observePresentation() {
    disconnectObserver();
    if (!state.stage || typeof ResizeObserver !== "function") return;
    state.observer = new ResizeObserver(scheduleFit);
    state.observer.observe(state.stage);
    const header = state.stage.querySelector(".game-stage-header");
    const content = getConfig(state.stage)?.content();
    const controls = state.stage.querySelector(".arena-controls-bar, .snake-controls-bar");
    [header, content, controls].forEach((element) => {
      if (element) state.observer.observe(element);
    });
  }

  function resetPresentation() {
    disconnectObserver();
    if (state.fitFrame !== null) {
      window.cancelAnimationFrame(state.fitFrame);
      state.fitFrame = null;
    }
    if (state.stage) state.stage.classList.remove(PRESENTING_CLASS);
    restoreStyles(state.savedCanvasStyles);
    restoreStyles(state.savedContentStyles);
    document.documentElement.classList.remove(ROOT_CLASS);
    document.body.classList.remove(ROOT_CLASS);
    state.stage = null;
    state.mode = "";
    syncButtons();
  }

  function activatePresentation(stage, mode) {
    if (!stage || !getConfig(stage)) return;
    if (state.stage && state.stage !== stage) resetPresentation();
    state.stage = stage;
    state.mode = mode;
    stage.classList.add(PRESENTING_CLASS);
    document.documentElement.classList.add(ROOT_CLASS);
    document.body.classList.add(ROOT_CLASS);
    syncButtons();
    observePresentation();
    scheduleFit();
    window.requestAnimationFrame(scheduleFit);
  }

  async function requestNativeFullscreen(stage) {
    const request =
      stage.requestFullscreen ||
      stage.webkitRequestFullscreen ||
      stage.mozRequestFullScreen ||
      stage.msRequestFullscreen;
    if (!request) return false;
    if (document.fullscreenEnabled === false && document.webkitFullscreenEnabled === false) {
      return false;
    }

    try {
      const result = request.call(stage, { navigationUI: "hide" });
      if (result && typeof result.then === "function") await result;
      return getNativeStage() === stage;
    } catch (_) {
      return false;
    }
  }

  async function exitNativeFullscreen() {
    const exit =
      document.exitFullscreen ||
      document.webkitExitFullscreen ||
      document.mozCancelFullScreen ||
      document.msExitFullscreen;
    if (!exit) return;
    try {
      const result = exit.call(document);
      if (result && typeof result.then === "function") await result;
    } catch (_) {}
  }

  async function enterGameFullscreen(stage) {
    if (!stage || !isStageOpen(stage)) return false;
    if (state.stage) await exitGameFullscreen(state.stage);

    const requestId = ++state.requestId;
    const native = await requestNativeFullscreen(stage);
    if (requestId !== state.requestId) return false;

    if (native && getNativeStage() === stage) {
      activatePresentation(stage, "native");
      return true;
    }
    activatePresentation(stage, "fallback");
    return true;
  }

  async function exitGameFullscreen(stage = state.stage) {
    if (!stage) return false;
    if (state.stage && state.stage !== stage) return false;
    const wasNative = state.mode === "native" || getNativeStage() === stage;
    state.requestId += 1;
    resetPresentation();
    if (document.pointerLockElement && stage.contains(document.pointerLockElement)) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    if (wasNative) await exitNativeFullscreen();
    return true;
  }

  async function toggleGameFullscreen(stage) {
    if (!stage) return false;
    if (state.stage === stage) {
      await exitGameFullscreen(stage);
      return false;
    }
    return enterGameFullscreen(stage);
  }

  function handleFullscreenChange() {
    const nativeStage = getNativeStage();
    if (nativeStage) {
      activatePresentation(nativeStage, "native");
      return;
    }
    if (state.mode === "native") resetPresentation();
  }

  function handleKeyDown(event) {
    if (event.key !== "Escape" || !state.mode || !state.stage) return;
    event.preventDefault();
    event.stopPropagation();
    exitGameFullscreen(state.stage);
  }

  configs.forEach((config) => {
    config.button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleGameFullscreen(config.stage);
    });
    setButtonState(config.button, false);
  });

  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
  document.addEventListener("keydown", handleKeyDown, true);
  window.addEventListener("resize", scheduleFit, { passive: true });

  window.enterGameFullscreen = enterGameFullscreen;
  window.exitGameFullscreen = exitGameFullscreen;
  window.toggleGameFullscreen = toggleGameFullscreen;
  window.isGameFullscreen = (stage) => state.stage === stage;
  window.__gameFullscreenDebug = {
    get activeStageId() {
      return state.stage?.id || "";
    },
    get mode() {
      return state.mode;
    }
  };
})();
