'use strict';

/**
 * Степной шутер от первого лица с верблюда (уровень Деда).
 * Мышь — прицел, ЛКМ — револьвер (крит в лобовуху/голову!), R — перезарядка,
 * ПКМ / E — динамитная шашка (AoE), A/D — уклон в седле по 3 полосам,
 * Пробел — верблюжий плевок (смарча-щит сбивает летящие бутылки), Esc/P — пауза.
 */
window.CamelChase = class CamelChase extends Phaser.Scene {
  init(data) {
    this.data_ = data;
    this.ctx = {
      manifest: data.manifest, levels: data.levels, level: data.level, state: data.state
    };
    this.config = data.config || {};
    this.index = data.index;
  }

  prefix() {
    return `${this.ctx.level.id}_${this.index}`;
  }

  preload() {
    const p = this.prefix();
    const base = '../levels/ded/scenes/scene5/layers';
    const layers = Object.assign({
      bg: `${base}/steppe_bg.png`,
      uaz_front: `${base}/uaz_front.png`,
      rider_front: `${base}/chaban_rider_front.png`,
      gun_hand: `${base}/ded_gun_hand.png`,
      trailTex: `${base}/steppe_trail_tex.png`,
      explosion: '../levels/ded/scenes/scene3/layers/explosion_burst.png',
      bushRock: `${base}/steppe_bush_rock.png`,
      muzzleFlash: `${base}/muzzle_flash.png`,
      sun: `${base}/steppe_sun.png`,
      camel_fp: `${base}/camel_fp_head.png`,
      bottle: `${base}/kumys_bottle.png`,
      dynamite: '../levels/ded/scenes/scene3/layers/dynamite_bundle.png',
      sheep: `${base}/hazard_sheep.png`,
      tumbleweed: `${base}/hazard_tumbleweed.png`,
      spit: '../levels/gumus/scenes/scene5/layers/smarcha_blob.png'
    }, this.config.layers || {});
    Object.entries(layers).forEach(([id, url]) => {
      const k = `${p}_${id}`;
      if (!this.textures.exists(k)) this.load.image(k, url);
    });
  }

  makeTextures() {
    if (!this.textures.exists('cs_sky')) {
      const tex = this.textures.createCanvas('cs_sky', 4, 340);
      const ctx = tex.getContext();
      const grad = ctx.createLinearGradient(0, 0, 0, 340);
      grad.addColorStop(0.0, '#1e2747');
      grad.addColorStop(0.36, '#5a3c55');
      grad.addColorStop(0.68, '#b45634');
      grad.addColorStop(1.0, '#f0ae58');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 4, 340);
      tex.refresh();
    }
    if (!this.textures.exists('cs_bottle')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xd9f0b8, 1).fillRect(8, 14, 16, 26);
      g.fillStyle(0x6e8c4c, 1).fillRect(10, 18, 12, 18);
      g.fillStyle(0xebeef2, 1).fillRect(12, 4, 8, 12);
      g.fillStyle(0xff4228, 1).fillRect(11, 2, 10, 4);
      g.generateTexture('cs_bottle', 32, 44);
      g.destroy();
    }
    if (!this.textures.exists('cs_dyn')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xc83226, 1).fillRect(6, 12, 16, 24);
      g.fillStyle(0x2a1e18, 1).fillRect(6, 16, 16, 4).fillRect(6, 28, 16, 4);
      g.fillStyle(0xffe066, 1).fillCircle(14, 5, 5);
      g.generateTexture('cs_dyn', 28, 40);
      g.destroy();
    }
    if (!this.textures.exists('cs_rider_fb')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x4a3426, 1).fillCircle(42, 26, 18);
      g.fillStyle(0x2e2119, 1).fillRect(24, 42, 36, 40);
      g.fillStyle(0xffe880, 1).fillCircle(42, 74, 8);
      g.generateTexture('cs_rider_fb', 84, 96);
      g.destroy();
    }
    if (!this.textures.exists('cs_uaz_fb')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x4f5a38, 1).fillRect(10, 26, 120, 68);
      g.fillStyle(0x6e7b8a, 1).fillRect(20, 10, 100, 32);
      g.fillStyle(0xfff0aa, 1).fillCircle(28, 62, 10).fillCircle(112, 62, 10);
      g.fillStyle(0x1f221b, 1).fillRect(16, 92, 22, 16).fillRect(102, 92, 22, 16);
      g.generateTexture('cs_uaz_fb', 140, 112);
      g.destroy();
    }
    if (!this.textures.exists('cs_hand_fb')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x8a6d48, 1).fillRect(68, 70, 58, 120);
      g.fillStyle(0x3a322c, 1).fillRect(24, 30, 80, 28);
      g.fillStyle(0xc69848, 1).fillRect(10, 24, 36, 18);
      g.generateTexture('cs_hand_fb', 140, 190);
      g.destroy();
    }
  }

  create() {
    this.makeTextures();
    const p = this.prefix();
    this.horizonY = 312;
    this.simTime = 0;
    this.scrollZ = 0;
    this.dead = false;
    this.won = false;
    this.paused = false;
    this.finishSent = false;

    const items = (this.ctx.state && this.ctx.state.items) || [];
    const flags = (this.ctx.state && this.ctx.state.flags) || {};
    this.hasEon = items.includes('энергетик_еон');
    this.hasHotCat = items.includes('энергетик_хоткэт');
    this.angryAlikhan = Boolean(flags['алихан_взбешён']);
    this.stalledAlikhan = Boolean(flags['алихан_заглох']);

    this.maxHp = 3 + (this.hasHotCat ? 1 : 0) + (this.stalledAlikhan ? 1 : 0);
    this.hp = this.maxHp;
    this.maxAmmo = 6;
    this.ammo = this.maxAmmo;
    this.reloadDur = this.hasEon ? 720 : 1050;
    this.reloadingUntil = 0;
    this.dynCdMax = this.hasEon ? 3600 : 5200;
    this.dynCdUntil = 0;
    this.spitCdUntil = 0;
    this.invulnUntil = 0;
    this.gunKick = 0;
    this.hitMarkerUntil = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.combo = 0;
    this.maxCombo = 0;

    this.lean = 0; // -1, 0, +1
    this.leanX = 0;
    this.aimX = WIDTH / 2;
    this.aimY = 360;

    this.wave = 1;
    this.waveKills = 0;
    this.waveTarget = 6;
    this.spawnTimer = 0.7;
    this.enemies = [];
    this.projectiles = [];
    this.dynamites = [];
    this.boss = null;
    this.warnLane = null;
    this.warnUntil = 0;

    // Небо, солнце и степная панорама.
    this.add.image(0, 0, 'cs_sky').setOrigin(0, 0).setDisplaySize(WIDTH, 340).setDepth(-500);
    if (this.textures.exists(`${p}_sun`)) {
      if (this.textures.exists('glow')) {
        this.add.image(WIDTH / 2 + 120, 204, 'glow').setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xffaa44).setDisplaySize(210, 210).setAlpha(0.32).setDepth(-492);
      }
      this.sun = this.add.image(WIDTH / 2 + 120, 204, `${p}_sun`).setDisplaySize(166, 110).setDepth(-491);
    } else {
      this.sun = this.add.circle(WIDTH / 2 + 120, 200, 56, 0xffe49c, 0.25).setDepth(-492);
      this.add.circle(WIDTH / 2 + 120, 200, 34, 0xfff4c8, 0.94).setDepth(-491);
    }
    this.steppeBg = this.add.tileSprite(0, 148, WIDTH, 180, `${p}_bg`)
      .setOrigin(0, 0).setTileScale(1, 180 / 260).setDepth(-400);

    // 3D-уходящая текстурированная степная дорога (scanline projection) + warning lane.
    this.roadGfx = this.add.graphics().setDepth(-205);
    this.roadH = HEIGHT - this.horizonY;
    this.roadHalfH = Math.ceil(this.roadH / 2);
    this.roadTexKey = this.textures.exists(`${p}_trailTex`) ? `${p}_trailTex` : null;
    this.roadImgSrc = this.roadTexKey ? this.textures.get(this.roadTexKey).getSourceImage() : null;
    if (this.roadImgSrc) {
      if (this.textures.exists('cs_road_3d')) this.textures.remove('cs_road_3d');
      this.roadCanvas = this.textures.createCanvas('cs_road_3d', 640, this.roadHalfH);
      this.roadCtx = this.roadCanvas.getContext();
      this.roadCtx.imageSmoothingEnabled = false;
      this.roadSprite = this.add.image(0, this.horizonY, 'cs_road_3d')
        .setOrigin(0, 0).setDisplaySize(WIDTH, this.roadH).setDepth(-200);
    }
    this.warnGfx = this.add.graphics().setDepth(-150);
    this.fxGfx = this.add.graphics().setDepth(920);
    this.aimGfx = this.add.graphics().setDepth(9800);

    // Силуэт головы/шеи верблюда снизу слева (пиксель-арт FP!).
    if (this.textures.exists(`${p}_camel_fp`)) {
      this.camelHead = this.add.image(200, HEIGHT + 24, `${p}_camel_fp`)
        .setOrigin(0.5, 1).setDepth(750);
      this.camelHead.setScale(268 / Math.max(1, this.camelHead.height));
    } else {
      this.camelHead = this.add.container(220, HEIGHT + 16).setDepth(750);
      this.camelHead.add(this.add.ellipse(0, -68, 92, 130, 0x6e4b28).setStrokeStyle(3, 0x26170b));
      this.camelHead.add(this.add.ellipse(-28, -112, 22, 34, 0x5c3c1e).setStrokeStyle(2, 0x26170b));
      this.camelHead.add(this.add.ellipse(28, -112, 22, 34, 0x5c3c1e).setStrokeStyle(2, 0x26170b));
      this.camelHead.add(this.add.ellipse(0, -16, 128, 86, 0x5a3a1e).setStrokeStyle(3, 0x26170b));
    }
    this.hitFlash = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0xc81e1e, 0)
      .setOrigin(0, 0).setDepth(9150);
    this.dustTimer = 0;
    this.bossSmokeTimer = 0;

    // 12 псевдо-3D валунов и саксаула по обеим сторонам степной дороги.
    this.props3d = [];
    if (this.textures.exists(`${p}_bushRock`)) {
      for (let i = 0; i < 12; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const laneOff = side * (1.16 + ((i * 29) % 8) * 0.08);
        const sp = this.add.image(WIDTH / 2, this.horizonY, `${p}_bushRock`).setOrigin(0.5, 1).setDepth(100);
        this.props3d.push({ z: (i + 1) / 12, laneOff, sp });
      }
    }

    // Рука Деда с револьвером (FP weapon sprite) + пиксельная вспышка выстрела.
    const gKey = this.textures.exists(`${p}_gun_hand`) ? `${p}_gun_hand` : 'cs_hand_fb';
    if (this.textures.exists(`${p}_muzzleFlash`)) {
      this.muzzle = this.add.image(WIDTH - 240, HEIGHT - 220, `${p}_muzzleFlash`)
        .setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(132, 132).setAlpha(0).setDepth(860);
    } else {
      this.muzzle = this.add.circle(WIDTH - 240, HEIGHT - 220, 38, 0xfff099, 0)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(860);
    }
    this.gun = this.add.image(WIDTH - 150, HEIGHT + 24, gKey).setOrigin(0.55, 0.96).setDepth(880);
    const gTargetH = 265;
    this.gun.setScale(gTargetH / Math.max(1, this.gun.height));

    // Заглушка-текстура курсора, скрываем системный курсор в бою.
    this.input.setDefaultCursor('none');
    if (this.game.canvas) {
      this._noCtx = (e) => e.preventDefault();
      this.game.canvas.addEventListener('contextmenu', this._noCtx);
    }

    // HUD сверху.
    this.add.rectangle(0, 0, WIDTH, 68, 0x0c0a0f, 0.92).setOrigin(0, 0).setDepth(9000);
    this.add.rectangle(0, 68, WIDTH, 2, 0x8c6d3b, 0.85).setOrigin(0, 0).setDepth(9001);
    this.hpTxt = this.add.text(22, 14, '', { fontFamily: 'monospace', fontSize: '20px', color: '#ff8a8a' }).setDepth(9001);
    this.ammoTxt = this.add.text(22, 40, '', { fontFamily: 'monospace', fontSize: '15px', color: '#ffd97a' }).setDepth(9001);
    this.waveTxt = this.add.text(WIDTH / 2, 12, '', { fontFamily: 'monospace', fontSize: '18px', color: '#fff3db' }).setOrigin(0.5, 0).setDepth(9001);
    this.bossBarBg = this.add.rectangle(WIDTH / 2 - 220, 40, 440, 14, 0x2b1614).setOrigin(0, 0).setStrokeStyle(1, 0xd8a84e).setDepth(9001).setVisible(false);
    this.bossBar = this.add.rectangle(WIDTH / 2 - 218, 42, 436, 10, 0xd93829).setOrigin(0, 0).setDepth(9002).setVisible(false);
    this.cdTxt = this.add.text(WIDTH - 22, 14, '', { fontFamily: 'monospace', fontSize: '14px', color: '#ffd97a' }).setOrigin(1, 0).setDepth(9001);
    this.accTxt = this.add.text(WIDTH - 22, 38, '', { fontFamily: 'monospace', fontSize: '14px', color: '#b8d4a0' }).setOrigin(1, 0).setDepth(9001);
    this.comboTxt = this.add.text(WIDTH - 22, 84, '', {
      fontFamily: 'monospace', fontSize: '20px', color: '#ffe47a', fontStyle: 'bold',
      backgroundColor: '#1a120acc', padding: { x: 8, y: 3 }
    }).setOrigin(1, 0).setShadow(2, 2, '#000000', 2, true, true).setDepth(9060).setVisible(false);

    this.bannerBg = this.add.rectangle(WIDTH / 2, 98, 760, 40, 0x1a120a, 0.9)
      .setStrokeStyle(2, 0xd8a84e).setDepth(9050).setVisible(false);
    this.bannerTxt = this.add.text(WIDTH / 2, 98, '', {
      fontFamily: 'monospace', fontSize: '16px', color: '#ffe5a3', align: 'center'
    }).setOrigin(0.5).setDepth(9051).setVisible(false);

    this.add.text(WIDTH / 2, HEIGHT - 18,
      'Мышь+ЛКМ — огонь  •  R — перезарядка  •  ПКМ / E — шашка  •  A/D — уклон  •  Пробел — плевок  •  Esc — пауза', {
        fontFamily: 'monospace', fontSize: '12px', color: '#d8c5a0'
      }).setOrigin(0.5).setDepth(9001);

    this.overlayBg = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x090604, 0.78).setDepth(9500).setVisible(false);
    this.overlayTitle = this.add.text(WIDTH / 2, HEIGHT / 2 - 26, '', {
      fontFamily: 'monospace', fontSize: '30px', color: '#ffe07a', align: 'center'
    }).setOrigin(0.5).setDepth(9501).setVisible(false);
    this.overlaySub = this.add.text(WIDTH / 2, HEIGHT / 2 + 28, '', {
      fontFamily: 'monospace', fontSize: '18px', color: '#f0e2cc', align: 'center'
    }).setOrigin(0.5).setDepth(9501).setVisible(false);

    // Ввод.
    this.input.on('pointermove', (pt) => { this.aimX = pt.x; this.aimY = pt.y; });
    this.input.on('pointerdown', (pt) => {
      if (this.paused || this.dead || this.won) return;
      this.aimX = pt.x; this.aimY = pt.y;
      if (pt.rightButtonDown()) this.throwDynamite();
      else this.fireRevolver();
    });
    this.input.keyboard.removeAllListeners();
    this.input.keyboard.on('keydown-A', () => this.shiftLean(-1));
    this.input.keyboard.on('keydown-LEFT', () => this.shiftLean(-1));
    this.input.keyboard.on('keydown-D', () => this.shiftLean(1));
    this.input.keyboard.on('keydown-RIGHT', () => this.shiftLean(1));
    this.input.keyboard.on('keydown-R', () => {
      if (this.dead) this.scene.restart(this.data_);
      else this.startReload();
    });
    this.input.keyboard.on('keydown-E', () => this.throwDynamite());
    this.input.keyboard.on('keydown-SPACE', () => {
      if (this.dead) this.scene.restart(this.data_);
      else if (this.won) this.leaveScene();
      else this.useSpitShield();
    });
    this.input.keyboard.on('keydown-ESC', () => this.onPauseKey());
    this.input.keyboard.on('keydown-P', () => this.onPauseKey());
    this.input.keyboard.on('keydown-ENTER', () => { if (this.won) this.leaveScene(); });

    this.events.once('shutdown', () => {
      this.input.setDefaultCursor('default');
      if (this.game.canvas && this._noCtx) this.game.canvas.removeEventListener('contextmenu', this._noCtx);
      (this.props3d || []).forEach((pr) => pr.sp && pr.sp.destroy());
      this.props3d = [];
    });

    this.toast('ВОЛНА 1/3: ЧАБАНЫ НА МОПЕДАХ! ЦЕЛЬСЯ В ГОЛОВУ ДЛЯ КРИТА!', 2600);
    this.drawRoad();
    this.refreshHud(this.time.now);
  }

  onPauseKey() {
    if (this.won || this.dead) return;
    if (window.GameUI) {
      this.paused = true;
      this.tweens.pauseAll();
      this.input.setDefaultCursor('default');
      window.GameUI.openPause({
        sceneTitle: this.config.title || 'Степной шутер: отстрел от Алихана',
        characters: ['ded', 'cabj', 'gumus', 'listr'],
        onResume: () => { this.paused = false; this.tweens.resumeAll(); this.input.setDefaultCursor('none'); },
        onRestart: () => { this.tweens.resumeAll(); this.input.setDefaultCursor('default'); this.scene.restart(this.data_); },
        onMenu: () => { this.tweens.resumeAll(); this.input.setDefaultCursor('default'); this.scene.start('menu', { manifest: this.ctx.manifest, levels: this.ctx.levels }); }
      });
    }
  }

  toast(text, ms) {
    this.bannerTxt.setText(text).setVisible(true);
    this.bannerBg.setVisible(true);
    if (this.bannerTimer) this.bannerTimer.remove(false);
    this.bannerTimer = this.time.delayedCall(ms || 1800, () => {
      if (this.bannerTxt.active) { this.bannerTxt.setVisible(false); this.bannerBg.setVisible(false); }
    });
  }

  floatText(x, y, text, color) {
    const t = this.add.text(x, y, text, {
      fontFamily: 'monospace', fontSize: '20px', color: color || '#ffe07a', fontStyle: 'bold'
    }).setOrigin(0.5).setShadow(2, 2, '#000000', 2, true, true).setDepth(9300);
    this.tweens.add({ targets: t, y: y - 42, alpha: 0, duration: 580, onComplete: () => t.destroy() });
  }

  shiftLean(d) {
    if (this.dead || this.won || this.paused) return;
    this.lean = Phaser.Math.Clamp(this.lean + d, -1, 1);
  }

  startReload() {
    if (this.dead || this.won || this.paused) return;
    if (this.reloadingUntil > this.time.now || this.ammo === this.maxAmmo) return;
    this.reloadingUntil = this.time.now + this.reloadDur;
    if (window.GameAudio && window.GameAudio.reload) window.GameAudio.reload();
  }

  fireRevolver() {
    const now = this.time.now;
    if (now < this.reloadingUntil) return;
    if (this.ammo <= 0) { this.startReload(); return; }
    this.ammo -= 1;
    this.shotsFired += 1;
    this.gunKick = 1.0;
    if (window.GameAudio && window.GameAudio.shot) window.GameAudio.shot();
    this.cameras.main.shake(75, 0.004);
    this.muzzle.setAlpha(0.95).setPosition(this.gun.x - 138, this.gun.y - 228).setScale(Phaser.Math.FloatBetween(0.85, 1.25));
    this.tweens.add({ targets: this.muzzle, alpha: 0, duration: 85 });

    // Трассер выстрела + выброс латунной гильзы.
    const tr = this.add.graphics().setDepth(870);
    tr.lineStyle(3, 0xfff0aa, 0.85).lineBetween(this.gun.x - 138, this.gun.y - 228, this.aimX, this.aimY);
    this.tweens.add({ targets: tr, alpha: 0, duration: 110, onComplete: () => tr.destroy() });
    if (this.textures.exists('dot')) {
      const shell = this.add.image(this.gun.x - 42, this.gun.y - 168, 'dot')
        .setDisplaySize(10, 5).setTint(0xffd66b).setDepth(890);
      this.tweens.add({
        targets: shell,
        x: shell.x + Phaser.Math.Between(95, 165),
        y: shell.y - Phaser.Math.Between(65, 115),
        angle: Phaser.Math.Between(360, 720),
        duration: 210, ease: 'Quad.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: shell, y: shell.y + 240, alpha: 0, duration: 300, ease: 'Quad.easeIn',
            onComplete: () => shell.destroy()
          });
        }
      });
    }

    // 1. Сначала можно сбивать летящие бутылки/расписки!
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (Math.hypot(this.aimX - pr.x, this.aimY - pr.y) < 34) {
        this.shotsHit += 1;
        this.combo += 1;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        this.hitMarkerUntil = now + 150;
        this.floatText(pr.x, pr.y, this.combo >= 2 ? `СБИТО! ×${this.combo}` : 'СБИТО!', '#9ee8ff');
        if (window.GameAudio) {
          if (this.combo >= 2 && window.GameAudio.combo) window.GameAudio.combo(this.combo);
          else if (window.GameAudio.hit) window.GameAudio.hit();
        }
        pr.sp.destroy();
        this.projectiles.splice(i, 1);
        if (this.ammo === 0) this.startReload();
        return;
      }
    }

    // 2. Попадание по врагам (ближние проверяются первыми).
    let hit = false;
    let wasCrit = false;
    const sorted = [...this.enemies].sort((a, b) => a.z - b.z);
    for (const e of sorted) {
      const b = e.sp.getBounds();
      if (b.contains(this.aimX, this.aimY)) {
        const crit = this.aimY < b.y + b.height * 0.36;
        wasCrit = crit;
        this.damageEnemy(e, crit ? 1.5 : 1, crit);
        hit = true;
        break;
      }
    }
    if (!hit && this.boss) {
      const b = this.boss.sp.getBounds();
      if (b.contains(this.aimX, this.aimY)) {
        const crit = this.aimY < b.y + b.height * 0.44;
        wasCrit = crit;
        this.damageBoss(crit ? 1.5 : 1, crit);
        hit = true;
      }
    }
    if (hit) {
      this.shotsHit += 1;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.hitMarkerUntil = now + 160;
      if (wasCrit && this.textures.exists('glint')) {
        const sp = this.add.image(this.aimX, this.aimY, 'glint')
          .setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe97a).setDisplaySize(26, 26).setDepth(9280);
        this.tweens.add({ targets: sp, displayWidth: 74, displayHeight: 74, alpha: 0, angle: 45, duration: 220, onComplete: () => sp.destroy() });
      }
      if (window.GameAudio) {
        if (this.combo >= 2 && window.GameAudio.combo) window.GameAudio.combo(this.combo);
        else if (window.GameAudio.hit) window.GameAudio.hit();
      }
    } else {
      this.combo = 0;
    }
    if (this.ammo === 0) this.startReload();
  }

  throwDynamite() {
    const now = this.time.now;
    if (this.dead || this.won || this.paused || now < this.dynCdUntil) return;
    this.dynCdUntil = now + this.dynCdMax;
    const dKey = this.textures.exists(`${this.prefix()}_dynamite`) ? `${this.prefix()}_dynamite` : 'cs_dyn';
    const sp = this.add.image(210, HEIGHT - 80, dKey).setDepth(890);
    if (dKey !== 'cs_dyn') sp.setScale(52 / Math.max(1, sp.height));
    this.dynamites.push({
      sx: 210, sy: HEIGHT - 80, tx: this.aimX, ty: this.aimY,
      t: 0, dur: 0.42, sp
    });
    if (window.GameAudio) window.GameAudio.click();
  }

  explodeDynamite(tx, ty) {
    const r = this.hasHotCat ? 190 : 155;
    const dmg = this.hasHotCat ? 5 : 4;
    if (window.GameAudio) window.GameAudio.blast();
    this.cameras.main.shake(260, 0.016);
    const eKey = `${this.prefix()}_explosion`;
    if (this.textures.exists(eKey)) {
      const boom = this.add.image(tx, ty, eKey).setDisplaySize(48, 48).setDepth(900);
      this.tweens.add({ targets: boom, displayWidth: r * 2.15, displayHeight: r * 2.15, alpha: 0, duration: 380, onComplete: () => boom.destroy() });
      if (this.textures.exists('smoke')) {
        for (let i = 0; i < 4; i++) {
          const sm = this.add.image(tx + Phaser.Math.Between(-36, 36), ty + Phaser.Math.Between(-24, 24), 'smoke')
            .setTint(0x3a2e28).setScale(1.1).setAlpha(0.6).setDepth(898);
          this.tweens.add({ targets: sm, y: sm.y - 70, scale: 3.1, alpha: 0, duration: 640, onComplete: () => sm.destroy() });
        }
      }
    } else {
      const boom = this.add.circle(tx, ty, 24, 0xff9a33, 0.9).setDepth(900);
      this.tweens.add({ targets: boom, scale: r / 24, alpha: 0, duration: 340, onComplete: () => boom.destroy() });
    }

    [...this.enemies].forEach((e) => {
      if (Math.hypot(e.sp.x - tx, e.sp.y - e.sp.height * 0.5 - ty) <= r) {
        this.damageEnemy(e, dmg, true);
      }
    });
    if (this.boss && Math.hypot(this.boss.sp.x - tx, this.boss.sp.y - this.boss.sp.height * 0.5 - ty) <= r + 40) {
      const wasRam = this.boss.ramming;
      this.damageBoss(wasRam ? dmg + 2 : dmg, true);
      if (wasRam) {
        this.boss.ramming = false;
        this.warnLane = null;
        this.boss.nextAtk = this.time.now + 2400;
        this.toast('ТАРАН СОРВАН ДИНАМИТОМ! +2 УРОНА!', 1600);
      }
    }
    this.projectiles = this.projectiles.filter((pr) => {
      if (Math.hypot(pr.x - tx, pr.y - ty) <= r + 20) { pr.sp.destroy(); return false; }
      return true;
    });
  }

  useSpitShield() {
    const now = this.time.now;
    if (this.dead || this.won || this.paused || now < this.spitCdUntil) return;
    this.spitCdUntil = now + 4500;
    if (window.GameAudio) window.GameAudio.smarcha();
    const spKey = `${this.prefix()}_spit`;
    if (this.textures.exists(spKey)) {
      [-1, 0, 1].forEach((dir) => {
        const blob = this.add.image(WIDTH / 2 - 40, HEIGHT - 150, spKey)
          .setAngle(dir * 22 - 90).setScale(0.55).setAlpha(0.95).setDepth(895);
        this.tweens.add({
          targets: blob, x: WIDTH / 2 + dir * 260, y: 240, scale: 1.5, alpha: 0,
          duration: 460, onComplete: () => blob.destroy()
        });
      });
    } else {
      const wave = this.add.ellipse(WIDTH / 2, HEIGHT / 2 + 40, 260, 120, 0xb7df66, 0.58).setDepth(895);
      this.tweens.add({ targets: wave, scaleX: 4.4, scaleY: 3.2, alpha: 0, duration: 420, onComplete: () => wave.destroy() });
    }
    const cleared = this.projectiles.length;
    this.projectiles.forEach((pr) => pr.sp.destroy());
    this.projectiles = [];
    this.enemies.forEach((e) => { e.stunUntil = now + 1300; });
    this.toast(cleared ? `ВЕРБЛЮД ПЛЮНУЛ! Сбито снарядов: ${cleared}!` : 'ХРР-ТЬФУ! Враги ошалели!', 1300);
  }

  damageEnemy(e, dmg, crit) {
    e.hp -= dmg;
    e.sp.setTintFill(0xffffff);
    this.time.delayedCall(70, () => { if (e.sp.active) e.sp.clearTint(); });
    this.floatText(e.sp.x, e.sp.y - e.sp.displayHeight * 0.72, crit ? `КРИТ -${dmg}!` : `-${dmg}`, crit ? '#ffcf5a' : '#ffffff');
    if (e.hp <= 0) {
      this.floatText(e.sp.x, e.sp.y - e.sp.displayHeight * 0.4, 'БУМ!', '#ff7a52');
      e.sp.destroy();
      this.enemies = this.enemies.filter((x) => x !== e);
      this.waveKills += 1;
      this.checkWaveAdvance();
    }
  }

  damageBoss(dmg, crit) {
    if (!this.boss) return;
    this.boss.hp -= dmg;
    this.boss.sp.setTintFill(0xffffff);
    this.time.delayedCall(75, () => { if (this.boss && this.boss.sp.active) this.boss.sp.clearTint(); });
    this.floatText(this.boss.sp.x, this.boss.sp.y - this.boss.sp.displayHeight * 0.8, crit ? `КРИТ -${dmg}!` : `-${dmg}`, '#ff9442');
    if (this.boss.hp <= 0) {
      const bx = this.boss.sp.x;
      const by = this.boss.sp.y - 100;
      this.boss.sp.destroy();
      this.boss = null;
      this.warnLane = null;
      this.bossBarBg.setVisible(false);
      this.bossBar.setVisible(false);
      for (let i = 0; i < 4; i++) {
        this.time.delayedCall(i * 180, () => {
          if (window.GameAudio) window.GameAudio.blast();
          const exKey = `${this.prefix()}_explosion`;
          const ex = bx + Phaser.Math.Between(-90, 90);
          const ey = by + Phaser.Math.Between(-40, 50);
          if (this.textures.exists(exKey)) {
            const b = this.add.image(ex, ey, exKey).setDisplaySize(64, 64).setDepth(920);
            this.tweens.add({ targets: b, displayWidth: 210, displayHeight: 210, alpha: 0, duration: 420, onComplete: () => b.destroy() });
          } else {
            const b = this.add.circle(ex, ey, 26, 0xffaa33, 0.92).setDepth(920);
            this.tweens.add({ targets: b, scale: 3.8, alpha: 0, duration: 360, onComplete: () => b.destroy() });
          }
          if (this.textures.exists('smoke')) {
            const sm = this.add.image(ex, ey - 10, 'smoke').setTint(0x3a2e28).setScale(1.4).setAlpha(0.65).setDepth(918);
            this.tweens.add({ targets: sm, y: sm.y - 80, scale: 3.6, alpha: 0, duration: 750, onComplete: () => sm.destroy() });
          }
        });
      }
      this.time.delayedCall(900, () => this.winChase());
    }
  }

  checkWaveAdvance() {
    if (this.wave === 1 && this.waveKills >= this.waveTarget) {
      this.wave = 2;
      this.waveKills = 0;
      this.waveTarget = 8;
      this.toast('ВОЛНА 2/3: ПРИЕХАЛИ УАЗЫ СОПРОВОЖДЕНИЯ! КИДАЙ ШАШКИ [E/ПКМ]!', 2600);
    } else if (this.wave === 2 && this.waveKills >= this.waveTarget) {
      this.wave = 3;
      this.spawnBoss();
    }
  }

  spawnEnemy() {
    const p = this.prefix();
    const isUaz = this.wave === 2 && Math.random() < 0.34;
    const lane = Phaser.Math.Between(-1, 1);
    const kind = isUaz ? 'uaz' : 'rider';
    const key = kind === 'uaz'
      ? (this.textures.exists(`${p}_uaz_front`) ? `${p}_uaz_front` : 'cs_uaz_fb')
      : (this.textures.exists(`${p}_rider_front`) ? `${p}_rider_front` : 'cs_rider_fb');
    const sp = this.add.image(WIDTH / 2, this.horizonY, key).setOrigin(0.5, 1).setDepth(200);
    this.enemies.push({
      kind, lane, z: 1.0, hp: kind === 'uaz' ? 5 : 2,
      sp, nextShot: this.time.now + Phaser.Math.Between(1200, 2100), stunUntil: 0
    });
  }

  spawnBoss() {
    const p = this.prefix();
    const key = this.textures.exists(`${p}_uaz_front`) ? `${p}_uaz_front` : 'cs_uaz_fb';
    const sp = this.add.image(WIDTH / 2, this.horizonY + 80, key).setOrigin(0.5, 1).setDepth(300);
    const maxHp = 24 + (this.angryAlikhan ? 4 : 0);
    this.boss = {
      sp, maxHp, hp: this.stalledAlikhan ? Math.round(maxHp * 0.75) : maxHp,
      lane: 0, targetLane: 0, xOff: 0, z: 0.44,
      nextAtk: this.time.now + 1800, ramming: false
    };
    this.bossBarBg.setVisible(true);
    this.bossBar.setVisible(true);
    this.toast('БОСС: АЛИХАН — УАЗ «КИДАЛА-469»! УКЛОНЯЙСЯ [A/D] И СРЫВАЙ ТАРАН ШАШКОЙ!', 3000);
  }

  spawnProjectile(sx, sy, targetLane) {
    const bKey = this.textures.exists(`${this.prefix()}_bottle`) ? `${this.prefix()}_bottle` : 'cs_bottle';
    const sp = this.add.image(sx, sy, bKey).setDepth(600);
    if (bKey !== 'cs_bottle') sp.setScale(44 / Math.max(1, sp.height));
    this.projectiles.push({
      x: sx, y: sy, sx, sy, targetLane,
      t: 0, dur: 1.25, sp
    });
  }

  takeDamage(msg) {
    if (this.time.now < this.invulnUntil || this.dead || this.won) return;
    this.hp -= 1;
    this.combo = 0;
    this.invulnUntil = this.time.now + 950;
    this.cameras.main.shake(260, 0.015);
    if (this.hitFlash) {
      this.hitFlash.setAlpha(0.36);
      this.tweens.add({ targets: this.hitFlash, alpha: 0, duration: 280 });
    }
    if (window.GameAudio) window.GameAudio.fail();
    if (msg) this.toast(msg, 1200);
    if (this.hp <= 0) this.failChase();
  }

  drawRoad() {
    const ox = -this.leanX;
    if (this.roadCtx && this.roadImgSrc) {
      const ctx = this.roadCtx;
      const cw = 640;
      const ch = this.roadHalfH;
      const img = this.roadImgSrc;
      const iw = img.width;
      const ih = img.height;
      ctx.fillStyle = '#5c3c1e';
      ctx.fillRect(0, 0, cw, ch);
      const edgeW = Math.max(8, Math.floor(iw * 0.14));
      for (let sy = 0; sy < ch; sy++) {
        const t = sy / Math.max(1, ch - 1);
        const z = 1 - Math.pow(t, 0.66);
        const roadHalfW = (44 + t * 580) * 0.5;
        const drawW = (roadHalfW * 2) / 0.68;
        const cx = cw / 2 + ox * 0.5 * (0.25 + t * 0.75);
        const leftX = cx - drawW / 2;
        const rightX = cx + drawW / 2;
        const vCoord = ((z * 3.4 + this.scrollZ * 0.5) % 1 + 1) % 1;
        const srcY = Math.min(ih - 2, Math.floor(vCoord * ih));
        if (leftX > 0) ctx.drawImage(img, 0, srcY, edgeW, 2, 0, sy, Math.ceil(leftX + 2), 1);
        if (rightX < cw) ctx.drawImage(img, iw - edgeW, srcY, edgeW, 2, Math.floor(rightX - 1), sy, Math.ceil(cw - rightX + 2), 1);
        ctx.drawImage(img, 0, srcY, iw, 2, leftX, sy, drawW, 1);
      }
      const haze = ctx.createLinearGradient(0, 0, 0, 32);
      haze.addColorStop(0, 'rgba(196,126,64,0.48)');
      haze.addColorStop(1, 'rgba(196,126,64,0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, cw, 32);
      this.roadCanvas.refresh();
    } else {
      const g = this.roadGfx;
      g.clear();
      for (let i = 0; i < 24; i++) {
        const zF = 1 - i / 24;
        const zN = 1 - (i + 1) / 24;
        const tF = Math.pow(1 - zF, 1.5);
        const tN = Math.pow(1 - zN, 1.5);
        const yF = this.horizonY + tF * (HEIGHT - this.horizonY);
        const yN = this.horizonY + tN * (HEIGHT - this.horizonY) + 1;
        const hwF = 44 + tF * 580;
        const hwN = 44 + tN * 580;
        const band = Math.floor((zF * 10 + this.scrollZ) % 2) === 0;
        g.fillStyle(band ? 0x6b4826 : 0x5c3c1e, 1).fillRect(0, yF, WIDTH, yN - yF);
        g.fillStyle(band ? 0x875f36 : 0x77512c, 1);
        g.fillPoints([
          { x: WIDTH / 2 + ox - hwF, y: yF },
          { x: WIDTH / 2 + ox + hwF, y: yF },
          { x: WIDTH / 2 + ox + hwN, y: yN },
          { x: WIDTH / 2 + ox - hwN, y: yN }
        ], true);
      }
    }
    this.warnGfx.clear();
    if (this.warnLane !== null) {
      const pulse = 0.25 + 0.22 * Math.sin(this.simTime * 22);
      const laneCenter = this.warnLane * 0.64;
      this.warnGfx.fillStyle(0xff2c22, pulse);
      this.warnGfx.fillPoints([
        { x: WIDTH / 2 + ox + (laneCenter - 0.32) * 44, y: this.horizonY },
        { x: WIDTH / 2 + ox + (laneCenter + 0.32) * 44, y: this.horizonY },
        { x: WIDTH / 2 + ox + (laneCenter + 0.32) * 624, y: HEIGHT },
        { x: WIDTH / 2 + ox + (laneCenter - 0.32) * 624, y: HEIGHT }
      ], true);
    }
  }

  drawCrosshair(now) {
    const g = this.aimGfx;
    g.clear();
    const x = this.aimX;
    const y = this.aimY;
    const readyDyn = now >= this.dynCdUntil;
    const spread = 14 + Math.round(this.gunKick * 12);
    const arm = 9;
    const col = now < this.hitMarkerUntil ? 0xff4444 : (readyDyn ? 0xffe07a : 0xdfe6ee);
    g.lineStyle(3, 0x0a0808, 0.65);
    g.strokeRect(x - spread - 1, y - spread - 1, spread * 2 + 2, spread * 2 + 2);
    g.lineStyle(2, col, 0.96);
    // 4 тактических уголка + насечки прицела
    g.lineBetween(x - spread, y - spread, x - spread + arm, y - spread);
    g.lineBetween(x - spread, y - spread, x - spread, y - spread + arm);
    g.lineBetween(x + spread, y - spread, x + spread - arm, y - spread);
    g.lineBetween(x + spread, y - spread, x + spread, y - spread + arm);
    g.lineBetween(x - spread, y + spread, x - spread + arm, y + spread);
    g.lineBetween(x - spread, y + spread, x - spread, y + spread - arm);
    g.lineBetween(x + spread, y + spread, x + spread - arm, y + spread);
    g.lineBetween(x + spread, y + spread, x + spread, y + spread - arm);
    g.lineBetween(x - spread - 9, y, x - spread + 3, y);
    g.lineBetween(x + spread - 3, y, x + spread + 9, y);
    g.lineBetween(x, y - spread - 9, x, y - spread + 3);
    g.lineBetween(x, y + spread - 3, x, y + spread + 9);
    g.fillStyle(col, 1).fillRect(x - 2, y - 2, 4, 4);
    if (now < this.hitMarkerUntil) {
      g.lineStyle(3, 0xff4444, 1);
      g.lineBetween(x - 10, y - 10, x - 4, y - 4);
      g.lineBetween(x + 10, y - 10, x + 4, y - 4);
      g.lineBetween(x - 10, y + 10, x - 4, y + 4);
      g.lineBetween(x + 10, y + 10, x + 4, y + 4);
    }
    if (now < this.reloadingUntil) {
      const frac = 1 - (this.reloadingUntil - now) / this.reloadDur;
      g.lineStyle(3, 0xffb347, 1).beginPath().arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac).strokePath();
    }
  }

  update(time, delta) {
    if (this.dead || this.won || this.paused) return;
    const dt = Math.min(0.05, delta / 1000);
    this.simTime += dt;
    this.scrollZ = (this.scrollZ + 4.4 * dt) % 2;

    if (this.reloadingUntil && time >= this.reloadingUntil) {
      this.reloadingUntil = 0;
      this.ammo = this.maxAmmo;
    }

    // Уклон в седле и параллакс горизонта.
    const targetLeanX = this.lean * 135;
    this.leanX += (targetLeanX - this.leanX) * Math.min(1, dt * 9);
    this.steppeBg.tilePositionX = this.leanX * 0.45 + Math.sin(this.simTime * 0.4) * 14;
    const bob = Math.sin(this.simTime * 11) * 7;
    this.camelHead.setPosition(220 - this.leanX * 0.25, HEIGHT + 18 + bob);

    // Анимация руки с револьвером.
    this.gunKick = Math.max(0, this.gunKick - dt * 6);
    const reloadDip = time < this.reloadingUntil ? 120 : 0;
    this.gun.setPosition(
      WIDTH - 160 + (this.aimX - WIDTH / 2) * 0.12 - this.leanX * 0.18,
      HEIGHT + 28 + bob * 0.65 + this.gunKick * 34 + reloadDip
    ).setAngle(-this.gunKick * 12 + (this.aimX - WIDTH / 2) * 0.015);

    this.drawRoad();

    // Псевдо-3D движение степных валунов и саксаула вдоль обочины.
    (this.props3d || []).forEach((pr) => {
      pr.z -= 0.36 * dt;
      if (pr.z <= 0.02) pr.z += 1.0;
      const t = Math.pow(1 - pr.z, 1.45);
      const y = this.horizonY + t * (HEIGHT - this.horizonY);
      const hw = 44 + t * 580;
      const x = WIDTH / 2 - this.leanX * (0.25 + t * 0.75) + pr.laneOff * hw;
      const ph = Math.max(18, 170 * Math.max(0.14, t));
      const asp = pr.sp.width / Math.max(1, pr.sp.height);
      pr.sp.setPosition(x, y + 6).setDisplaySize(ph * asp, ph).setDepth(Math.round(60 + (1 - pr.z) * 420));
    });

    // Клубы степной пыли и дым из капота повреждённого УАЗа Алихана.
    this.dustTimer -= dt;
    if (this.dustTimer <= 0 && this.textures.exists('smoke')) {
      this.dustTimer = 0.22;
      const side = Math.random() < 0.5 ? -1 : 1;
      const puff = this.add.image(WIDTH / 2 - this.leanX + side * Phaser.Math.Between(140, 320), this.horizonY + 46, 'smoke')
        .setTint(0xd8a86a).setScale(0.75).setAlpha(0.28).setDepth(-120);
      this.tweens.add({
        targets: puff, x: puff.x + side * 120, y: HEIGHT - 80, scale: 3.4, alpha: 0,
        duration: 950, onComplete: () => puff.destroy()
      });
    }
    if (this.boss && this.boss.hp < this.boss.maxHp * 0.75 && this.textures.exists('smoke')) {
      this.bossSmokeTimer -= dt;
      if (this.bossSmokeTimer <= 0) {
        this.bossSmokeTimer = 0.14;
        const sm = this.add.image(this.boss.sp.x + Phaser.Math.Between(-24, 24), this.boss.sp.y - this.boss.sp.displayHeight * 0.45, 'smoke')
          .setTint(0x28201e).setScale(0.9).setAlpha(0.55).setDepth(390);
        this.tweens.add({
          targets: sm, y: sm.y - 95, scale: 2.6, alpha: 0,
          duration: 720, onComplete: () => sm.destroy()
        });
      }
    }

    // Волны врагов.
    if (this.wave <= 2) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.length < (this.wave === 1 ? 3 : 4)) {
        this.spawnEnemy();
        this.spawnTimer = this.wave === 1 ? 1.55 : 1.35;
      }
    }

    // Обновление обычных врагов.
    this.enemies = this.enemies.filter((e) => {
      const stunned = time < e.stunUntil;
      if (!stunned) e.z -= (e.kind === 'uaz' ? 0.12 : 0.16) * dt;
      if (e.z <= 0.14) {
        this.takeDamage('ЧАБАН ВРЕЗАЛСЯ В ВЕРБЛЮДА!');
        e.sp.destroy();
        return false;
      }
      const t = Math.pow(1 - e.z, 1.45);
      const y = this.horizonY + t * (HEIGHT - this.horizonY);
      const hw = 44 + t * 560;
      const x = WIDTH / 2 - this.leanX + e.lane * 0.62 * hw;
      const drawH = Math.max(30, (e.kind === 'uaz' ? 210 : 185) * Math.max(0.22, t));
      const asp = e.sp.width / Math.max(1, e.sp.height);
      e.sp.setPosition(x, y).setDisplaySize(drawH * asp, drawH).setDepth(Math.round(150 + (1 - e.z) * 500));
      if (!stunned && time >= e.nextShot && e.z < 0.85) {
        e.nextShot = time + Phaser.Math.Between(1800, 2900);
        this.spawnProjectile(x, y - drawH * 0.55, e.lane);
      }
      return true;
    });

    // Обновление босса Алихана.
    if (this.boss) {
      const b = this.boss;
      b.xOff += (b.targetLane * 0.62 - b.xOff) * Math.min(1, dt * 3.8);
      const t = Math.pow(1 - b.z, 1.45);
      const y = this.horizonY + t * (HEIGHT - this.horizonY);
      const hw = 44 + t * 560;
      const x = WIDTH / 2 - this.leanX + b.xOff * hw;
      const drawH = Math.max(110, 250 * Math.max(0.45, t));
      const asp = b.sp.width / Math.max(1, b.sp.height);
      b.sp.setPosition(x, y + bob * 0.4).setDisplaySize(drawH * asp, drawH).setDepth(380);
      this.bossBar.width = Math.max(2, Math.round(436 * Math.max(0, b.hp / b.maxHp)));

      if (!b.ramming && time >= b.nextAtk) {
        if (Math.random() < 0.45) {
          b.ramming = true;
          b.targetLane = this.lean;
          this.warnLane = b.targetLane;
          this.warnUntil = time + 1250;
          this.toast('АЛИХАН ИДЁТ НА ТАРАН! УКЛОНИСЬ [A/D] ИЛИ ШАШКОЙ [E/ПКМ]!', 1200);
        } else {
          b.targetLane = Phaser.Math.Between(-1, 1);
          this.spawnProjectile(x - 30, y - drawH * 0.6, b.targetLane);
          this.spawnProjectile(x + 30, y - drawH * 0.6, Phaser.Math.Clamp(b.targetLane + (Math.random() < 0.5 ? -1 : 1), -1, 1));
          b.nextAtk = time + (this.angryAlikhan ? 1650 : 2100);
        }
      } else if (b.ramming) {
        b.z = Math.max(0.14, b.z - (time >= this.warnUntil ? 1.15 : 0.04) * dt);
        if (b.z <= 0.16) {
          if (Math.abs(this.lean - b.targetLane) < 0.5) this.takeDamage('ТАРАН УАЗА АЛИХАНА!');
          b.ramming = false;
          this.warnLane = null;
          b.z = 0.44;
          b.nextAtk = time + 2000;
        }
      }
    }

    // Динамитные шашки в полёте.
    this.dynamites = this.dynamites.filter((d) => {
      d.t += dt / d.dur;
      if (d.t >= 1) { d.sp.destroy(); this.explodeDynamite(d.tx, d.ty); return false; }
      const x = Phaser.Math.Linear(d.sx, d.tx, d.t);
      const y = Phaser.Math.Linear(d.sy, d.ty, d.t) - Math.sin(d.t * Math.PI) * 140;
      d.sp.setPosition(x, y).setAngle(d.t * 420).setScale(1.2 - d.t * 0.5);
      return true;
    });

    // Снаряды (бутылки кумыса).
    this.projectiles = this.projectiles.filter((pr) => {
      pr.t += dt / pr.dur;
      if (pr.t >= 1) {
        if (pr.targetLane === this.lean) this.takeDamage('ПРИЛЕТЕЛО БУТЫЛКОЙ КУМЫСА!');
        pr.sp.destroy();
        return false;
      }
      const endX = WIDTH / 2 + (pr.targetLane - this.lean) * 185;
      pr.x = Phaser.Math.Linear(pr.sx, endX, pr.t);
      pr.y = Phaser.Math.Linear(pr.sy, HEIGHT - 110, pr.t) - Math.sin(pr.t * Math.PI) * 90;
      pr.sp.setPosition(pr.x, pr.y).setAngle(pr.t * 540).setScale(0.35 + pr.t * 0.95);
      return true;
    });

    this.drawCrosshair(time);
    this.refreshHud(time);
  }

  refreshHud(now) {
    const hearts = '♥'.repeat(Math.max(0, this.hp)) + '♡'.repeat(Math.max(0, this.maxHp - this.hp));
    this.hpTxt.setText(`ДЕД: ${hearts}`);
    this.ammoTxt.setText(now < this.reloadingUntil ? 'ПЕРЕЗАРЯДКА…' : `БАРАБАН: ${'●'.repeat(this.ammo)}${'○'.repeat(this.maxAmmo - this.ammo)}`);
    this.waveTxt.setText(this.wave === 3 ? 'БОСС: АЛИХАН — УАЗ «КИДАЛА-469»' : `ВОЛНА ${this.wave}/3  •  СБИТО: ${this.waveKills}/${this.waveTarget}`);
    const dL = Math.max(0, Math.ceil((this.dynCdUntil - now) / 1000));
    const sL = Math.max(0, Math.ceil((this.spitCdUntil - now) / 1000));
    this.cdTxt.setText(`[E/ПКМ]Шашка:${dL ? dL + 'с' : 'ОК'}  [Пробел]Плевок:${sL ? sL + 'с' : 'ОК'}`);
    const acc = this.shotsFired ? Math.round((this.shotsHit / this.shotsFired) * 100) : 100;
    this.accTxt.setText(`Точность: ${acc}%`);
    if (this.comboTxt) {
      if (this.combo >= 2) {
        this.comboTxt.setText(`COMBO ×${this.combo}`).setVisible(true)
          .setColor(this.combo >= 5 ? '#ff9442' : '#ffe47a');
      } else {
        this.comboTxt.setVisible(false);
      }
    }
  }

  failChase() {
    this.dead = true;
    this.input.setDefaultCursor('default');
    if (this.ctx && this.ctx.state) this.ctx.state._runDeaths = (this.ctx.state._runDeaths || 0) + 1;
    if (window.GameAudio) window.GameAudio.fail();
    if (window.GameTracker) window.GameTracker.track('death', { levelId: this.ctx.level.id, sceneId: this.config.id, payload: { reason: 'camel_shooter' } });
    this.overlayBg.setVisible(true);
    this.overlayTitle.setText('АЛИХАН СБИЛ ВЕРБЛЮДА!').setColor('#ff7a7a').setVisible(true);
    this.overlaySub.setText('Нажми R или Пробел, чтобы отстреляться заново').setVisible(true);
  }

  winChase() {
    this.won = true;
    this.input.setDefaultCursor('default');
    const acc = this.shotsFired ? (this.shotsHit / this.shotsFired) * 100 : 100;
    if ((this.hp === this.maxHp || acc >= 55) && window.GameUI) {
      window.GameUI.unlockAchievement('steppe_sharpshooter');
    }
    applyState(this.ctx.state, { flags: ['дед_спасён'] });
    this.overlayBg.setVisible(true);
    this.overlayTitle.setText('УАЗ АЛИХАНА УШЁЛ В КЮВЕТ!').setColor('#ffe07a').setVisible(true);
    this.overlaySub.setText(`Точность: ${Math.round(acc)}% • Саня Кумысыч в команде!`).setVisible(true);
    this.time.delayedCall(2400, () => this.leaveScene());
  }

  leaveScene() {
    if (this.finishSent) return;
    this.finishSent = true;
    this.input.setDefaultCursor('default');
    if (this.config.next) startSceneById(this, this.ctx, this.config.next);
    else if (this.index + 1 < (this.ctx.level.scenes || []).length) startSceneAt(this, this.ctx, this.index + 1);
    else this.scene.start('menu', { manifest: this.ctx.manifest, levels: this.ctx.levels });
  }
};
