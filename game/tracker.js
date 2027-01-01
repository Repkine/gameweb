'use strict';

(function () {
  const API_BASE = 'https://gameweb-api.repkine-gameweb.workers.dev';
  const PLAYER_KEY = 'gameweb_player_v1';
  const PROFILE_KEY = 'gameweb_profile_v2';
  const LEGACY_CARRY_KEY = 'gameweb_carry_v1';

  let sessionId = null;
  let currentLevel = null;
  let currentScene = null;
  let eventQueue = [];
  let flushTimer = null;
  let syncTimer = null;
  let pendingProfile = null;
  let lastHeartbeat = Date.now();
  let authShownOnce = false;
  let modalEl = null;
  let searchTimer = null;
  let menuRefreshCb = null;

  function loadPlayer() {
    try {
      const raw = window.localStorage.getItem(PLAYER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function savePlayer(p) {
    try {
      if (p) window.localStorage.setItem(PLAYER_KEY, JSON.stringify(p));
      else window.localStorage.removeItem(PLAYER_KEY);
    } catch (_) {}
  }

  function emptyProfile() {
    return { version: 2, completed: [], energy: [], carry: [], memories: [], facts: {} };
  }

  function loadLocalProfile() {
    try {
      const raw = window.localStorage.getItem(PROFILE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return emptyProfile();
  }

  function saveLocalProfile(p) {
    try {
      window.localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
    } catch (_) {}
  }

  function replaceLocalProfile(p) {
    const clean = mergeProfiles(emptyProfile(), p);
    saveLocalProfile(clean);
    try {
      window.localStorage.removeItem(LEGACY_CARRY_KEY);
    } catch (_) {}
    return clean;
  }

  function clearPendingBuffers() {
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    pendingProfile = null;
    eventQueue = [];
  }

  function setMenuRefresh(fn) {
    menuRefreshCb = typeof fn === 'function' ? fn : null;
  }

  function mergeProfiles(a, b) {
    const uniq = (x, y) => [...new Set([...(Array.isArray(x) ? x : []), ...(Array.isArray(y) ? y : [])])];
    const facts = { ...(a && a.facts ? a.facts : {}) };
    if (b && b.facts) {
      for (const [k, v] of Object.entries(b.facts)) {
        if (typeof v === 'number' && typeof facts[k] === 'number') facts[k] = Math.max(facts[k], v);
        else if (v === true) facts[k] = true;
        else if (!(k in facts)) facts[k] = v;
      }
    }
    return {
      version: 2,
      completed: uniq(a && a.completed, b && b.completed),
      energy: uniq(a && a.energy, b && b.energy),
      carry: uniq(a && a.carry, b && b.carry),
      memories: uniq(a && a.memories, b && b.memories),
      facts
    };
  }

  function formatAgo(iso) {
    if (!iso) return 'никогда';
    const ms = Date.now() - Date.parse(iso);
    if (ms < 60000) return 'только что';
    if (ms < 3600000) return `${Math.floor(ms / 60000)} мин назад`;
    if (ms < 86400000) return `${Math.floor(ms / 3600000)} ч назад`;
    return `${Math.floor(ms / 86400000)} дн назад`;
  }

  function sendJson(path, body, beacon) {
    const url = `${API_BASE}${path}`;
    const payload = JSON.stringify(body);
    if (beacon && navigator.sendBeacon) {
      try {
        const blob = new Blob([payload], { type: 'application/json' });
        if (navigator.sendBeacon(url, blob)) return Promise.resolve(true);
      } catch (_) {}
    }
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: Boolean(beacon)
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  }

  function flushEvents(beacon) {
    const player = loadPlayer();
    if (!player || player.offline || !player.id || !eventQueue.length) return;
    const batch = eventQueue.splice(0, 25);
    sendJson('/api/event', {
      playerId: player.id,
      sessionId: sessionId || 'anon',
      events: batch
    }, beacon);
  }

  function track(eventType, opts) {
    const player = loadPlayer();
    if (!player || player.offline || !player.id) return;
    const o = opts || {};
    eventQueue.push({
      eventType,
      levelId: o.levelId || currentLevel || null,
      sceneId: o.sceneId || currentScene || null,
      payload: o.payload || {},
      createdAt: new Date().toISOString()
    });
    if (eventQueue.length >= 10) {
      flushEvents(false);
    } else if (!flushTimer) {
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flushEvents(false);
      }, 3000);
    }
  }

  function flushSync(beacon) {
    const player = loadPlayer();
    if (!player || player.offline || !player.id) return;
    const now = Date.now();
    const deltaSeconds = Math.min(300, Math.max(0, Math.round((now - lastHeartbeat) / 1000)));
    lastHeartbeat = now;
    const prof = pendingProfile || loadLocalProfile();
    pendingProfile = null;
    sendJson('/api/sync', {
      playerId: player.id,
      sessionId: sessionId || 'anon',
      profile: prof,
      lastLevel: currentLevel,
      lastScene: currentScene,
      deltaSeconds
    }, beacon);
  }

  function syncProfile(profile, meta) {
    if (meta) {
      if (meta.levelId) currentLevel = meta.levelId;
      if (meta.sceneId) currentScene = meta.sceneId;
    }
    const player = loadPlayer();
    if (!player || player.offline || !player.id) return;
    pendingProfile = profile || loadLocalProfile();
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      flushSync(false);
    }, 1500);
  }

  function setLocation(levelId, sceneId) {
    if (levelId) currentLevel = levelId;
    if (sceneId) currentScene = sceneId;
  }

  function loginWithName(name, onDone, errEl, btnEl, importLocal) {
    const trimmed = String(name || '').trim();
    if (trimmed.length < 2) {
      if (errEl) errEl.textContent = 'Введите имя или ник (минимум 2 символа)';
      return;
    }
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Вход...'; }
    if (errEl) errEl.textContent = '';
    const shouldImport = Boolean(importLocal);
    const body = {
      name: trimmed,
      importLocal: shouldImport,
      localProfile: shouldImport ? loadLocalProfile() : null
    };
    fetch(`${API_BASE}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, data: d })))
      .then(({ ok, data }) => {
        if (!ok || !data.ok) throw new Error((data && data.error) || 'Не удалось войти');
        clearPendingBuffers();
        sessionId = data.sessionId;
        lastHeartbeat = Date.now();
        replaceLocalProfile(data.profile);
        savePlayer({
          id: data.player.id,
          handle: data.player.handle,
          displayName: data.player.display_name,
          offline: false
        });
        closeModal();
        if (onDone) onDone(data.player, data.isNew);
      })
      .catch((e) => {
        if (errEl) errEl.textContent = `Ошибка сети: ${e.message || e}. Можно зайти офлайн.`;
        if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'Начать игру'; }
      });
  }

  function injectStyles() {
    if (document.getElementById('gw-auth-style')) return;
    const st = document.createElement('style');
    st.id = 'gw-auth-style';
    st.textContent = `
      #gw-auth-overlay {
        position: fixed; inset: 0; z-index: 99999;
        background: rgba(5, 4, 8, 0.90);
        display: flex; align-items: center; justify-content: center;
        font-family: monospace; color: #ede2cb; padding: 16px;
      }
      #gw-auth-box {
        width: 100%; max-width: 440px;
        background: #0c0b10; border: 2px solid #a68246;
        padding: 24px; box-shadow: 0 22px 60px rgba(0,0,0,0.85), inset 0 0 0 1px rgba(217,168,82,0.18);
      }
      #gw-auth-box h2 { margin: 0 0 8px; font-size: 22px; color: #ebc575; letter-spacing: 0.4px; }
      #gw-auth-box p.sub { margin: 0 0 16px; font-size: 13px; color: #9b907e; line-height: 1.4; }
      #gw-auth-input {
        width: 100%; box-sizing: border-box; padding: 11px 12px;
        background: #08070b; color: #f2e8d4; border: 2px solid #3b3228;
        font-family: monospace; font-size: 15px; outline: none;
      }
      #gw-auth-input:focus { border-color: #d9a852; }
      #gw-auth-matches { margin: 12px 0; display: flex; flex-direction: column; gap: 8px; max-height: 180px; overflow-y: auto; }
      .gw-match {
        text-align: left; background: #16131b; border: 1px solid #3b3228;
        color: #ede2cb; padding: 9px 11px; cursor: pointer; font-family: monospace;
      }
      .gw-match:hover { border-color: #d9a852; background: #221b18; }
      .gw-match small { display: block; color: #9b907e; margin-top: 3px; font-size: 12px; }
      .gw-auth-actions { display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
      .gw-btn {
        flex: 1; min-width: 140px; padding: 10px 14px; font-family: monospace;
        font-size: 14px; cursor: pointer; border: 2px solid #3b3228;
      }
      .gw-btn-primary { background: #332316; border-color: #d9a852; color: #f7e4b2; font-weight: bold; }
      .gw-btn-primary:hover { background: #452e1d; border-color: #f0c774; }
      .gw-btn-primary:disabled { opacity: 0.6; cursor: default; }
      .gw-btn-ghost { background: #18151d; color: #a89d8a; border-color: #3b3228; }
      .gw-btn-ghost:hover { color: #f2e8d4; border-color: #856a44; }
      .gw-import-opt { display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; font-size: 12px; color: #a89d8a; cursor: pointer; }
      .gw-import-opt input { margin-top: 2px; }
      #gw-auth-err { color: #e06a6a; font-size: 12px; min-height: 16px; margin-top: 8px; }
    `;
    document.head.appendChild(st);
  }

  function closeModal() {
    if (modalEl) { modalEl.remove(); modalEl = null; }
  }

  function stopKeys(e) { e.stopPropagation(); }

  function openAuthModal(onDone) {
    injectStyles();
    closeModal();
    const cur = loadPlayer();
    const localProf = loadLocalProfile();
    const localEnergy = Array.isArray(localProf.energy) ? localProf.energy.length : 0;
    const localDone = Array.isArray(localProf.completed) ? localProf.completed.length : 0;
    const canImportLocal = (!cur || cur.offline) && (localEnergy > 0 || localDone > 0);
    const importHtml = canImportLocal
      ? `<label class="gw-import-opt"><input id="gw-auth-import" type="checkbox"><span>Перенести локальный прогресс из этого браузера (⚡${localEnergy}/${window.GAME_ENERGY_TOTAL || 12}, ${localDone} ур.)</span></label>`
      : '';
    const overlay = document.createElement('div');
    overlay.id = 'gw-auth-overlay';
    overlay.innerHTML = `
      <div id="gw-auth-box">
        <h2>Кто играет?</h2>
        <p class="sub">Введи имя и фамилию или ник. Если ты уже играл — найдём твой прогресс и подгрузим энергоны из облака.</p>
        <input id="gw-auth-input" type="text" maxlength="48" placeholder="Например: Егор Репкин или Кабж" value="${cur && !cur.offline ? String(cur.displayName || '').replace(/"/g, '&quot;') : ''}" autocomplete="off">
        ${importHtml}
        <div id="gw-auth-matches"></div>
        <div id="gw-auth-err"></div>
        <div class="gw-auth-actions">
          <button id="gw-auth-submit" class="gw-btn gw-btn-primary" type="button">Начать игру</button>
          <button id="gw-auth-offline" class="gw-btn gw-btn-ghost" type="button">Офлайн</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    modalEl = overlay;

    ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']
      .forEach((ev) => overlay.addEventListener(ev, stopKeys));

    const input = overlay.querySelector('#gw-auth-input');
    const importCb = overlay.querySelector('#gw-auth-import');
    const matchesEl = overlay.querySelector('#gw-auth-matches');
    const errEl = overlay.querySelector('#gw-auth-err');
    const submitBtn = overlay.querySelector('#gw-auth-submit');
    const offlineBtn = overlay.querySelector('#gw-auth-offline');
    const getImport = () => Boolean(importCb && importCb.checked);

    const runSearch = () => {
      const q = input.value.trim();
      if (q.length < 2) {
        matchesEl.innerHTML = '';
        submitBtn.textContent = 'Начать игру';
        return;
      }
      fetch(`${API_BASE}/api/player?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !modalEl) return;
          const list = data.matches || [];
          matchesEl.innerHTML = '';
          if (data.exact) {
            submitBtn.textContent = `Продолжить (${data.exact.completed_count} ур., ⚡${data.exact.energy_count}/${window.GAME_ENERGY_TOTAL || 12})`;
          } else {
            submitBtn.textContent = 'Создать игрока и начать';
          }
          list.forEach((p) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'gw-match';
            const title = document.createElement('span');
            title.textContent = `✓ ${p.display_name}`;
            const sub = document.createElement('small');
            sub.textContent = `Пройдено: ${p.completed_count} ур. • ⚡${p.energy_count}/${window.GAME_ENERGY_TOTAL || 12} • ${p.last_level || 'меню'} • ${formatAgo(p.last_seen_at)}`;
            btn.appendChild(title);
            btn.appendChild(sub);
            btn.addEventListener('click', () => loginWithName(p.display_name, onDone, errEl, submitBtn, getImport()));
            matchesEl.appendChild(btn);
          });
        })
        .catch(() => {});
    };

    input.addEventListener('input', () => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(runSearch, 280);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); loginWithName(input.value, onDone, errEl, submitBtn, getImport()); }
      if (e.key === 'Escape' && cur) { e.preventDefault(); closeModal(); }
    });
    submitBtn.addEventListener('click', () => loginWithName(input.value, onDone, errEl, submitBtn, getImport()));
    offlineBtn.addEventListener('click', () => {
      clearPendingBuffers();
      savePlayer({ id: null, handle: 'guest', displayName: 'Гость (офлайн)', offline: true });
      closeModal();
      if (onDone) onDone(null, false);
    });

    setTimeout(() => { input.focus(); runSearch(); }, 40);
  }

  function maybePromptOnMenu(onDone) {
    if (authShownOnce) return;
    authShownOnce = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('level')) return;
    if (loadPlayer()) return;
    openAuthModal(onDone);
  }

  // Heartbeat every 30s while tab is visible
  setInterval(() => {
    if (document.visibilityState === 'visible') flushSync(false);
  }, 30000);

  window.addEventListener('pagehide', () => { flushEvents(true); flushSync(true); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { flushEvents(true); flushSync(true); }
  });

  // Restore session silently on returning online player (cloud D1 is source of truth)
  const existing = loadPlayer();
  if (existing && !existing.offline && existing.displayName) {
    fetch(`${API_BASE}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: existing.displayName, importLocal: false })
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !d.ok) return;
        sessionId = d.sessionId;
        lastHeartbeat = Date.now();
        const prevRaw = JSON.stringify(mergeProfiles(emptyProfile(), loadLocalProfile()));
        const nextProf = replaceLocalProfile(d.profile);
        savePlayer({ id: d.player.id, handle: d.player.handle, displayName: d.player.display_name, offline: false });
        if (prevRaw !== JSON.stringify(nextProf) && menuRefreshCb) {
          menuRefreshCb();
        }
      })
      .catch(() => {});
  }

  window.GameTracker = {
    API_BASE,
    getPlayer: loadPlayer,
    openAuthModal,
    maybePromptOnMenu,
    setMenuRefresh,
    syncProfile,
    track,
    setLocation,
    flushEvents,
    flushSync
  };
})();
