/**
 * Douyin Xiaozhan Unified Bridge Adapter
 * - Bridges Douyin Interact Bridge SDK (when present in Douyin container) with graceful local/browser fallback
 * - Handles Feed <-> Detail mode switching & seamless state handoff
 * - Enforces <= 500 KB cloud save cap + read-before-write order
 * - Persists state on visibilitychange/pagehide so switching to WeChat and back never loses progress
 * - Supports ?qa_overlay=1 to visually paint Douyin Feed/Detail safe-area redlines during QA
 */

const CLOUD_SAVE_MAX_BYTES = 500 * 1024;

export function createDouyinBridge(workId, options = {}) {
  const storageKey = `dy_xz_${workId}_v1`;
  const params = new URLSearchParams(window.location.search);
  const listeners = {
    modeChange: new Set(),
    pause: new Set(),
    resume: new Set(),
  };

  let currentMode = params.get('mode') === 'detail' ? 'detail' : 'feed';
  let cachedState = null;
  let hasReadBeforeWrite = false;
  let paused = false;

  const nativeSdk =
    window.douyinInteractBridge ||
    window.DouyinBridge ||
    window.tt?.interactBridge ||
    null;

  function detectSafeArea() {
    if (nativeSdk && typeof nativeSdk.getSafeArea === 'function') {
      try {
        const area = nativeSdk.getSafeArea();
        if (area) return area;
      } catch (_) {
        // Fallback to CSS safe-area tokens
      }
    }
    return {
      top: 16,
      bottom: currentMode === 'feed' ? 152 : 24,
      left: 16,
      right: currentMode === 'feed' ? 74 : 56,
    };
  }

  function applyModeToDom(mode) {
    const stage = document.querySelector('.dy-stage');
    if (stage) {
      stage.dataset.mode = mode;
    }
    if (params.get('qa_overlay') === '1') {
      renderQaOverlay(mode);
    }
  }

  function safeParse(raw) {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  async function loadState(defaults = {}) {
    let loaded = null;
    if (nativeSdk && typeof nativeSdk.getCloudStorage === 'function') {
      try {
        const res = await nativeSdk.getCloudStorage({ key: storageKey });
        loaded = typeof res === 'string' ? safeParse(res) : res;
      } catch (_) {
        // Fallback to localStorage
      }
    }
    if (!loaded) {
      try {
        loaded = safeParse(window.localStorage.getItem(storageKey));
      } catch (_) {
        loaded = null;
      }
    }
    hasReadBeforeWrite = true;
    cachedState = { ...defaults, ...(loaded || {}) };
    return { ...cachedState };
  }

  async function saveState(partialState) {
    if (!hasReadBeforeWrite) {
      await loadState({});
    }
    const nextState = { ...(cachedState || {}), ...partialState, updatedAt: Date.now() };
    const serialized = JSON.stringify(nextState);
    const byteLength = new TextEncoder().encode(serialized).length;
    if (byteLength > CLOUD_SAVE_MAX_BYTES) {
      throw new Error(`State exceeds Douyin 500 KB cloud save cap (${byteLength} bytes)`);
    }
    cachedState = nextState;
    try {
      window.localStorage.setItem(storageKey, serialized);
    } catch (_) {
      // Ignore storage quota errors in restricted sandboxes
    }
    if (nativeSdk && typeof nativeSdk.setCloudStorage === 'function') {
      try {
        await nativeSdk.setCloudStorage({ key: storageKey, data: serialized });
      } catch (_) {
        // Already persisted locally
      }
    }
    return nextState;
  }

  function setMode(nextMode, payload = null) {
    if (payload) {
      saveState(payload).catch(() => {});
    }
    if (nextMode === 'detail' && nativeSdk && typeof nativeSdk.openDetail === 'function') {
      try {
        nativeSdk.openDetail({ state: cachedState });
      } catch (_) {
        // Continue with in-page detail transition
      }
    }
    currentMode = nextMode;
    applyModeToDom(currentMode);
    listeners.modeChange.forEach((fn) => fn(currentMode, cachedState));
  }

  function triggerHaptic(style = 'light') {
    if (nativeSdk && typeof nativeSdk.vibrate === 'function') {
      try {
        nativeSdk.vibrate({ type: style });
        return;
      } catch (_) {}
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        const ms = style === 'heavy' ? 28 : style === 'medium' ? 16 : 9;
        navigator.vibrate(ms);
      } catch (_) {}
    }
  }

  function notifyPause() {
    if (paused) return;
    paused = true;
    if (cachedState) {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(cachedState));
      } catch (_) {}
    }
    listeners.pause.forEach((fn) => fn());
  }

  function notifyResume() {
    if (!paused) return;
    paused = false;
    listeners.resume.forEach((fn) => fn());
  }

  function bindLifecycle(stageEl) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) notifyPause();
      else notifyResume();
    });
    window.addEventListener('pagehide', notifyPause);
    window.addEventListener('pageshow', notifyResume);

    // Modern Web Guidance: contentvisibilityautostatechange with IntersectionObserver fallback
    if (stageEl) {
      if ('contentVisibility' in document.documentElement.style) {
        stageEl.addEventListener('contentvisibilityautostatechange', (e) => {
          if (e.skipped) notifyPause();
          else notifyResume();
        });
      } else if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) notifyResume();
              else notifyPause();
            }
          },
          { rootMargin: '120px' }
        );
        io.observe(stageEl);
      }
    }
  }

  function renderQaOverlay(mode) {
    let overlay = document.getElementById('dy-qa-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'dy-qa-overlay';
      overlay.className = 'dy-qa-overlay';
      document.body.appendChild(overlay);
    }
    if (mode === 'feed') {
      overlay.innerHTML = `
        <div class="dy-qa-zone" style="top:0;left:0;right:0;height:44px;">STATUS BAR SAFE</div>
        <div class="dy-qa-zone" style="top:160px;right:0;width:74px;bottom:152px;writing-mode:vertical-rl;">DOUYIN RAIL (74px)</div>
        <div class="dy-qa-zone" style="left:0;right:0;bottom:0;height:152px;">DOUYIN CAPTION &amp; PRIMARY CTA (152px)</div>
      `;
    } else {
      overlay.innerHTML = `
        <div class="dy-qa-zone" style="top:0;left:0;right:0;height:44px;">STATUS BAR SAFE</div>
        <div class="dy-qa-zone" style="top:44px;right:0;width:56px;bottom:20px;writing-mode:vertical-rl;">DETAIL RIGHT 44pt+ (56px)</div>
        <div class="dy-qa-zone" style="left:0;right:0;bottom:0;height:20px;">HOME INDICATOR</div>
      `;
    }
  }

  // Listen for native SDK mode events if provided
  if (nativeSdk && typeof nativeSdk.onModeChange === 'function') {
    try {
      nativeSdk.onModeChange((m) => setMode(m));
    } catch (_) {}
  }

  return {
    getMode: () => currentMode,
    isPaused: () => paused,
    getSafeArea: detectSafeArea,
    loadState,
    saveState,
    setMode,
    triggerHaptic,
    init(stageEl) {
      applyModeToDom(currentMode);
      bindLifecycle(stageEl);
      if (options.onModeChange) listeners.modeChange.add(options.onModeChange);
      if (options.onPause) listeners.pause.add(options.onPause);
      if (options.onResume) listeners.resume.add(options.onResume);
    },
    onModeChange(fn) {
      listeners.modeChange.add(fn);
      return () => listeners.modeChange.delete(fn);
    },
    onPause(fn) {
      listeners.pause.add(fn);
      return () => listeners.pause.delete(fn);
    },
    onResume(fn) {
      listeners.resume.add(fn);
      return () => listeners.resume.delete(fn);
    },
  };
}
