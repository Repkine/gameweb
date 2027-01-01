'use strict';

/**
 * Хардкорная мини-игра «Прорыв с тележками» (уровень Гоши).
 * 4 полосы ночной Ленты, инерционные сцепленные тележки, бабки, поломойки,
 * 3-полосные стены коробок и скользкие лужи. На трассе лежит 12-й энергон (Red Devil).
 */
window.CartRush = class CartRush extends Phaser.Scene {
  init(data) {
    this.data_ = data;
    this.ctx = {
      manifest: data.manifest,
      levels: data.levels,
      level: data.level,
      state: data.state
    };
    this.config = data.config || {};
    this.index = data.index;
  }

  prefix() {
    return `${this.ctx.level.id}_${this.index}`;
  }

  preload() {
    const p = this.prefix();
    const layers = this.config.layers || {};
    const assets = [
      ['aisleBg', layers.aisleBg || '../levels/gosha/scenes/scene2/layers/lenta_aisle_bg.png'],
      ['aisleSign', layers.aisleSign || '../levels/gosha/scenes/scene2/layers/hanging_aisle_sign.png'],
      ['floorTex', layers.floorTex || '../levels/gosha/scenes/scene2/layers/lenta_floor_tex.png'],
      ['explosion', layers.explosion || '../levels/ded/scenes/scene3/layers/explosion_burst.png'],
      ['spit', layers.spit || '../levels/gumus/scenes/scene5/layers/smarcha_blob.png'],
      ['wall', layers.wall || '../levels/gosha/scenes/scene2/layers/crate_wall.png'],
      ['puddle', layers.puddle || '../levels/gosha/scenes/scene2/layers/spill_puddle.png'],
      ['cart', layers.cart || this.config.cartSprite || '../levels/gosha/scenes/scene1/layers/four_carts.png'],
      ['babka', layers.babka || this.config.babkaSprite || '../levels/gosha/scenes/scene2/layers/cart_babka.png'],
      ['scrubber', layers.scrubber || this.config.scrubberSprite || '../levels/gosha/scenes/scene2/layers/floor_scrubber.png'],
      ['red_devil', layers.red_devil || '../levels/gosha/items/red_devil.png'],
      ['arch', layers.checkout_arch || '../levels/gosha/scenes/scene2/layers/checkout_arch.png']
    ];
    assets.forEach(([k, path]) => {
      const key = `${p}_${k}`;
      if (!this.textures.exists(key)) this.load.image(key, path);
    });
  }

  makeTextures() {
    if (!this.textures.exists('cr_floor')) {
      const tex = this.textures.createCanvas('cr_floor', 128, 128);
      const ctx = tex.getContext();
      ctx.fillStyle = '#181920';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#1f212a';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillRect(64, 64, 64, 64);
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.strokeRect(0, 0, 64, 64);
      ctx.strokeRect(64, 64, 64, 64);
      tex.refresh();
    }
    if (!this.textures.exists('cr_wall')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x5c3e26, 1).fillRect(0, 0, 64, 62);
      g.lineStyle(3, 0x26180f, 1).strokeRect(1, 1, 62, 60);
      g.fillStyle(0x825937, 1).fillRect(6, 6, 52, 22);
      g.fillStyle(0xd9a852, 0.7).fillRect(24, 6, 16, 50);
      g.fillStyle(0xc83e2b, 0.85).fillRect(10, 34, 44, 18);
      g.generateTexture('cr_wall', 64, 62);
      g.destroy();
    }
    if (!this.textures.exists('cr_puddle')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x285a82, 0.78).fillEllipse(38, 18, 72, 30);
      g.fillStyle(0x6ec6ff, 0.42).fillEllipse(32, 13, 36, 12);
      g.generateTexture('cr_puddle', 76, 36);
      g.destroy();
    }
    if (!this.textures.exists('cr_babka_fb')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x3a2a38, 1).fillCircle(38, 22, 14);
      g.fillStyle(0xe8c4a0, 1).fillCircle(32, 24, 8);
      g.fillStyle(0x2c222a, 1).fillRect(26, 34, 24, 34);
      g.lineStyle(3, 0xbec8d4, 1).strokeRect(4, 34, 24, 24);
      g.fillStyle(0x6e7886, 1).fillCircle(8, 62, 5).fillCircle(24, 62, 5);
      g.generateTexture('cr_babka_fb', 56, 70);
      g.destroy();
    }
    if (!this.textures.exists('cr_scrubber_fb')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xc79b22, 1).fillRect(8, 22, 72, 34);
      g.fillStyle(0x353b45, 1).fillRect(4, 48, 80, 14);
      g.fillStyle(0x636c7a, 1).fillRect(48, 8, 22, 22);
      g.fillStyle(0xff7722, 1).fillCircle(58, 6, 6);
      g.generateTexture('cr_scrubber_fb', 88, 66);
      g.destroy();
    }
    if (!this.textures.exists('cr_cart_fb')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x4a5260, 0.9).fillRect(10, 16, 128, 36);
      g.lineStyle(3, 0xcad4e2, 1).strokeRect(10, 16, 128, 36);
      g.fillStyle(0xebeef2, 1).fillCircle(42, 18, 13).fillCircle(74, 16, 14).fillCircle(108, 18, 12);
      g.fillStyle(0x8e3b2e, 1).fillRect(18, 10, 22, 20);
      g.fillStyle(0x282d38, 1).fillCircle(26, 56, 7).fillCircle(66, 56, 7).fillCircle(116, 56, 7);
      g.generateTexture('cr_cart_fb', 150, 66);
      g.destroy();
    }
  }

  create() {
    this.makeTextures();
    const p = this.prefix();
    this.lanes = [292, 392, 492, 592];
    this.lane = 1;
    this.cartX = 250;
    this.cartY = this.lanes[this.lane];
    this.goal = this.config.distance || 1200;
    this.dist = 0;
    this.dead = false;
    this.won = false;
    this.paused = false;
    this.simTime = 0;
    this.waveNum = 0;
    this.spawnTimer = 1.05;
    this.lastWallTime = -10;
    this.energySpawned = false;
    this.obstacles = [];

    const items = (this.ctx.state && this.ctx.state.items) || [];
    this.hasWhiteMonster = items.includes('энергетик_монстр_белый');
    this.hasRedDevil = items.includes('энергетик_реддевил');
    this.maxHp = this.hasWhiteMonster ? 3 : 2;
    this.hp = this.maxHp;
    this.invulnUntil = 0;
    this.dashUntil = 0;
    this.dashCdUntil = 0;
    this.smokeCdUntil = 0;
    this.blastCdUntil = 0;
    this.smarchaCdUntil = 0;

    // Фон ночной Ленты (пиксель-арт стеллажи с гирляндами + холодные блики на плитке).
    this.add.rectangle(0, 0, WIDTH, 238, 0x0b0c12).setOrigin(0, 0).setDepth(-500);
    if (this.textures.exists(`${p}_aisleBg`)) {
      this.shelfBg = this.add.tileSprite(0, 56, WIDTH, 184, `${p}_aisleBg`)
        .setOrigin(0, 0).setTileScale(1, 184 / 260).setDepth(-480);
    } else {
      this.shelfBg = this.add.tileSprite(0, 128, WIDTH, 108, 'cr_wall')
        .setOrigin(0, 0).setTint(0x3a3f4d).setAlpha(0.7).setDepth(-480);
    }
    this.aisleSigns = [];
    if (this.textures.exists(`${p}_aisleSign`)) {
      for (let i = 0; i < 3; i++) {
        const sg = this.add.image(i * 520 + 240, 62, `${p}_aisleSign`)
          .setOrigin(0.5, 0).setScale(0.76).setDepth(-470);
        this.aisleSigns.push(sg);
      }
    }
    const fKey = this.textures.exists(`${p}_floorTex`) ? `${p}_floorTex` : 'cr_floor';
    this.floorBg = this.add.tileSprite(0, 236, WIDTH, 412, fKey).setOrigin(0, 0).setDepth(-450);
    this.lightPools = [];
    if (this.textures.exists('glow')) {
      for (let i = 0; i < 4; i++) {
        const pool = this.add.image(i * 360 + 180, 440, 'glow')
          .setTint(0x7cb6ff).setDisplaySize(360, 440).setAlpha(0.11)
          .setBlendMode(Phaser.BlendModes.ADD).setDepth(-430);
        this.lightPools.push(pool);
      }
    }
    this.lanes.forEach((ly, i) => {
      if (i > 0) this.add.rectangle(0, ly - 50, WIDTH, 2, 0x5c6882, 0.35).setOrigin(0, 0).setDepth(-440);
    });
    this.fxGfx = this.add.graphics().setDepth(840);
    if (typeof makeVignetteTexture === 'function') {
      makeVignetteTexture(this, 'cr_vignette', WIDTH, HEIGHT);
      this.add.image(0, 0, 'cr_vignette').setOrigin(0, 0).setAlpha(0.42).setDepth(8850);
    }
    this.add.rectangle(0, 648, WIDTH, HEIGHT - 648, 0x07060a).setOrigin(0, 0).setDepth(800);

    // Тележки Гоши.
    const cKey = this.textures.exists(`${p}_cart`) ? `${p}_cart` : 'cr_cart_fb';
    this.cartShadow = this.textures.exists('shadow')
      ? this.add.image(this.cartX, this.cartY + 12, 'shadow').setDisplaySize(168, 30).setAlpha(0.62).setDepth(this.cartY - 2)
      : this.add.ellipse(this.cartX, this.cartY + 12, 152, 26, 0x000000, 0.5).setDepth(this.cartY - 2);
    this.dashSparks = this.textures.exists('dot')
      ? this.add.particles(this.cartX, this.cartY, 'dot', {
          lifespan: { min: 130, max: 240 },
          speedX: { min: -220, max: -90 },
          speedY: { min: -40, max: 18 },
          scale: { start: 1.4, end: 0.2 },
          alpha: { start: 0.95, end: 0 },
          tint: [0xfff08a, 0xffaa33, 0xff5a1a],
          blendMode: Phaser.BlendModes.ADD,
          frequency: -1
        }).setDepth(this.cartY + 2)
      : null;
    this.cart = this.add.image(this.cartX, this.cartY, cKey).setOrigin(0.5, 0.86).setDepth(this.cartY);
    if (this.cart.width > 190) this.cart.setScale(176 / this.cart.width);

    // Анимированный Гоша, толкающий сцепку из 4 тележек сзади.
    const goshaTex = this.textures.exists('gosha_walk_side_0') ? 'gosha_walk_side_0'
      : (this.textures.exists('gosha_idle_side') ? 'gosha_idle_side' : 'gosha_idle_down');
    this.gosha = null;
    this.goshaShadow = null;
    if (this.textures.exists(goshaTex)) {
      this.goshaOffsetX = Math.round(this.cart.displayWidth * 0.48) + 20;
      const gx = this.cartX - this.goshaOffsetX;
      this.goshaShadow = this.textures.exists('shadow')
        ? this.add.image(gx, this.cartY + 12, 'shadow').setDisplaySize(54, 18).setAlpha(0.56).setDepth(this.cartY - 3)
        : this.add.ellipse(gx, this.cartY + 12, 46, 14, 0x000000, 0.46).setDepth(this.cartY - 3);
      this.gosha = this.add.sprite(gx, this.cartY + 6, goshaTex)
        .setOrigin(0.5, 0.92).setDepth(this.cartY - 1);
      this.goshaScale = 104 / Math.max(1, this.gosha.height);
      this.gosha.setScale(this.goshaScale);
      if (this.anims.exists('gosha_walk_side')) {
        this.gosha.play('gosha_walk_side');
        this.gosha.anims.timeScale = 1.25;
      }
    }

    // Финишная арка «КАССА 24/7», подъезжает с правой стороны в конце прорыва.
    this.finishArch = null;
    if (this.textures.exists(`${p}_arch`)) {
      this.finishArch = this.add.image(WIDTH + 280, 628, `${p}_arch`)
        .setOrigin(0.5, 1).setDisplaySize(288, 396).setDepth(790).setVisible(false);
    }

    // HUD.
    this.add.rectangle(0, 0, WIDTH, 64, 0x0c0a0f, 0.92).setOrigin(0, 0).setDepth(9000);
    this.add.rectangle(0, 64, WIDTH, 2, 0x8c6d3b, 0.85).setOrigin(0, 0).setDepth(9001);
    this.hpTxt = this.add.text(22, 18, '', { fontFamily: 'monospace', fontSize: '20px', color: '#ff8a8a' }).setDepth(9001);
    this.distTxt = this.add.text(WIDTH / 2, 18, '', { fontFamily: 'monospace', fontSize: '19px', color: '#ebc575' }).setOrigin(0.5, 0).setDepth(9001);
    this.cdTxt = this.add.text(WIDTH - 22, 20, '', { fontFamily: 'monospace', fontSize: '14px', color: '#b6c8e0' }).setOrigin(1, 0).setDepth(9001);
    this.banner = this.add.text(WIDTH / 2, 74, '', {
      fontFamily: 'monospace', fontSize: '16px', color: '#ffe5a3', backgroundColor: '#120e12ee',
      padding: { x: 12, y: 5 }
    }).setOrigin(0.5, 0).setDepth(9200).setVisible(false);
    this.add.text(WIDTH / 2, HEIGHT - 30,
      'W/S — полоса  •  Пробел — рывок  •  1 — дым Кабжа  •  2 — шашка Деда  •  3 — смарча Гумуса  •  Esc — пауза', {
        fontFamily: 'monospace', fontSize: '13px', color: '#a89d8a'
      }).setOrigin(0.5).setDepth(9001);

    this.toast('ПРОРЫВ К КАССЕ! Удерживай 4 тележки — на 760м ждёт Red Devil!', 2800);

    this.input.keyboard.removeAllListeners();
    this.input.keyboard.on('keydown-W', () => this.shiftLane(-1));
    this.input.keyboard.on('keydown-UP', () => this.shiftLane(-1));
    this.input.keyboard.on('keydown-S', () => this.shiftLane(1));
    this.input.keyboard.on('keydown-DOWN', () => this.shiftLane(1));
    this.input.keyboard.on('keydown-SPACE', () => this.tryDash());
    this.input.keyboard.on('keydown-ONE', () => this.castSmoke());
    this.input.keyboard.on('keydown-TWO', () => this.castBlast());
    this.input.keyboard.on('keydown-THREE', () => this.castSmarcha());
    this.input.keyboard.on('keydown-R', () => { if (this.dead) this.scene.restart(this.data_); });
    this.input.keyboard.on('keydown-ESC', () => this.onEsc());
    this.input.keyboard.on('keydown-P', () => this.onEsc());
    this.refreshHud(this.time.now);
  }

  onEsc() {
    if (this.won) return;
    if (this.dead) { this.scene.start('menu', { manifest: this.ctx.manifest, levels: this.ctx.levels }); return; }
    if (typeof window !== 'undefined' && window.GameUI) {
      this.paused = true;
      this.tweens.pauseAll();
      window.GameUI.openPause({
        sceneTitle: this.config.title || 'Прорыв с тележками',
        characters: ['gosha', 'cabj', 'ded', 'gumus'],
        onResume: () => { this.paused = false; this.tweens.resumeAll(); },
        onRestart: () => { this.tweens.resumeAll(); this.scene.restart(this.data_); },
        onMenu: () => { this.tweens.resumeAll(); this.scene.start('menu', { manifest: this.ctx.manifest, levels: this.ctx.levels }); }
      });
    }
  }

  toast(text, ms) {
    this.banner.setText(text).setVisible(true);
    if (this.toastTimer) this.toastTimer.remove(false);
    this.toastTimer = this.time.delayedCall(ms || 1800, () => { if (this.banner.active) this.banner.setVisible(false); });
  }

  shiftLane(d) {
    if (this.dead || this.won || this.paused) return;
    this.lane = Phaser.Math.Clamp(this.lane + d, 0, this.lanes.length - 1);
  }

  tryDash() {
    if (this.dead) { this.scene.restart(this.data_); return; }
    if (this.won || this.paused) return;
    const now = this.time.now;
    if (now < this.dashCdUntil) return;
    this.dashUntil = now + 380;
    this.invulnUntil = Math.max(this.invulnUntil, now + 420);
    this.dashCdUntil = now + 2200;
    if (window.GameAudio) {
      if (window.GameAudio.dash) window.GameAudio.dash();
      else window.GameAudio.click();
    }
    this.toast('ТАРАН! Лужи нипочём!', 800);
  }

  castSmoke() {
    const now = this.time.now;
    if (this.dead || this.won || this.paused || now < this.smokeCdUntil) return;
    this.smokeCdUntil = now + 5000;
    if (window.GameAudio) window.GameAudio.smoke();
    if (this.textures.exists('vfx_smoke') || this.textures.exists('smoke')) {
      const sk = this.textures.exists('vfx_smoke') ? 'vfx_smoke' : 'smoke';
      for (let i = 0; i < 6; i++) {
        const startX = this.cartX + 60 + i * 42;
        const startY = 290 + (i % 3) * 118;
        const puff = this.add.image(startX, startY, sk)
          .setTint(i % 2 ? 0xcad4e0 : 0xa8b6c8)
          .setDisplaySize(sk === 'vfx_smoke' ? 116 : 64, sk === 'vfx_smoke' ? 96 : 52)
          .setAngle(Phaser.Math.Between(-24, 24))
          .setAlpha(0.76).setDepth(850);
        this.tweens.add({
          targets: puff, x: startX + 540,
          displayWidth: sk === 'vfx_smoke' ? 210 : 120,
          displayHeight: sk === 'vfx_smoke' ? 170 : 96,
          angle: puff.angle + (i % 2 ? 25 : -25),
          alpha: 0, duration: 1050, ease: 'Cubic.Out',
          onComplete: () => puff.destroy()
        });
      }
    } else {
      const cloud = this.add.circle(this.cartX + 260, HEIGHT / 2, 160, 0xcad4e0, 0.44).setDepth(850);
      this.tweens.add({ targets: cloud, x: WIDTH + 120, alpha: 0, duration: 520, onComplete: () => cloud.destroy() });
    }
    let hit = 0;
    this.obstacles = this.obstacles.filter((o) => {
      if (o.kind === 'babka' && o.x > this.cartX - 40) { o.sp.destroy(); hit++; return false; }
      return true;
    });
    this.toast(hit ? `Кабж разогнал бабок (${hit})!` : 'Дым пущен!', 1200);
  }

  castBlast() {
    const now = this.time.now;
    if (this.dead || this.won || this.paused || now < this.blastCdUntil) return;
    this.blastCdUntil = now + 5500;
    if (window.GameAudio) window.GameAudio.blast();
    this.cameras.main.shake(180, 0.011);
    let hit = 0;
    this.obstacles = this.obstacles.filter((o) => {
      if (o.kind === 'wall' && o.x > this.cartX - 20) {
        const exKey = `${this.prefix()}_explosion`;
        if (this.textures.exists(exKey)) {
          const boom = this.add.image(o.x, o.y - 26, exKey).setDisplaySize(54, 54).setDepth(860);
          this.tweens.add({ targets: boom, displayWidth: 165, displayHeight: 165, alpha: 0, duration: 320, onComplete: () => boom.destroy() });
        } else {
          const boom = this.add.circle(o.x, o.y, 18, 0xffaa33, 0.85).setDepth(860);
          this.tweens.add({ targets: boom, scale: 3.4, alpha: 0, duration: 280, onComplete: () => boom.destroy() });
        }
        if (this.textures.exists('dot')) {
          const em = this.add.particles(o.x, o.y - 20, 'dot', {
            lifespan: { min: 220, max: 420 },
            speed: { min: 65, max: 185 },
            gravityY: 260,
            scale: { start: 1.6, end: 0.3 },
            alpha: { start: 0.95, end: 0 },
            tint: [0xffd066, 0x9c6d42, 0x5c3e26],
            frequency: -1
          }).setDepth(862);
          em.explode(14, 0, 0);
          this.time.delayedCall(460, () => em.destroy());
        }
        o.sp.destroy(); hit++; return false;
      }
      return true;
    });
    this.toast(hit ? 'Дед взорвал пирамиду коробок!' : 'Шашка Деда взорвалась!', 1200);
  }

  castSmarcha() {
    const now = this.time.now;
    if (this.dead || this.won || this.paused || now < this.smarchaCdUntil) return;
    this.smarchaCdUntil = now + 5000;
    if (typeof HorrorAudio !== 'undefined' && HorrorAudio.smarcha) HorrorAudio.smarcha();
    let hit = 0;
    this.obstacles = this.obstacles.filter((o) => {
      if (o.kind === 'scrubber' && o.x > this.cartX - 20 && o.laneIdx === this.lane) {
        const spKey = `${this.prefix()}_spit`;
        if (this.textures.exists(spKey)) {
          const sp = this.add.image(this.cartX + 40, this.cartY - 18, spKey).setScale(0.45).setDepth(860);
          this.tweens.add({ targets: sp, x: o.x, y: o.y - 24, scale: 0.72, alpha: 0, duration: 320, onComplete: () => sp.destroy() });
        } else {
          const sp = this.add.ellipse(o.x, o.y, 68, 30, 0xb7df66, 0.85).setDepth(860);
          this.tweens.add({ targets: sp, alpha: 0, scale: 1.5, duration: 400, onComplete: () => sp.destroy() });
        }
        o.sp.destroy(); hit++; return false;
      }
      return true;
    });
    this.toast(hit ? 'Гумус обездвижил поломойку!' : 'Хрр-тьфу мимо полосы!', 1100);
  }

  spawnWave() {
    const p = this.prefix();
    this.waveNum += 1;
    const isWall = this.dist >= 160 && this.waveNum % 4 === 0 && (this.simTime - this.lastWallTime >= 3.2);
    if (isWall) {
      this.lastWallTime = this.simTime;
      const open = Phaser.Math.Between(0, 3);
      [0, 1, 2, 3].forEach((laneIdx) => {
        if (laneIdx === open) return;
        const y = this.lanes[laneIdx];
        const wTex = this.textures.exists(`${p}_wall`) ? `${p}_wall` : 'cr_wall';
        const sp = this.add.image(WIDTH + 90, y, wTex).setOrigin(0.5, 0.85).setDepth(y);
        if (wTex === 'cr_wall') sp.setDisplaySize(72, 68);
        else sp.setScale(80 / Math.max(1, sp.height));
        this.obstacles.push({ kind: 'wall', laneIdx, x: WIDTH + 90, y, sp });
      });
      return;
    }
    const open = Phaser.Math.Between(0, 3);
    const pool = [0, 1, 2, 3].filter((l) => l !== open);
    Phaser.Utils.Array.Shuffle(pool);
    const cnt = this.dist > 550 ? 2 : (this.waveNum % 2 === 0 ? 2 : 1);
    const types = ['babka', 'scrubber', 'puddle', 'babka'];
    pool.slice(0, cnt).forEach((laneIdx, idx) => {
      const kind = types[Phaser.Math.Between(0, types.length - 1)];
      const x = WIDTH + 90 + idx * 55;
      const y = this.lanes[laneIdx];
      let tex = this.textures.exists(`${p}_puddle`) ? `${p}_puddle` : 'cr_puddle';
      if (kind === 'babka') tex = this.textures.exists(`${p}_babka`) ? `${p}_babka` : 'cr_babka_fb';
      if (kind === 'scrubber') tex = this.textures.exists(`${p}_scrubber`) ? `${p}_scrubber` : 'cr_scrubber_fb';
      const sp = this.add.image(x, y, tex).setOrigin(0.5, 0.86).setDepth(y);
      if (kind === 'babka' && sp.height > 102) sp.setScale(94 / sp.height);
      if (kind === 'scrubber' && sp.height > 88) sp.setScale(80 / sp.height);
      if (kind === 'puddle' && tex !== 'cr_puddle') sp.setScale(56 / Math.max(1, sp.height)).setDepth(y - 12);
      this.obstacles.push({ kind, laneIdx, x, y, sp });
    });
  }

  refreshHud(now) {
    const hearts = '♥'.repeat(Math.max(0, this.hp)) + '♡'.repeat(Math.max(0, this.maxHp - this.hp));
    this.hpTxt.setText(`ТЕЛЕЖКИ: ${hearts}`);
    this.distTxt.setText(`ДО КАССЫ: ${Math.max(0, Math.round(this.goal - this.dist))} м`);
    const s = Math.max(0, Math.ceil((this.smokeCdUntil - now) / 1000));
    const b = Math.max(0, Math.ceil((this.blastCdUntil - now) / 1000));
    const g = Math.max(0, Math.ceil((this.smarchaCdUntil - now) / 1000));
    this.cdTxt.setText(`[1]Дым:${s ? s + 'с' : 'ОК'} [2]Шашка:${b ? b + 'с' : 'ОК'} [3]Смарча:${g ? g + 'с' : 'ОК'}`);
  }

  fail() {
    this.dead = true;
    if (this.gosha && this.gosha.anims) this.gosha.anims.stop();
    if (this.ctx && this.ctx.state) this.ctx.state._runDeaths = (this.ctx.state._runDeaths || 0) + 1;
    if (window.GameAudio) window.GameAudio.fail();
    if (window.GameTracker) window.GameTracker.track('death', { levelId: this.ctx.level.id, sceneId: this.config.id, payload: { reason: 'cart_rush' } });
    this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x09050a, 0.8).setDepth(9500);
    this.add.text(WIDTH / 2, HEIGHT / 2 - 22, 'ТЕЛЕЖКИ ПЕРЕВЕРНУЛИСЬ!', { fontFamily: 'monospace', fontSize: '30px', color: '#ff7a7a' }).setOrigin(0.5).setDepth(9501);
    this.add.text(WIDTH / 2, HEIGHT / 2 + 26, 'Пробел / R — повторить прорыв  •  Esc — меню', { fontFamily: 'monospace', fontSize: '18px', color: '#ede2cb' }).setOrigin(0.5).setDepth(9501);
  }

  update(time, delta) {
    if (this.dead || this.won || this.paused) return;
    const dt = Math.min(0.05, delta / 1000);
    this.simTime += dt;
    const progress = Phaser.Math.Clamp(this.dist / this.goal, 0, 1);
    const dashing = time < this.dashUntil;
    const pxPerSec = (360 + progress * 200) * (dashing ? 1.38 : 1);
    this.dist = Math.min(this.goal, this.dist + (pxPerSec / 18) * dt);

    // Инерционный сдвиг сцепленных тележек.
    const dy = this.lanes[this.lane] - this.cartY;
    this.cartY += dy * Math.min(1, dt * 8.6);
    const bob = Math.sin(time * 0.022) * 2;
    this.cart.setPosition(this.cartX, this.cartY + bob).setAngle(Phaser.Math.Clamp(dy * 0.06, -5, 5)).setDepth(this.cartY);
    this.cartShadow.setPosition(this.cartX, this.cartY + 12).setDepth(this.cartY - 2);
    const invulnBlink = time < this.invulnUntil ? (Math.floor(time / 90) % 2 ? 0.35 : 1) : 1;
    this.cart.setAlpha(invulnBlink);
    if (this.gosha) {
      const runBob = Math.abs(Math.sin(time * (dashing ? 0.022 : 0.015))) * -5;
      const gx = this.cartX - (this.goshaOffsetX || 104);
      this.gosha.setPosition(gx, this.cartY + 6 + runBob)
        .setAngle(dashing ? 8 : 3 + Phaser.Math.Clamp(dy * 0.04, -4, 4))
        .setAlpha(invulnBlink)
        .setDepth(this.cartY - 1);
      if (this.gosha.anims && this.gosha.anims.isPlaying) {
        this.gosha.anims.timeScale = dashing ? 1.85 : 1.25;
      }
      if (this.goshaShadow) {
        this.goshaShadow.setPosition(gx, this.cartY + 12).setDepth(this.cartY - 3);
      }
    }

    this.floorBg.tilePositionX += pxPerSec * dt;
    this.shelfBg.tilePositionX += pxPerSec * 0.52 * dt;
    if (this.finishArch) {
      const rem = this.goal - this.dist;
      if (rem <= 150) {
        const ax = this.cartX + 120 + (rem / 150) * (WIDTH - this.cartX + 160);
        this.finishArch.setVisible(true).setPosition(ax, 636);
      } else {
        this.finishArch.setVisible(false);
      }
    }
    (this.aisleSigns || []).forEach((sg) => {
      sg.x -= pxPerSec * 0.78 * dt;
      if (sg.x < -160) sg.x += 1560;
    });
    (this.lightPools || []).forEach((pool) => {
      pool.x -= pxPerSec * 0.52 * dt;
      if (pool.x < -180) pool.x += 1440;
    });
    this.fxGfx.clear();
    if (dashing) {
      this.fxGfx.lineStyle(2, 0xffe49c, 0.45);
      for (let i = 0; i < 6; i++) {
        const sy = 270 + i * 62 + Math.sin(time * 0.03 + i) * 14;
        const sx = this.cartX - 60 - ((time * 1.1 + i * 90) % 140);
        this.fxGfx.lineBetween(sx, sy, sx - 68, sy);
      }
      if (this.dashSparks) {
        this.dashSparks.emitParticleAt(this.cartX - 66, this.cartY + 8, 2);
      }
    }

    // Энергон #12 Red Devil на дистанции 760м.
    if (!this.energySpawned && this.dist >= 760 && !this.hasRedDevil) {
      this.energySpawned = true;
      const laneIdx = Phaser.Math.Between(0, 3);
      const y = this.lanes[laneIdx];
      const eKey = `${this.prefix()}_red_devil`;
      const sp = this.textures.exists(eKey)
        ? this.add.image(WIDTH + 60, y, eKey).setDisplaySize(32, 48).setDepth(y + 10)
        : this.add.rectangle(WIDTH + 60, y, 26, 42, 0xd82828).setStrokeStyle(2, 0xffe07a).setDepth(y + 10);
      this.tweens.add({ targets: sp, y: y - 10, duration: 420, yoyo: true, repeat: -1 });
      this.obstacles.push({ kind: 'red_devil', laneIdx, x: WIDTH + 60, y, sp });
      this.toast('⚡ ВПЕРЕДИ НА ПОЛКЕ RED DEVIL (12/12)!', 2000);
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.dist < this.goal - 80) {
      this.spawnWave();
      this.spawnTimer = Phaser.Math.Clamp(1.08 - progress * 0.42, 0.58, 1.08);
    }

    this.obstacles = this.obstacles.filter((o) => {
      o.x -= pxPerSec * (o.kind === 'babka' ? 1.15 : 1.0) * dt;
      o.sp.setPosition(o.x, o.y);
      if (o.x < -140) { o.sp.destroy(); return false; }
      const hitX = Math.abs(o.x - this.cartX) < (o.kind === 'red_devil' ? 88 : 74);
      const hitY = Math.abs(o.y - this.cartY) < 40;
      if (!hitX || !hitY) return true;
      if (o.kind === 'red_devil') {
        this.hasRedDevil = true;
        const eDef = getEnergyDef('энергетик_реддевил');
        if (eDef) this.ctx.state.itemDefs['энергетик_реддевил'] = { name: eDef.name, sprite: eDef.sprite, description: eDef.description, category: 'energy', use: null, keep: true, carry: true };
        applyState(this.ctx.state, { items: { add: ['энергетик_реддевил'] } });
        this.toast('⚡ Red Devil схвачен! Проверь коллекцию в меню!', 2200);
        if (window.GameAudio) window.GameAudio.click();
        o.sp.destroy();
        return false;
      }
      if (o.kind === 'puddle' && dashing) return true;
      if (time >= this.invulnUntil) {
        this.hp -= 1;
        this.invulnUntil = time + 1000;
        this.cameras.main.shake(220, 0.014);
        if (window.GameAudio) window.GameAudio.fail();
        o.sp.destroy();
        if (this.hp <= 0) this.fail();
        return false;
      }
      return true;
    });

    if (this.dist >= this.goal && !this.won) {
      this.won = true;
      if (this.gosha && this.gosha.anims) this.gosha.anims.stop();
      if (this.hp === this.maxHp && window.GameUI) window.GameUI.unlockAchievement('cart_no_hit');
      applyState(this.ctx.state, { flags: ['прорыв_ленты_пройден'] });
      if (window.GameAudio && window.GameAudio.firework) window.GameAudio.firework();
      if (this.textures.exists('glint')) {
        for (let i = 0; i < 3; i++) {
          const bx = this.cartX + 160 + i * 110;
          const by = 240 + (i % 2) * 80;
          const col = [0xffd055, 0x55ff99, 0x6be0ff][i];
          for (let j = 0; j < 8; j++) {
            const ang = (Math.PI * 2 * j) / 8;
            const sp = this.add.image(bx, by, 'glint')
              .setBlendMode(Phaser.BlendModes.ADD).setTint(col).setDisplaySize(22, 22).setDepth(9300);
            this.tweens.add({
              targets: sp, x: bx + Math.cos(ang) * 90, y: by + Math.sin(ang) * 90,
              alpha: 0, displayWidth: 4, displayHeight: 4, duration: 720,
              onComplete: () => sp.destroy()
            });
          }
        }
      }
      this.toast('ПРОРВАЛИСЬ ЧЕРЕЗ КАССУ 24/7! ВСЁ В БАГАЖНИК!', 1400);
      this.time.delayedCall(900, () => startSceneAt(this, this.ctx, this.index + 1));
      return;
    }
    this.refreshHud(time);
  }
};
