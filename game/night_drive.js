'use strict';

/**
 * Псевдо-3D ночная гонка на Четырке Листра (стиль OutRun, вид сзади).
 * A/D — руль, W/S — газ/тормоз, Пробел/Shift — нитро (разбивает ямы),
 * E — дальний свет и клаксон (пугает лосей и будит Листра), Esc/P — пауза.
 */
window.NightDrive = class NightDrive extends Phaser.Scene {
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
    const base = '../levels/listr/scenes/scene5/layers';
    const layers = Object.assign({
      forest: `${base}/road_forest_bg.png`,
      pothole: `${base}/hazard_pothole.png`,
      log: `${base}/hazard_log.png`,
      deer: `${base}/hazard_deer.png`,
      oncoming: `${base}/oncoming_lada.png`,
      highwayTex: `${base}/highway_tex.png`,
      pine: `${base}/night_pine.png`,
      roadSign: `${base}/roadside_sign.png`,
      moon: `${base}/night_moon.png`,
      carRear: `${base}/chetyrka_rear_hq.png`,
      turnChevron: `${base}/turn_chevron.png`
    }, this.config.layers || {});
    Object.entries(layers).forEach(([id, url]) => {
      const k = `${p}_${id}`;
      if (!this.textures.exists(k)) this.load.image(k, url);
    });
  }

  makeFallbackTextures() {
    if (!this.textures.exists('nd_beam')) {
      const tex = this.textures.createCanvas('nd_beam', 320, 260);
      const ctx = tex.getContext();
      const grad = ctx.createLinearGradient(0, 260, 0, 0);
      grad.addColorStop(0.0, 'rgba(255, 240, 185, 0.72)');
      grad.addColorStop(0.45, 'rgba(255, 226, 140, 0.28)');
      grad.addColorStop(1.0, 'rgba(255, 210, 110, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(118, 260);
      ctx.lineTo(202, 260);
      ctx.lineTo(318, 0);
      ctx.lineTo(2, 0);
      ctx.closePath();
      ctx.fill();
      tex.refresh();
    }
    if (!this.textures.exists('nd_oncoming_fb')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x1b2436, 1).fillRect(6, 14, 76, 44);
      g.fillStyle(0x3a4f75, 1).fillRect(14, 4, 60, 18);
      g.fillStyle(0xfff1b0, 1).fillCircle(16, 40, 8).fillCircle(72, 40, 8);
      g.fillStyle(0x10131c, 1).fillRect(8, 54, 16, 10).fillRect(64, 54, 16, 10);
      g.generateTexture('nd_oncoming_fb', 88, 66);
      g.destroy();
    }
  }

  roadCurveAt(d) {
    const seg = Math.floor(d / 180) % 6;
    const targets = [0, 0.85, 0, -0.95, 0.72, -1.05];
    return targets[seg];
  }

  projectRoad(z, curve, horizonY) {
    // z in (0..1): 0 = у бампера игрока, 1 = на горизонте
    const t = Math.pow(1 - z, 1.55);
    const y = horizonY + t * (HEIGHT - horizonY);
    const roadHalfW = 28 + t * 525;
    const bend = curve * z * z * 290;
    const cx = WIDTH / 2 + bend;
    return { y, roadHalfW, cx, scale: Math.max(0.08, t) };
  }

  create() {
    this.makeFallbackTextures();
    const p = this.prefix();
    this.horizonY = 266;
    this.goal = Math.max(this.config.distance || 1000, 1550);
    this.dist = 0;
    this.speed = 112; // км/ч
    this.carPos = 0; // -1.25..1.25 (полосы: -0.66, 0, +0.66)
    this.curve = 0;
    this.scrollZ = 0;
    this.simTime = 0;
    this.dead = false;
    this.won = false;
    this.paused = false;
    this.finishSent = false;

    const items = (this.ctx.state && this.ctx.state.items) || [];
    const flags = (this.ctx.state && this.ctx.state.flags) || {};
    this.hasDrive = items.includes('энергетик_драйв');
    this.hasRedBull = items.includes('энергетик_редбулл');
    this.listrFlex = Boolean(flags['листр_на_понте'] || flags['гвоздь_медведем'] || flags['гвоздь_курсыром']);
    this.maxHp = this.hasRedBull ? 2 : 1;
    this.hp = this.maxHp;
    this.drowsy = 0; // 0..100 сонливость Листра
    this.nitroCdMax = Math.max(1500, 3000 - (this.hasDrive ? 500 : 0) - (this.listrFlex ? 500 : 0));
    this.nitroUntil = 0;
    this.nitroCdUntil = 0;
    this.hornUntil = 0;
    this.hornCdUntil = 0;
    this.invulnUntil = 0;
    this.spawnTimer = 0.9;
    this.obstacles = [];
    this.banterDone = {};
    this.banterUntil = 0;

    // Небо, луна и звёзды.
    this.add.rectangle(0, 0, WIDTH, this.horizonY + 12, 0x070d1c).setOrigin(0, 0).setDepth(-500);
    if (this.textures.exists(`${p}_moon`)) {
      const halo = this.textures.exists('glow')
        ? this.add.image(980, 102, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0x7ca8ff).setDisplaySize(130, 130).setAlpha(0.28).setDepth(-492)
        : null;
      this.add.image(980, 102, `${p}_moon`).setDisplaySize(90, 77).setDepth(-491);
      if (halo) this.tweens.add({ targets: halo, displayWidth: { from: 122, to: 146 }, displayHeight: { from: 122, to: 146 }, duration: 2800, yoyo: true, repeat: -1 });
    } else {
      const halo = this.add.circle(980, 98, 44, 0x6f9dff, 0.14).setDepth(-492);
      this.add.circle(980, 98, 22, 0xe4edff, 0.92).setDepth(-491);
      this.tweens.add({ targets: halo, scale: { from: 0.94, to: 1.12 }, duration: 2800, yoyo: true, repeat: -1 });
    }
    for (let i = 0; i < 65; i++) {
      const sx = (i * 197 + 41) % WIDTH;
      const sy = (i * 83 + 17) % (this.horizonY - 95);
      const st = this.add.rectangle(sx, sy, 2, 2, 0xffffff, 0.25 + (i % 5) * 0.13).setDepth(-495);
      this.tweens.add({ targets: st, alpha: 0.08, duration: 900 + (i % 7) * 260, yoyo: true, repeat: -1 });
    }

    // Параллакс-лес на горизонте (сдвигается вбок при поворотах).
    this.forestBg = this.add.tileSprite(0, this.horizonY - 140, WIDTH, 144, `${p}_forest`)
      .setOrigin(0, 0).setTileScale(1, 144 / 260).setDepth(-400);
    // Мягкая дымка сверху/снизу полосы леса, чтобы стык с небом и дорогой не резал глаз.
    if (!this.textures.exists('nd_sky_fade')) {
      const st = this.textures.createCanvas('nd_sky_fade', 4, 48);
      const sctx = st.getContext();
      const sg = sctx.createLinearGradient(0, 0, 0, 48);
      sg.addColorStop(0, 'rgba(7,13,28,0.92)');
      sg.addColorStop(1, 'rgba(7,13,28,0)');
      sctx.fillStyle = sg;
      sctx.fillRect(0, 0, 4, 48);
      st.refresh();
    }
    this.add.image(0, this.horizonY - 140, 'nd_sky_fade').setOrigin(0, 0).setDisplaySize(WIDTH, 48).setDepth(-390);

    // Псевдо-3D текстурированное полотно трассы (scanline projection).
    this.roadGfx = this.add.graphics().setDepth(-205);
    this.roadH = HEIGHT - this.horizonY;
    this.roadHalfH = Math.ceil(this.roadH / 2);
    this.roadTexKey = this.textures.exists(`${p}_highwayTex`) ? `${p}_highwayTex` : null;
    this.roadImgSrc = this.roadTexKey ? this.textures.get(this.roadTexKey).getSourceImage() : null;
    if (this.roadImgSrc) {
      if (this.textures.exists('nd_road_3d')) this.textures.remove('nd_road_3d');
      this.roadCanvas = this.textures.createCanvas('nd_road_3d', 640, this.roadHalfH);
      this.roadCtx = this.roadCanvas.getContext();
      this.roadCtx.imageSmoothingEnabled = false;
      this.roadSprite = this.add.image(0, this.horizonY, 'nd_road_3d')
        .setOrigin(0, 0).setDisplaySize(WIDTH, this.roadH).setDepth(-200);
    }
    this.fxGfx = this.add.graphics().setDepth(900);

    // Свет фар вперёд по дороге.
    this.beam = this.add.image(WIDTH / 2, 540, 'nd_beam')
      .setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(540, 290).setAlpha(0.55).setDepth(280);

    // Задний вид ВАЗ-2114 Листра.
    const carKey = this.textures.exists(`${p}_carRear`) ? `${p}_carRear` : `${p}_car`;
    this.carBaseY = 636;
    this.carShadow = this.textures.exists('shadow')
      ? this.add.image(WIDTH / 2, this.carBaseY + 12, 'shadow').setDisplaySize(236, 36).setAlpha(0.76).setDepth(780)
      : this.add.ellipse(WIDTH / 2, this.carBaseY + 12, 224, 34, 0x04060b, 0.72).setDepth(780);
    this.tailGlowL = this.add.image(WIDTH / 2 - 70, this.carBaseY - 64, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD).setTint(0xff2818).setDisplaySize(86, 54).setAlpha(0.38).setDepth(785);
    this.tailGlowR = this.add.image(WIDTH / 2 + 70, this.carBaseY - 64, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD).setTint(0xff2818).setDisplaySize(86, 54).setAlpha(0.38).setDepth(785);
    this.nitroFlameL = this.add.image(WIDTH / 2 - 48, this.carBaseY + 2, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD).setTint(0x66e6ff).setDisplaySize(38, 66).setAlpha(0).setDepth(790);
    this.nitroFlameR = this.add.image(WIDTH / 2 + 48, this.carBaseY + 2, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD).setTint(0x66e6ff).setDisplaySize(38, 66).setAlpha(0).setDepth(790);
    this.car = this.add.image(WIDTH / 2, this.carBaseY + 14, carKey).setOrigin(0.5, 1).setDepth(800);
    const targetW = 212;
    this.car.setScale(targetW / this.car.width);
    this.nitroSparks = this.textures.exists('dot')
      ? this.add.particles(WIDTH / 2, this.carBaseY + 4, 'dot', {
          lifespan: { min: 140, max: 260 },
          speedY: { min: 70, max: 170 },
          speedX: { min: -40, max: 40 },
          scale: { start: 1.5, end: 0.2 },
          alpha: { start: 0.95, end: 0 },
          tint: [0x99f2ff, 0xffe07a, 0xff7b29],
          blendMode: Phaser.BlendModes.ADD,
          frequency: -1
        }).setDepth(792)
      : null;

    // 14 псевдо-3D придорожных елей + дорожных знаков по обеим обочинам.
    this.pines = [];
    const hasPine = this.textures.exists(`${p}_pine`);
    const hasSign = this.textures.exists(`${p}_roadSign`);
    if (hasPine || hasSign) {
      for (let i = 0; i < 14; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const isSign = hasSign && (i % 5 === 1);
        const key = isSign ? `${p}_roadSign` : `${p}_pine`;
        const laneOff = side * (isSign ? 1.12 : (1.26 + ((i * 37) % 10) * 0.045));
        const sp = this.add.image(WIDTH / 2, this.horizonY, key).setOrigin(0.5, 1).setDepth(120);
        this.pines.push({ z: (i + 1) / 14, laneOff, sp, baseH: isSign ? 168 : 300 });
      }
    }

    // Веки Листра (наползают при сонливости > 45%).
    this.lidTop = this.add.rectangle(0, 0, WIDTH, 1, 0x050308, 0.96).setOrigin(0, 0).setDepth(8800);
    this.lidBot = this.add.rectangle(0, HEIGHT, WIDTH, 1, 0x050308, 0.96).setOrigin(0, 1).setDepth(8800);

    // Знак резкого поворота + вспышка дальнего света встречной машины.
    this.turnSign = this.textures.exists(`${p}_turnChevron`)
      ? this.add.image(WIDTH / 2, 168, `${p}_turnChevron`).setDisplaySize(112, 81).setDepth(9040).setVisible(false)
      : null;
    this.oncomingFlash = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0xfff5c8, 0)
      .setOrigin(0, 0).setBlendMode(Phaser.BlendModes.ADD).setDepth(8750);
    this.mistTimer = 0;

    // HUD сверху.
    this.add.rectangle(0, 0, WIDTH, 68, 0x0c0a0f, 0.92).setOrigin(0, 0).setDepth(9000);
    this.add.rectangle(0, 68, WIDTH, 2, 0x8c6d3b, 0.85).setOrigin(0, 0).setDepth(9001);
    this.hpText = this.add.text(22, 16, '', { fontFamily: 'monospace', fontSize: '20px', color: '#ff8a8a' }).setDepth(9001);
    this.distText = this.add.text(WIDTH / 2, 10, '', { fontFamily: 'monospace', fontSize: '18px', color: '#fff3db' })
      .setOrigin(0.5, 0).setDepth(9001);
    this.add.rectangle(WIDTH / 2 - 190, 38, 380, 10, 0x202430).setOrigin(0, 0).setDepth(9001);
    this.progBar = this.add.rectangle(WIDTH / 2 - 190, 38, 2, 10, 0xf2b949).setOrigin(0, 0).setDepth(9002);

    this.sleepLabel = this.add.text(22, 44, 'СОН ЛИСТРА:', { fontFamily: 'monospace', fontSize: '13px', color: '#a8c2e6' }).setDepth(9001);
    this.add.rectangle(118, 46, 150, 10, 0x1a1d28).setOrigin(0, 0).setDepth(9001);
    this.sleepBar = this.add.rectangle(118, 46, 2, 10, 0x5ea6ff).setOrigin(0, 0).setDepth(9002);

    this.nitroText = this.add.text(WIDTH - 22, 12, '', { fontFamily: 'monospace', fontSize: '14px', color: '#ffd97a' })
      .setOrigin(1, 0).setDepth(9001);
    this.hornText = this.add.text(WIDTH - 22, 34, '', { fontFamily: 'monospace', fontSize: '14px', color: '#9ee8ff' })
      .setOrigin(1, 0).setDepth(9001);

    this.banterBg = this.add.rectangle(WIDTH / 2, 104, 820, 44, 0x0e0c14, 0.9)
      .setStrokeStyle(2, 0xd8a84e).setDepth(9050).setVisible(false);
    this.banterTxt = this.add.text(WIDTH / 2, 104, '', {
      fontFamily: 'monospace', fontSize: '16px', color: '#fff3db', align: 'center', wordWrap: { width: 780 }
    }).setOrigin(0.5).setDepth(9051).setVisible(false);

    const perks = [];
    if (this.hasDrive) perks.push('Drive Me: нитро быстрее');
    if (this.hasRedBull) perks.push('Red Bull: +1 HP, бодрее');
    this.add.text(WIDTH / 2, HEIGHT - 20,
      `A/D — руль  •  W/S — газ/тормоз  •  Пробел — нитро  •  E — дальний/клаксон (будит!)  •  Esc — пауза${perks.length ? '  •  ' + perks.join('  •  ') : ''}`, {
        fontFamily: 'monospace', fontSize: '12px', color: '#c4b8a0'
      }).setOrigin(0.5).setDepth(9001);

    this.overlayBg = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x07060a, 0.78).setDepth(9500).setVisible(false);
    this.overlayTitle = this.add.text(WIDTH / 2, HEIGHT / 2 - 26, '', {
      fontFamily: 'monospace', fontSize: '30px', color: '#ffe07a', align: 'center'
    }).setOrigin(0.5).setDepth(9501).setVisible(false);
    this.overlaySub = this.add.text(WIDTH / 2, HEIGHT / 2 + 28, '', {
      fontFamily: 'monospace', fontSize: '18px', color: '#f0e2cc', align: 'center'
    }).setOrigin(0.5).setDepth(9501).setVisible(false);

    this.keys = this.input.keyboard.addKeys({
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      up: Phaser.Input.Keyboard.KeyCodes.UP,
      down: Phaser.Input.Keyboard.KeyCodes.DOWN,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      w: Phaser.Input.Keyboard.KeyCodes.W,
      s: Phaser.Input.Keyboard.KeyCodes.S
    });
    this.input.keyboard.on('keydown-SPACE', () => this.onSpace());
    this.input.keyboard.on('keydown-SHIFT', () => this.tryNitro());
    this.input.keyboard.on('keydown-E', () => this.tryHorn());
    this.input.keyboard.on('keydown-R', () => { if (this.dead) this.scene.restart(this.data_); });
    this.input.keyboard.on('keydown-ESC', () => this.onPauseKey());
    this.input.keyboard.on('keydown-P', () => this.onPauseKey());
    this.input.keyboard.on('keydown-ENTER', () => { if (this.won) this.leaveScene(); });

    this.events.once('shutdown', () => {
      this.obstacles.forEach((o) => {
        if (o.sp) o.sp.destroy();
        if (o.flares) o.flares.forEach((f) => f.destroy());
      });
      this.obstacles = [];
      (this.pines || []).forEach((tr) => tr.sp && tr.sp.destroy());
      this.pines = [];
    });

    this.showBanter('Листр: «Врубаю ночной режим! Следи за встречкой и не дай мне уснуть за рулём!»');
    this.drawRoad();
    this.updateHud(this.time.now);
  }

  onPauseKey() {
    if (this.won || this.dead) return;
    if (typeof window !== 'undefined' && window.GameUI) {
      this.paused = true;
      this.tweens.pauseAll();
      window.GameUI.openPause({
        sceneTitle: this.config.title || 'Ночная трасса домой',
        characters: ['listr', 'cabj', 'gumus'],
        onResume: () => { this.paused = false; this.tweens.resumeAll(); },
        onRestart: () => { this.tweens.resumeAll(); this.scene.restart(this.data_); },
        onMenu: () => { this.tweens.resumeAll(); this.scene.start('menu', { manifest: this.ctx.manifest, levels: this.ctx.levels }); }
      });
    }
  }

  onSpace() {
    if (this.dead) { this.scene.restart(this.data_); return; }
    if (this.won) { this.leaveScene(); return; }
    this.tryNitro();
  }

  tryNitro() {
    if (this.dead || this.won || this.paused) return;
    const now = this.time.now;
    if (now < this.nitroCdUntil) return;
    this.nitroUntil = now + 950;
    this.nitroCdUntil = now + this.nitroCdMax;
    this.drowsy = Math.max(0, this.drowsy - 24);
    this.cameras.main.shake(150, 0.005);
    if (window.GameAudio) window.GameAudio.blast();
  }

  tryHorn() {
    if (this.dead || this.won || this.paused) return;
    const now = this.time.now;
    if (now < this.hornCdUntil) return;
    this.hornUntil = now + 950;
    this.hornCdUntil = now + 2600;
    this.drowsy = Math.max(0, this.drowsy - 38);
    if (window.GameAudio && window.GameAudio.horn) window.GameAudio.horn();
    let scared = 0;
    this.obstacles.forEach((ob) => {
      if (ob.kind === 'deer' && !ob.scared && ob.z > 0.14) {
        ob.scared = true;
        ob.scareDir = ob.lane >= 0 ? 1 : -1;
        scared += 1;
      }
    });
    if (scared) this.showBanter('Листр: «БЭЭЭЭП! Лось свалил в лес!»');
  }

  showBanter(text) {
    this.banterTxt.setText(text).setVisible(true);
    this.banterBg.setVisible(true);
    this.banterUntil = this.time.now + 3200;
  }

  spawnHazard() {
    const p = this.prefix();
    const lanes = [-0.66, 0, 0.66];
    const progress = Phaser.Math.Clamp(this.dist / this.goal, 0, 1);
    const pool = ['pothole', 'log', 'deer', 'oncoming', 'oncoming'];
    if (progress < 0.15) pool.length = 3; // первые 200м — разгон без встречки
    const pick = () => pool[Phaser.Math.Between(0, pool.length - 1)];
    const count = progress > 0.42 && Math.random() < 0.45 ? 2 : 1;
    Phaser.Utils.Array.Shuffle(lanes);

    for (let i = 0; i < count; i++) {
      const kind = pick();
      const lane = lanes[i];
      let tex = `${p}_${kind}`;
      if (!this.textures.exists(tex)) {
        if (kind === 'oncoming') tex = 'nd_oncoming_fb';
        else continue;
      }
      const sp = this.add.image(WIDTH / 2, this.horizonY, tex).setOrigin(0.5, 1).setDepth(100);
      const flares = kind === 'oncoming'
        ? (this.textures.exists('glow')
            ? [
                this.add.image(WIDTH / 2, this.horizonY, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff0b0).setAlpha(0.8).setDepth(101),
                this.add.image(WIDTH / 2, this.horizonY, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff0b0).setAlpha(0.8).setDepth(101)
              ]
            : [
                this.add.circle(WIDTH / 2, this.horizonY, 20, 0xfff0a8, 0.65).setBlendMode(Phaser.BlendModes.ADD).setDepth(101),
                this.add.circle(WIDTH / 2, this.horizonY, 20, 0xfff0a8, 0.65).setBlendMode(Phaser.BlendModes.ADD).setDepth(101)
              ])
        : null;
      this.obstacles.push({ kind, lane, z: 1.0, sp, flares, scared: false, scareDir: 1 });
    }
  }

  drawRoad() {
    if (this.roadCtx && this.roadImgSrc) {
      const ctx = this.roadCtx;
      const cw = 640;
      const ch = this.roadHalfH;
      const img = this.roadImgSrc;
      const iw = img.width;
      const ih = img.height;
      ctx.fillStyle = '#070c0a';
      ctx.fillRect(0, 0, cw, ch);
      const edgeW = Math.max(8, Math.floor(iw * 0.14));
      for (let sy = 0; sy < ch; sy++) {
        const t = sy / Math.max(1, ch - 1);
        const z = 1 - Math.pow(t, 0.64);
        const roadHalfW = (28 + t * 525) * 0.5;
        const bend = this.curve * z * z * 145;
        const cx = cw / 2 + bend;
        // 68% центра текстуры — асфальт, по 16% по краям — гравий/обочина
        const drawW = (roadHalfW * 2) / 0.68;
        const leftX = cx - drawW / 2;
        const rightX = cx + drawW / 2;
        const vCoord = ((z * 3.8 + this.scrollZ * 0.5) % 1 + 1) % 1;
        const srcY = Math.min(ih - 2, Math.floor(vCoord * ih));
        if (leftX > 0) ctx.drawImage(img, 0, srcY, edgeW, 2, 0, sy, Math.ceil(leftX + 2), 1);
        if (rightX < cw) ctx.drawImage(img, iw - edgeW, srcY, edgeW, 2, Math.floor(rightX - 1), sy, Math.ceil(cw - rightX + 2), 1);
        ctx.drawImage(img, 0, srcY, iw, 2, leftX, sy, drawW, 1);
      }
      // Тонкий ночной туман у линии горизонта
      const mist = ctx.createLinearGradient(0, 0, 0, 62);
      mist.addColorStop(0, 'rgba(10,16,28,0.92)');
      mist.addColorStop(1, 'rgba(10,16,28,0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, 0, cw, 62);
      this.roadCanvas.refresh();
      return;
    }
    const g = this.roadGfx;
    g.clear();
    const strips = 44;
    for (let i = 0; i < strips; i++) {
      const zFar = 1 - i / strips;
      const zNear = 1 - (i + 1) / strips;
      const a = this.projectRoad(zFar, this.curve, this.horizonY);
      const b = this.projectRoad(zNear, this.curve, this.horizonY);
      const band = Math.floor((zFar * 14 + this.scrollZ) % 2) === 0;

      // Тёмные обочины
      g.fillStyle(band ? 0x0e1913 : 0x0a130e, 1);
      g.fillRect(0, a.y, WIDTH, b.y - a.y + 1);

      // Красная/белая поребрик-полоса
      g.fillStyle(band ? 0x3b2226 : 0x7b8290, 0.72);
      g.fillPoints([
        { x: a.cx - a.roadHalfW * 1.06, y: a.y },
        { x: a.cx + a.roadHalfW * 1.06, y: a.y },
        { x: b.cx + b.roadHalfW * 1.06, y: b.y + 1 },
        { x: b.cx - b.roadHalfW * 1.06, y: b.y + 1 }
      ], true);

      // Асфальт
      g.fillStyle(band ? 0x1a1e28 : 0x141720, 1);
      g.fillPoints([
        { x: a.cx - a.roadHalfW, y: a.y },
        { x: a.cx + a.roadHalfW, y: a.y },
        { x: b.cx + b.roadHalfW, y: b.y + 1 },
        { x: b.cx - b.roadHalfW, y: b.y + 1 }
      ], true);

      // Белые крайние линии
      g.lineStyle(Math.max(1, b.scale * 4), 0xcfd6e2, 0.68);
      g.lineBetween(a.cx - a.roadHalfW * 0.96, a.y, b.cx - b.roadHalfW * 0.96, b.y + 1);
      g.lineBetween(a.cx + a.roadHalfW * 0.96, a.y, b.cx + b.roadHalfW * 0.96, b.y + 1);

      // Пунктир 3 полос
      if (band) {
        g.lineStyle(Math.max(1, b.scale * 3.5), 0xe6d7a8, 0.6);
        [-0.33, 0.33].forEach((lx) => {
          g.lineBetween(a.cx + a.roadHalfW * lx, a.y, b.cx + b.roadHalfW * lx, b.y + 1);
        });
      }

      // Столбики-отражатели по краям дороги
      if (band && i % 4 === 2) {
        const pw = Math.max(2, b.scale * 8);
        const ph = Math.max(4, b.scale * 34);
        [-1.16, 1.16].forEach((side) => {
          const px = b.cx + b.roadHalfW * side;
          g.fillStyle(0xd8dde8, 0.85).fillRect(px - pw / 2, b.y - ph, pw, ph);
          g.fillStyle(side < 0 ? 0xff4242 : 0xffcc55, 1).fillRect(px - pw / 2, b.y - ph, pw, ph * 0.25);
        });
      }
    }
  }

  update(time, delta) {
    if (this.dead || this.won || this.paused) return;
    const dt = Math.min(0.05, delta / 1000);
    this.simTime += dt;
    const nitro = time < this.nitroUntil;
    const horn = time < this.hornUntil;

    // Управление скоростью и рулём.
    const braking = this.keys.s.isDown || this.keys.down.isDown;
    const gas = this.keys.w.isDown || this.keys.up.isDown;
    const steer = (this.keys.d.isDown || this.keys.right.isDown ? 1 : 0) -
                  (this.keys.a.isDown || this.keys.left.isDown ? 1 : 0);

    const targetSpeed = nitro ? 235 : (braking ? 72 : (gas ? 185 : 138));
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * (braking ? 5.2 : 2.6));
    const offRoad = Math.abs(this.carPos) > 0.96;
    if (offRoad && !nitro) {
      this.speed = Math.max(68, this.speed - 95 * dt);
      this.cameras.main.shake(40, 0.0028);
    }

    // Поворот дороги и центробежный снос.
    const targetCurve = this.roadCurveAt(this.dist);
    this.curve += (targetCurve - this.curve) * Math.min(1, dt * 1.45);
    const lookCurve = this.roadCurveAt(this.dist + 95);
    if (this.turnSign) {
      if (Math.abs(lookCurve) > 0.42) {
        const blink = Math.floor(this.simTime * 5) % 2 === 0;
        this.turnSign.setVisible(true)
          .setFlipX(lookCurve < 0)
          .setX(lookCurve > 0 ? WIDTH - 148 : 148)
          .setAlpha(blink ? 0.98 : 0.42);
      } else {
        this.turnSign.setVisible(false);
      }
    }
    this.mistTimer -= dt;
    if (this.mistTimer <= 0 && this.textures.exists('smoke')) {
      this.mistTimer = 0.28;
      const side = Math.random() < 0.5 ? -1 : 1;
      const mf = this.add.image(WIDTH / 2 + side * Phaser.Math.Between(90, 280), this.horizonY + 26, 'smoke')
        .setTint(0x9cb4d4).setScale(0.9).setAlpha(0.16).setDepth(140);
      this.tweens.add({
        targets: mf, x: mf.x + side * 260, y: HEIGHT - 90, scale: 3.8, alpha: 0,
        duration: 850, onComplete: () => mf.destroy()
      });
    }
    const speedNorm = this.speed / 185;
    this.carPos += steer * 1.85 * dt;
    this.carPos -= this.curve * speedNorm * speedNorm * 0.85 * dt;
    this.carPos = Phaser.Math.Clamp(this.carPos, -1.25, 1.25);

    this.dist = Math.min(this.goal, this.dist + (this.speed / 3.6) * dt);
    this.scrollZ = (this.scrollZ + (this.speed / 24) * dt) % 2;
    this.forestBg.tilePositionX += this.curve * this.speed * 1.25 * dt;

    // Сонливость Листра.
    const drowsyRate = (this.speed < 95 ? 6.5 : 4.2) * (this.hasRedBull ? 0.75 : 1);
    this.drowsy = Math.min(100, this.drowsy + drowsyRate * dt);
    if (this.drowsy >= 100) {
      this.drowsy = 42;
      this.hp -= 1;
      this.invulnUntil = time + 950;
      this.cameras.main.shake(260, 0.014);
      if (window.GameAudio) window.GameAudio.fail();
      this.showBanter('Листр клюнул носом!! Жми [E] клаксон или [Пробел] нитро!');
      if (this.hp <= 0) { this.failDrive('ЛИСТР УСНУЛ ЗА РУЛЁМ!'); return; }
    }
    const lidAmt = this.drowsy > 45 ? ((this.drowsy - 45) / 55) * 145 : 0;
    this.lidTop.setDisplaySize(WIDTH, Math.max(1, lidAmt));
    this.lidBot.setDisplaySize(WIDTH, Math.max(1, lidAmt));

    this.drawRoad();

    // Позиция Четырки, фар и стопарей.
    const carScreenX = WIDTH / 2 + this.carPos * 395;
    const bounce = Math.sin(this.simTime * (14 + speedNorm * 14)) * (offRoad ? 3.5 : 1.5);
    this.car.setPosition(carScreenX, this.carBaseY + 14 + bounce).setAngle(steer * 4.5 + this.curve * 2);
    this.carShadow.setPosition(carScreenX, this.carBaseY + 12);
    this.tailGlowL.setPosition(carScreenX - 66, this.carBaseY - 46).setAlpha(braking ? 0.92 : 0.3);
    this.tailGlowR.setPosition(carScreenX + 66, this.carBaseY - 46).setAlpha(braking ? 0.92 : 0.3);
    this.beam.setPosition(carScreenX + this.curve * 40, this.carBaseY - 62)
      .setDisplaySize(horn ? 760 : 540, horn ? 360 : 280)
      .setAlpha(horn ? 0.85 : 0.52);
    const fl = nitro ? (0.72 + Math.sin(this.simTime * 55) * 0.22) : 0;
    this.nitroFlameL.setPosition(carScreenX - 42, this.carBaseY + 6).setAlpha(fl).setScale(1, nitro ? (0.9 + Math.random() * 0.45) : 0.5);
    this.nitroFlameR.setPosition(carScreenX + 42, this.carBaseY + 6).setAlpha(fl).setScale(1, nitro ? (0.9 + Math.random() * 0.45) : 0.5);
    if (nitro && this.nitroSparks) {
      this.nitroSparks.emitParticleAt(carScreenX - 42, this.carBaseY + 8, 1);
      this.nitroSparks.emitParticleAt(carScreenX + 42, this.carBaseY + 8, 1);
    }
    this.car.setAlpha(time < this.invulnUntil ? (Math.floor(time / 85) % 2 ? 0.35 : 1) : 1);

    // Псевдо-3D движение елей вдоль дороги.
    const baseRate = this.speed / 230;
    (this.pines || []).forEach((tr) => {
      tr.z -= baseRate * dt;
      if (tr.z <= 0.01) tr.z += 1.0;
      const pr = this.projectRoad(Math.max(0.01, tr.z), this.curve, this.horizonY);
      const tx = pr.cx + tr.laneOff * pr.roadHalfW;
      const th = Math.max(22, (tr.baseH || 300) * pr.scale);
      const asp = tr.sp.width / Math.max(1, tr.sp.height);
      tr.sp.setPosition(tx, pr.y + 8).setDisplaySize(th * asp, th).setDepth(Math.round(80 + (1 - tr.z) * 650));
    });

    // Линии скорости в нитро.
    this.fxGfx.clear();
    if (nitro) {
      this.fxGfx.lineStyle(2, 0xffe49c, 0.38);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + this.simTime * 5;
        const r1 = 130 + ((this.simTime * 600 + i * 70) % 260);
        this.fxGfx.lineBetween(
          WIDTH / 2 + Math.cos(ang) * r1, this.horizonY + 60 + Math.sin(ang) * r1 * 0.5,
          WIDTH / 2 + Math.cos(ang) * (r1 + 85), this.horizonY + 60 + Math.sin(ang) * (r1 + 85) * 0.5
        );
      }
    }

    // Спавн и движение 3D-препятствий.
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.dist < this.goal - 120) {
      this.spawnHazard();
      const progress = Phaser.Math.Clamp(this.dist / this.goal, 0, 1);
      this.spawnTimer = Phaser.Math.Clamp(1.05 - progress * 0.44, 0.52, 1.05);
    }

    const destroyOb = (ob) => {
      if (ob.sp) ob.sp.destroy();
      if (ob.flares) ob.flares.forEach((f) => f.destroy());
    };
    this.obstacles = this.obstacles.filter((ob) => {
      ob.z -= (ob.kind === 'oncoming' ? baseRate * 1.48 : baseRate) * dt;
      if (ob.scared) ob.lane += ob.scareDir * 1.9 * dt;
      if (ob.kind === 'oncoming' && !ob.flashed && ob.z < 0.16 && ob.z > 0.04 && Math.abs(ob.lane - this.carPos) < 0.95) {
        ob.flashed = true;
        if (this.oncomingFlash) {
          this.oncomingFlash.setAlpha(0.28);
          this.tweens.add({ targets: this.oncomingFlash, alpha: 0, duration: 240 });
        }
      }
      if (ob.z <= -0.05) { destroyOb(ob); return false; }

      const pr = this.projectRoad(Math.max(0.01, ob.z), this.curve, this.horizonY);
      const sx = pr.cx + ob.lane * pr.roadHalfW;
      const baseH = ob.kind === 'oncoming' ? 148 : (ob.kind === 'deer' ? 142 : (ob.kind === 'log' ? 76 : 64));
      const drawH = Math.max(10, baseH * pr.scale);
      const aspect = ob.sp.width / Math.max(1, ob.sp.height);
      const drawW = drawH * aspect;
      const dp = Math.round(100 + (1 - ob.z) * 650);
      ob.sp.setPosition(sx, pr.y).setDisplaySize(drawW, drawH).setDepth(dp);
      if (ob.flares) {
        const fy = pr.y - drawH * 0.42;
        const fr = Math.max(14, 78 * pr.scale);
        ob.flares[0].setPosition(sx - drawW * 0.31, fy).setDepth(dp + 1);
        ob.flares[1].setPosition(sx + drawW * 0.31, fy).setDepth(dp + 1);
        if (ob.flares[0].setDisplaySize) {
          ob.flares[0].setDisplaySize(fr, fr);
          ob.flares[1].setDisplaySize(fr, fr);
        } else {
          ob.flares[0].setRadius(fr * 0.5);
          ob.flares[1].setRadius(fr * 0.5);
        }
      }

      // Проверка столкновения у бампера игрока.
      if (ob.z < 0.13 && ob.z > 0.01 && Math.abs(ob.lane - this.carPos) < (ob.kind === 'pothole' ? 0.34 : 0.38)) {
        if (ob.kind === 'pothole' && nitro) {
          this.showBanter('НИТРО! Перелетели яму на Четырке!');
          destroyOb(ob);
          return false;
        }
        if (time >= this.invulnUntil) {
          this.hp -= 1;
          this.invulnUntil = time + 950;
          this.speed = Math.max(76, this.speed * 0.6);
          this.cameras.main.shake(240, 0.014);
          if (window.GameAudio) window.GameAudio.fail();
          destroyOb(ob);
          if (this.hp <= 0) this.failDrive(ob.kind === 'oncoming' ? 'ЛОБОВОЕ НА НОЧНОЙ ТРАССЕ!' : 'ЧЕТЫРКА ЗАГЛОХЛА НА ТРАССЕ');
          return false;
        }
      }
      return true;
    });

    if (this.dist >= 280 && !this.banterDone[280]) {
      this.banterDone[280] = true;
      this.showBanter('Кабж: «Поворот! Встречка с дальним прёт прямо в лоб!»');
    } else if (this.dist >= 760 && !this.banterDone[760]) {
      this.banterDone[760] = true;
      this.showBanter('Гумус: «Листр, глаза слипаются! Жми [E] — клаксон разбудит!»');
    } else if (this.dist >= 1180 && !this.banterDone[1180]) {
      this.banterDone[1180] = true;
      this.showBanter('Листр: «Вон уже огни города! Доезжаем — и сразу за бургером!»');
    }
    if (this.banterUntil && time > this.banterUntil) {
      this.banterUntil = 0;
      this.banterBg.setVisible(false);
      this.banterTxt.setVisible(false);
    }

    this.updateHud(time);
    if (this.dist >= this.goal) this.winDrive();
  }

  updateHud(time) {
    const hearts = '♥'.repeat(Math.max(0, this.hp)) + '♡'.repeat(Math.max(0, this.maxHp - this.hp));
    this.hpText.setText(`ЧЕТЫРКА: ${hearts}`);
    this.distText.setText(`${Math.floor(this.dist)} / ${this.goal} м  •  ${Math.round(this.speed)} км/ч`);
    this.progBar.width = Math.max(2, Math.round(380 * Phaser.Math.Clamp(this.dist / this.goal, 0, 1)));
    this.sleepBar.width = Math.max(2, Math.round(150 * (this.drowsy / 100)));
    this.sleepBar.fillColor = this.drowsy > 70 ? 0xff4c4c : (this.drowsy > 45 ? 0xf2b949 : 0x5ea6ff);
    const nL = Math.max(0, (this.nitroCdUntil - time) / 1000);
    const hL = Math.max(0, (this.hornCdUntil - time) / 1000);
    this.nitroText.setText(nL > 0 ? `НИТРО [ПРОБЕЛ]: ${nL.toFixed(1)}с` : 'НИТРО [ПРОБЕЛ]: ГОТОВО');
    this.hornText.setText(hL > 0 ? `ДАЛЬНИЙ [E]: ${hL.toFixed(1)}с` : 'ДАЛЬНИЙ [E]: ГОТОВО');
  }

  failDrive(msg) {
    this.dead = true;
    if (this.ctx && this.ctx.state) this.ctx.state._runDeaths = (this.ctx.state._runDeaths || 0) + 1;
    if (window.GameAudio) window.GameAudio.fail();
    if (window.GameTracker) {
      window.GameTracker.track('death', { levelId: this.ctx.level.id, sceneId: this.config.id, payload: { reason: 'night_drive_3d' } });
    }
    this.overlayBg.setVisible(true);
    this.overlayTitle.setText(msg || 'ЧЕТЫРКА ЗАГЛОХЛА НА ТРАССЕ').setColor('#ff7a7a').setVisible(true);
    this.overlaySub.setText('Нажми R или Пробел, чтобы поехать заново').setVisible(true);
  }

  winDrive() {
    this.won = true;
    if (this.hp === this.maxHp && window.GameUI) window.GameUI.unlockAchievement('no_hit_drive');
    applyState(this.ctx.state, { flags: ['уровень_пройден'] });
    this.overlayBg.setVisible(true);
    this.overlayTitle.setText('ДОБРАЛИСЬ ДО ГОРОДА!').setColor('#ffe07a').setVisible(true);
    this.overlaySub.setText('Уровень пройден! Нажми Enter, чтобы вернуться в меню').setVisible(true);
    this.time.delayedCall(2600, () => this.leaveScene());
  }

  leaveScene() {
    if (this.finishSent) return;
    this.finishSent = true;
    if (this.config.exit && this.config.exit.to === '') finishLevelOrMenu(this, this.ctx);
    else startSceneAt(this, this.ctx, this.index + 1);
  }
};
