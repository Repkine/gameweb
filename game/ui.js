'use strict';

(function () {
  const API_BASE = 'https://gameweb-api.repkine-gameweb.workers.dev';
  const PROFILE_KEY = 'gameweb_profile_v2';

  const ACHIEVEMENTS = [
    { id: 'first_level', icon: '🏁', title: 'Первый пошёл', desc: 'Пройти любой уровень до конца' },
    { id: 'no_hit_drive', icon: '🚗', title: 'Ни царапины', desc: 'Доехать на Четырке, не словив ни одной ямы или лося' },
    { id: 'beg_100', icon: '🙏', title: 'Мастер уговоров', desc: 'Умолять спящего Листра 100 раз подряд' },
    { id: 'enraged_magzi', icon: '🎭', title: 'Дерзкий критик', desc: 'Надерзить Магзи и победить в яростной фазе' },
    { id: 'nail_science', icon: '🔩', title: 'Полевой учёный', desc: 'Проверить водоплавающий гвоздь в лагере Деда' },
    { id: 'emilia_call', icon: '📶', title: '1 полоска связи', desc: 'Расчистить гребень и дозвониться до Эмилии' },
    { id: 'energy_half', icon: '⚡', title: 'Ларёчный гурман', desc: 'Собрать 5 из 10 реальных энергетиков' },
    { id: 'energy_all', icon: '👑', title: 'Коллекционер 10/10', desc: 'Собрать всю коллекцию энергетиков 2010–2020' }
  ];

  const ABILITY_CARDS = {
    repkine: { name: 'Репкайн', key: 'E (в диалоге / бою)', desc: 'Машна открывает скрытый вариант; в бою — скан ×2.' },
    cabj: { name: 'Кабж', key: 'E (на карте)', desc: 'Дымовая завеса — разгоняет лишних и слепит врагов.' },
    gumus: { name: 'Гумус', key: 'E (на карте)', desc: 'Смарча — липкий аргумент на месте и снаряд в бою.' },
    listr: { name: 'Листр', key: 'E (на карте)', desc: 'Садится за руль своей белой Четырки.' },
    ded: { name: 'Дед', key: 'E (на карте)', desc: 'Геологическая шашка — вскрывает трещины и завалы.' }
  };

  let modalEl = null;
  let toastBox = null;

  function loadProf() {
    try {
      const r = window.localStorage.getItem(PROFILE_KEY);
      if (r) return JSON.parse(r);
    } catch (_) {}
    return { version: 2, completed: [], energy: [], carry: [], memories: [], facts: {} };
  }

  function saveProf(p) {
    try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (_) {}
    if (window.GameTracker && window.GameTracker.syncProfile) {
      window.GameTracker.syncProfile(p);
    }
  }

  function injectStyles() {
    if (document.getElementById('gw-ui-style')) return;
    const st = document.createElement('style');
    st.id = 'gw-ui-style';
    st.textContent = `
      .gw-ov {
        position: fixed; inset: 0; z-index: 98000; background: rgba(5,4,8,0.88);
        display: flex; align-items: center; justify-content: center; padding: 16px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #ede2cb;
      }
      .gw-card {
        width: 100%; max-width: 560px; max-height: 90vh; overflow-y: auto;
        background: #0c0b10; border: 2px solid #a68246; padding: 20px;
        box-shadow: 0 24px 70px rgba(0,0,0,0.86), inset 0 0 0 1px rgba(217,168,82,0.16); box-sizing: border-box;
      }
      .gw-card h2 { margin: 0 0 12px; color: #ebc575; font-size: 21px; display: flex; justify-content: space-between; align-items: center; letter-spacing: 0.4px; }
      .gw-bcol { display: flex; flex-direction: column; gap: 8px; margin: 12px 0; }
      .gw-brow { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
      .gw-ub {
        flex: 1; min-width: 140px; padding: 10px 14px; font-family: inherit; font-size: 14px;
        cursor: pointer; background: #18151d; color: #ede2cb; border: 2px solid #3b3228; text-align: center;
      }
      .gw-ub:hover { border-color: #d9a852; background: #241c18; }
      .gw-ub-ok { background: #332316; border-color: #d9a852; color: #f7e4b2; font-weight: bold; }
      .gw-ub-ok:hover { background: #462f1d; border-color: #f0c774; }
      .gw-sec { border-top: 1px solid #2e2620; margin-top: 14px; padding-top: 12px; }
      .gw-sec h3 { margin: 0 0 8px; font-size: 13px; color: #c7a974; text-transform: uppercase; letter-spacing: 0.6px; }
      .gw-ab { display: grid; grid-template-columns: 110px 1fr; gap: 4px 10px; font-size: 12px; padding: 4px 0; border-bottom: 1px dashed #2d2520; }
      .gw-ab strong { color: #ebc575; }
      .gw-tabs { display: flex; gap: 8px; margin-bottom: 12px; }
      .gw-tab { flex: 1; padding: 8px; background: #141218; border: 2px solid #332b24; color: #9b907e; cursor: pointer; font-family: inherit; font-size: 13px; }
      .gw-tab.on { border-color: #d9a852; color: #ebc575; background: #221b17; }
      .gw-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
      .gw-tbl th, .gw-tbl td { text-align: left; padding: 7px 6px; border-bottom: 1px solid #2a2420; }
      .gw-tbl tr.me td { color: #ebc575; background: rgba(217,168,82,0.09); }
      .gw-ach { display: flex; gap: 10px; align-items: center; padding: 8px; border: 1px solid #2d2620; margin-bottom: 6px; background: #09080c; }
      .gw-ach.on { border-color: #6b9e70; background: #111b14; }
      .gw-ach .ic { font-size: 20px; width: 28px; text-align: center; }
      .gw-ach small { display: block; color: #9b907e; font-size: 11px; margin-top: 2px; }
      .gw-sum { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin: 12px 0; }
      .gw-kpi { background: #08070b; border: 1px solid #332b24; padding: 10px; text-align: center; }
      .gw-kpi b { display: block; font-size: 20px; color: #ebc575; margin-top: 3px; }
      #gw-toasts { position: fixed; top: 16px; right: 16px; z-index: 99500; display: flex; flex-direction: column; gap: 8px; pointer-events: none; font-family: ui-monospace, monospace; }
      .gw-toast {
        background: #0e0c12; border: 2px solid #a68246; color: #f2e8d4; padding: 10px 14px;
        min-width: 240px; box-shadow: 0 10px 28px rgba(0,0,0,0.78); font-size: 12px;
        animation: gwIn 0.25s ease-out;
      }
      .gw-toast b { color: #ebc575; display: block; margin-bottom: 2px; font-size: 13px; }
      @keyframes gwIn { from { opacity: 0; transform: translateX(30px); } to { opacity: 1; transform: translateX(0); } }
    `;
    document.head.appendChild(st);
  }

  function closeModal() {
    if (modalEl) { modalEl.remove(); modalEl = null; }
  }

  function guardEvents(el) {
    ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']
      .forEach((ev) => el.addEventListener(ev, (e) => e.stopPropagation()));
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    return s < 60 ? `${s} сек` : `${Math.floor(s / 60)} мин ${s % 60} сек`;
  }

  function showToast(icon, title, desc) {
    injectStyles();
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.id = 'gw-toasts';
      document.body.appendChild(toastBox);
    }
    const el = document.createElement('div');
    el.className = 'gw-toast';
    const b = document.createElement('b');
    b.textContent = `${icon} ${title}`;
    const s = document.createElement('span');
    s.textContent = desc;
    el.append(b, s);
    toastBox.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.35s'; setTimeout(() => el.remove(), 380); }, 4200);
  }

  function unlockAchievement(id) {
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return false;
    const p = loadProf();
    p.facts = p.facts && typeof p.facts === 'object' ? p.facts : {};
    const key = `ach:${id}`;
    if (p.facts[key]) return false;
    p.facts[key] = true;
    saveProf(p);
    if (window.GameAudio) window.GameAudio.achieve();
    showToast(def.icon, `Достижение: ${def.title}`, def.desc);
    return true;
  }

  function getUnlockedAchievements() {
    const p = loadProf();
    const facts = p.facts || {};
    return ACHIEVEMENTS.filter((a) => Boolean(facts[`ach:${a.id}`]));
  }

  function openPause(opts) {
    injectStyles();
    closeModal();
    const o = opts || {};
    const muted = window.GameAudio ? window.GameAudio.isMuted() : false;
    const touchOn = window.GameTouch ? window.GameTouch.isEnabled() : false;
    const heroes = Array.isArray(o.characters) && o.characters.length ? o.characters : ['repkine'];
    const ov = document.createElement('div');
    ov.className = 'gw-ov';
    const card = document.createElement('div');
    card.className = 'gw-card';
    card.style.maxWidth = '460px';
    const abilitiesHtml = [...new Set(heroes.map((h) => String(h).replace(/_(k|g)$/, '')))].map((h) => {
      const a = ABILITY_CARDS[h];
      if (!a) return '';
      return `<div class="gw-ab"><strong>${a.name}</strong><span>${a.key} — ${a.desc}</span></div>`;
    }).join('');
    card.innerHTML = `
      <h2><span>⏸ ПАУЗА</span><small style="font-size:12px;color:#98a6bc">${o.sceneTitle || ''}</small></h2>
      <div class="gw-bcol">
        <button class="gw-ub gw-ub-ok" data-a="resume">Продолжить  [Esc]</button>
        ${o.onRestart ? '<button class="gw-ub" data-a="restart">Перезапустить сцену  [R]</button>' : ''}
        <button class="gw-ub" data-a="mute">Звук: ${muted ? 'ВЫКЛ 🔇' : 'ВКЛ 🔊'}  [M]</button>
        <button class="gw-ub" data-a="touch">Тач-кнопки: ${touchOn ? 'ВКЛ' : 'ВЫКЛ'}</button>
        <button class="gw-ub" data-a="menu">Выйти в главное меню</button>
      </div>
      ${abilitiesHtml ? `<div class="gw-sec"><h3>Команда и способности (C — сменить)</h3>${abilitiesHtml}<div style="font-size:11px;color:#7f8fa8;margin-top:6px">F — действие • G — рюкзак • WASD/стрелки — движение</div></div>` : ''}
    `;
    ov.appendChild(card);
    document.body.appendChild(ov);
    modalEl = ov;
    guardEvents(ov);

    const resume = () => {
      if (window.GameAudio) window.GameAudio.click();
      closeModal();
      if (o.onResume) o.onResume();
    };
    const keyHandler = (e) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { e.preventDefault(); resume(); }
      else if ((e.key === 'r' || e.key === 'R') && o.onRestart) { e.preventDefault(); closeModal(); o.onRestart(); }
      else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        if (window.GameAudio) {
          const m = window.GameAudio.toggleMute();
          card.querySelector('[data-a="mute"]').textContent = `Звук: ${m ? 'ВЫКЛ 🔇' : 'ВКЛ 🔊'}  [M]`;
        }
      }
    };
    ov.addEventListener('keydown', keyHandler);
    ov.tabIndex = -1;
    setTimeout(() => ov.focus(), 20);

    card.querySelector('[data-a="resume"]').addEventListener('click', resume);
    const rb = card.querySelector('[data-a="restart"]');
    if (rb) rb.addEventListener('click', () => { if (window.GameAudio) window.GameAudio.click(); closeModal(); o.onRestart(); });
    card.querySelector('[data-a="mute"]').addEventListener('click', (e) => {
      if (window.GameAudio) {
        const m = window.GameAudio.toggleMute();
        e.currentTarget.textContent = `Звук: ${m ? 'ВЫКЛ 🔇' : 'ВКЛ 🔊'}  [M]`;
      }
    });
    card.querySelector('[data-a="touch"]').addEventListener('click', (e) => {
      if (window.GameTouch) {
        const on = window.GameTouch.toggle();
        e.currentTarget.textContent = `Тач-кнопки: ${on ? 'ВКЛ' : 'ВЫКЛ'}`;
      }
    });
    card.querySelector('[data-a="menu"]').addEventListener('click', () => {
      if (window.GameAudio) window.GameAudio.click();
      closeModal();
      if (o.onMenu) o.onMenu();
    });
  }

  function showLevelSummary(opts) {
    injectStyles();
    closeModal();
    if (window.GameTouch) window.GameTouch.setVisible(false);
    if (window.GameAudio) window.GameAudio.win();
    const o = opts || {};
    const ov = document.createElement('div');
    ov.className = 'gw-ov';
    const card = document.createElement('div');
    card.className = 'gw-card';
    card.style.maxWidth = '500px';
    card.innerHTML = `
      <h2><span>🏁 Уровень пройден!</span></h2>
      <div style="color:#d6e0f0;font-size:15px;margin-bottom:8px">${o.title || ''}</div>
      <div class="gw-sum">
        <div class="gw-kpi">Время<br><b>${fmtTime(o.seconds)}</b></div>
        <div class="gw-kpi">Смертей<br><b>${o.deaths || 0}</b></div>
        <div class="gw-kpi">Энергоны уровня<br><b>⚡ ${o.levelEnergy || 0}/2</b></div>
        <div class="gw-kpi">Вся коллекция<br><b>⚡ ${o.totalEnergy || 0}/10</b></div>
      </div>
      <div class="gw-brow">
        ${o.onNext ? '<button class="gw-ub gw-ub-ok" data-a="next">Следующий уровень →</button>' : ''}
        ${o.onReplay ? '<button class="gw-ub" data-a="replay">Перепройти</button>' : ''}
        <button class="gw-ub" data-a="menu">В меню</button>
      </div>
    `;
    ov.appendChild(card);
    document.body.appendChild(ov);
    modalEl = ov;
    guardEvents(ov);

    const nb = card.querySelector('[data-a="next"]');
    if (nb) nb.addEventListener('click', () => { closeModal(); o.onNext(); });
    const rp = card.querySelector('[data-a="replay"]');
    if (rp) rp.addEventListener('click', () => { closeModal(); o.onReplay(); });
    card.querySelector('[data-a="menu"]').addEventListener('click', () => { closeModal(); if (o.onMenu) o.onMenu(); });
  }

  function openLeaderboard() {
    injectStyles();
    closeModal();
    const cur = window.GameTracker && window.GameTracker.getPlayer ? window.GameTracker.getPlayer() : null;
    const myName = cur && !cur.offline ? String(cur.displayName || '').toLowerCase() : '';
    const unlockedIds = new Set(getUnlockedAchievements().map((a) => a.id));

    const ov = document.createElement('div');
    ov.className = 'gw-ov';
    const card = document.createElement('div');
    card.className = 'gw-card';
    card.innerHTML = `
      <h2><span>🏆 Рейтинг и ачивки</span><button class="gw-ub" data-a="close" style="flex:0;min-width:auto;padding:5px 10px;font-size:12px">✕</button></h2>
      <div class="gw-tabs">
        <button class="gw-tab on" data-t="lb">🏆 Доска пацанов</button>
        <button class="gw-tab" data-t="ach">🏅 Ачивки (${unlockedIds.size}/${ACHIEVEMENTS.length})</button>
      </div>
      <div data-p="lb"><div style="color:#98a6bc;font-size:13px">Загрузка рейтинга…</div></div>
      <div data-p="ach" style="display:none"></div>
    `;
    ov.appendChild(card);
    document.body.appendChild(ov);
    modalEl = ov;
    guardEvents(ov);

    const lbPane = card.querySelector('[data-p="lb"]');
    const achPane = card.querySelector('[data-p="ach"]');
    ACHIEVEMENTS.forEach((a) => {
      const on = unlockedIds.has(a.id);
      const d = document.createElement('div');
      d.className = 'gw-ach' + (on ? ' on' : '');
      d.innerHTML = `<div class="ic">${on ? a.icon : '🔒'}</div><div><b></b><small></small></div>`;
      d.querySelector('b').textContent = a.title;
      d.querySelector('small').textContent = a.desc;
      achPane.appendChild(d);
    });

    card.querySelectorAll('.gw-tab').forEach((tb) => {
      tb.addEventListener('click', () => {
        if (window.GameAudio) window.GameAudio.click();
        card.querySelectorAll('.gw-tab').forEach((x) => x.classList.toggle('on', x === tb));
        lbPane.style.display = tb.dataset.t === 'lb' ? '' : 'none';
        achPane.style.display = tb.dataset.t === 'ach' ? '' : 'none';
      });
    });
    card.querySelector('[data-a="close"]').addEventListener('click', closeModal);
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
    ov.tabIndex = -1;
    setTimeout(() => ov.focus(), 20);

    fetch(`${API_BASE}/api/leaderboard`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !data.ok || !Array.isArray(data.leaderboard)) throw new Error('bad');
        const rows = data.leaderboard;
        if (!rows.length) { lbPane.textContent = 'Пока никого нет — будь первым!'; return; }
        const tbl = document.createElement('table');
        tbl.className = 'gw-tbl';
        tbl.innerHTML = '<thead><tr><th>#</th><th>Игрок</th><th>Ур.</th><th>⚡</th><th>🏅</th><th>💀</th><th>Время</th></tr></thead><tbody></tbody>';
        const tb = tbl.querySelector('tbody');
        rows.forEach((p, idx) => {
          const tr = document.createElement('tr');
          if (myName && String(p.display_name || '').toLowerCase() === myName) tr.className = 'me';
          const vals = [idx + 1, p.display_name, p.completed_count, `${p.energy_count}/10`, p.achievements_count, p.deaths_count, fmtTime(p.play_seconds)];
          vals.forEach((v) => { const td = document.createElement('td'); td.textContent = String(v); tr.appendChild(td); });
          tb.appendChild(tr);
        });
        lbPane.innerHTML = '';
        lbPane.appendChild(tbl);
      })
      .catch(() => { lbPane.textContent = 'Не удалось загрузить рейтинг (проверь интернет).'; });
  }

  window.GameUI = {
    ACHIEVEMENTS,
    unlockAchievement,
    getUnlockedAchievements,
    openPause,
    closePause: closeModal,
    isOpen: () => Boolean(modalEl),
    showLevelSummary,
    openLeaderboard
  };
})();
