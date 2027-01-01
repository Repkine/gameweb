'use strict';

(function () {
  const STORE_KEY = 'gameweb_touch_v1';
  let rootEl = null;
  let sceneActive = false;
  let forced = null;

  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw === '1') forced = true;
    else if (raw === '0') forced = false;
  } catch (_) {}

  const urlForce = new URLSearchParams(window.location.search).get('touch') === '1';

  function isTouchDevice() {
    return urlForce || 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  }

  function isEnabled() {
    if (urlForce) return true;
    if (forced !== null) return forced;
    return isTouchDevice();
  }

  function fireKey(type, key, code, keyCode) {
    const ev = new KeyboardEvent(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true });
    window.dispatchEvent(ev);
  }

  function injectStyles() {
    if (document.getElementById('gw-touch-style')) return;
    const st = document.createElement('style');
    st.id = 'gw-touch-style';
    st.textContent = `
      #gw-touch {
        position: fixed; inset: 0; z-index: 85000; pointer-events: none;
        user-select: none; -webkit-user-select: none; touch-action: none;
        font-family: monospace;
      }
      #gw-touch.hide { display: none; }
      .gw-tpad, .gw-tacts, .gw-tpause { pointer-events: auto; position: fixed; }
      .gw-tpad { left: 16px; bottom: 18px; width: 150px; height: 150px; }
      .gw-tacts { right: 16px; bottom: 18px; display: grid; grid-template-columns: repeat(3, 52px); gap: 8px; }
      .gw-tpause { top: 12px; left: 50%; transform: translateX(-50%); }
      .gw-tb {
        position: relative; width: 52px; height: 52px; border-radius: 10px;
        border: 2px solid rgba(255,224,122,0.55); background: rgba(14,19,29,0.58);
        color: #f4efe3; font-size: 16px; font-weight: bold; display: flex;
        align-items: center; justify-content: center; touch-action: none;
        box-shadow: 0 4px 10px rgba(0,0,0,0.35);
      }
      .gw-tb.on { background: rgba(255,224,122,0.38); border-color: #ffe07a; transform: scale(0.94); }
      .gw-tb-wide { grid-column: span 2; width: auto; }
      .gw-tb-pause { width: 44px; height: 34px; font-size: 13px; border-radius: 8px; }
      .gw-tpad .gw-tb { position: absolute; width: 48px; height: 48px; }
      .gw-d-up { left: 51px; top: 0; }
      .gw-d-down { left: 51px; bottom: 0; }
      .gw-d-left { left: 0; top: 51px; }
      .gw-d-right { right: 0; top: 51px; }
      @media (max-width: 720px) {
        .gw-tpad { transform: scale(0.88); transform-origin: left bottom; left: 10px; bottom: 10px; }
        .gw-tacts { transform: scale(0.88); transform-origin: right bottom; right: 10px; bottom: 10px; }
      }
    `;
    document.head.appendChild(st);
  }

  function bindBtn(el, keys) {
    let down = false;
    const press = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (down) return;
      down = true;
      el.classList.add('on');
      if (window.GameAudio) window.GameAudio.ensure();
      keys.forEach((k) => fireKey('keydown', k[0], k[1], k[2]));
    };
    const release = (e) => {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      if (!down) return;
      down = false;
      el.classList.remove('on');
      keys.forEach((k) => fireKey('keyup', k[0], k[1], k[2]));
    };
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);
  }

  function ensureDom() {
    if (rootEl) return rootEl;
    injectStyles();
    rootEl = document.createElement('div');
    rootEl.id = 'gw-touch';
    rootEl.className = 'hide';
    rootEl.innerHTML = `
      <div class="gw-tpause"><button class="gw-tb gw-tb-pause" data-k="esc">❚❚</button></div>
      <div class="gw-tpad">
        <button class="gw-tb gw-d-up" data-k="up">▲</button>
        <button class="gw-tb gw-d-down" data-k="down">▼</button>
        <button class="gw-tb gw-d-left" data-k="left">◀</button>
        <button class="gw-tb gw-d-right" data-k="right">▶</button>
      </div>
      <div class="gw-tacts">
        <button class="gw-tb" data-k="c" title="Сменить героя">C</button>
        <button class="gw-tb" data-k="g" title="Инвентарь">G</button>
        <button class="gw-tb" data-k="e" title="Способность">E</button>
        <button class="gw-tb gw-tb-wide" data-k="space" title="Рывок / Прыжок / Нитро">␣</button>
        <button class="gw-tb" data-k="f" title="Действие">F</button>
      </div>
    `;
    document.body.appendChild(rootEl);

    const map = {
      up: [['w', 'KeyW', 87], ['ArrowUp', 'ArrowUp', 38]],
      down: [['s', 'KeyS', 83], ['ArrowDown', 'ArrowDown', 40]],
      left: [['a', 'KeyA', 65], ['ArrowLeft', 'ArrowLeft', 37]],
      right: [['d', 'KeyD', 68], ['ArrowRight', 'ArrowRight', 39]],
      f: [['f', 'KeyF', 70]],
      e: [['e', 'KeyE', 69]],
      c: [['c', 'KeyC', 67]],
      g: [['g', 'KeyG', 71]],
      space: [[' ', 'Space', 32]],
      esc: [['Escape', 'Escape', 27]]
    };
    rootEl.querySelectorAll('[data-k]').forEach((btn) => bindBtn(btn, map[btn.dataset.k]));
    return rootEl;
  }

  function refresh() {
    if (!rootEl && !isEnabled()) return;
    const el = ensureDom();
    const show = sceneActive && isEnabled();
    el.classList.toggle('hide', !show);
  }

  function setVisible(val) {
    sceneActive = Boolean(val);
    refresh();
  }

  function toggle() {
    forced = !isEnabled();
    try { window.localStorage.setItem(STORE_KEY, forced ? '1' : '0'); } catch (_) {}
    refresh();
    return forced;
  }

  window.GameTouch = { isEnabled, setVisible, toggle, refresh };
})();
