// ===== Ascend: the game (build, run, results, shop) =====
// One scene ("Game"). Modes:
//   build  - place, turn and remove pieces in the floors you own; scroll the tower by dragging
//   run    - watch: the ball launches and the track does the rest (A.Sim)
//   result - the run's earnings
//   shop   - pieces, upgrades, floors (over the build view)
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.Game = class {
  constructor(scene) {
    A.game = this;
    this.scene = scene;
    A.loadData(scene);
    A.Save.load();
    A.Viewport.fit(scene.getGame());
    A.Input.sceneStarted();
    this.view = new A.View(scene, this);
    this.ui = new A.UI(scene);
    this.mode = 'build';
    this.sel = null;
    this.speed = 1;
    this.cam = -40;
    this.sim = null;
    this.pay = null;
    this.msg = null; // a short message over the tray: {text, until}
    this.shopScroll = 0;
    this.shopTab = 'up'; // 'up' (pieces, upgrades, tower) or 'style' (balls and trails)
    this.resetArm = false;
    this.pickDefault();
  }
  get P() {
    return A.Save.profile;
  }
  pickDefault() {
    const owned = A.data.pieces.filter((p) => (this.P.own[p.Id] || 0) > 0).map((p) => p.Id);
    if (this.sel !== 'erase' && !owned.includes(this.sel)) this.sel = owned.find((t) => A.Eco.available(t) > 0) || owned[0] || 'erase';
  }
  say(text, ms) {
    this.msg = { text, until: Date.now() + (ms || 1800) };
  }
  camMax() {
    const m = this.view.metrics();
    const B = A.data.balance;
    return Math.max(-40, B.Base + (this.P.rows + 1) * B.Cell - (m.bottom - m.top) / m.ppu * 0.6);
  }
  update() {
    const dt = Math.min(0.05, this.scene.getElapsedTime() / 1000);
    A.Viewport.fit(this.scene.getGame());
    const inp = A.Input.poll(this.scene);
    this.ui.pointer = inp;
    this.handleInput(inp);
    if (this.mode === 'run') this.updateRun(dt);
    this.view.render();
    this.ui.begin();
    this.view.labels(this.ui);
    this.drawUI();
    this.ui.end();
  }

  // ---------------------------------------------------------------- input
  handleInput(inp) {
    const m = this.view.metrics();
    if (inp.tap) {
      const [x, y] = inp.tap;
      const h = this.ui.hitTest(x, y);
      if (h.tag) this.onButton(h.tag);
      else if (!h.blocked && this.mode === 'build' && y > m.top && y < m.bottom) this.tapWorld(x, y);
    }
    if (inp.dragging) {
      if (this.mode === 'build' && inp.startY > m.top && inp.startY < m.bottom) {
        this.cam = A.util.clamp(this.cam + inp.drag / m.ppu, -40, this.camMax());
      } else if (this.mode === 'shop') this.shopScroll -= inp.drag;
    }
  }
  tapWorld(sx, sy) {
    const P = this.P;
    const D = A.data;
    const B = D.balance;
    const L = D.launcher;
    const [x, y] = this.view.toWorld(sx, sy);
    if (Math.hypot(x - L.X, y - L.Y - 8) < 30) {
      P.aim = (P.aim + 1) % L.Angles.length;
      A.Save.write();
      const a = L.Angles[P.aim];
      return this.say('Launcher aimed ' + (a > 0 ? a + '° right' : a < 0 ? -a + '° left' : 'straight up'), 1500);
    }
    const c = Math.floor(x / B.Cell);
    const r = Math.floor((y - B.Base) / B.Cell);
    if (c < 0 || c >= B.Cols || r < 0) return;
    if (r === P.rows) return this.buyRow();
    if (r > P.rows) return;
    const i = P.pieces.findIndex((p) => p.c === c && p.r === r);
    if (i >= 0) {
      if (this.sel === 'erase') P.pieces.splice(i, 1);
      else {
        const p = P.pieces[i];
        p.o = (p.o + 1) % D.piece[p.t].Rotations.length;
      }
    } else if (this.sel && this.sel !== 'erase') {
      if (A.Eco.available(this.sel) <= 0) return this.say('No ' + D.piece[this.sel].Name.toLowerCase() + 's left. Buy more in the Shop.');
      P.pieces.push({ t: this.sel, c, r, o: 0 });
    }
    A.Save.write();
  }
  buyRow() {
    const price = A.Eco.rowPrice();
    if (this.P.rows >= A.data.balance.MaxRows) return this.say('This is the top floor.');
    if (A.Eco.buyRow()) this.say('Floor ' + this.P.rows + ' built', 1500);
    else this.say('Floor ' + (this.P.rows + 1) + ' costs ' + A.util.money(price), 1500);
  }
  onButton(tag) {
    const [kind, arg, arg2] = tag.split(':');
    if (kind === 'sel') this.sel = arg;
    else if (kind === 'launch') this.startRun();
    else if (kind === 'goals') this.mode = 'goals';
    else if (kind === 'tab') {
      if (this.shopTab !== arg) this.shopScroll = 0;
      this.shopTab = arg;
    } else if (kind === 'skin') {
      const msg = A.Skins.tap(this.P, arg, arg2);
      if (msg) this.say(msg, 1800);
    }
    else if (kind === 'swap') {
      if (!A.Missions.swap(this.P, Number(arg))) this.say('Swapping a goal costs ' + A.util.money(A.Missions.swapPrice(this.P)));
    } else if (kind === 'shop') {
      this.mode = 'shop';
      this.resetArm = false;
    } else if (kind === 'close' || kind === 'back') {
      if (kind === 'back') this.cam = this.buildCam; // back where you were building before the launch
      this.mode = 'build';
      this.sim = null;
      this.cam = A.util.clamp(this.cam, -40, this.camMax());
      this.pickDefault();
    } else if (kind === 'speed') this.speed = this.speed === 1 ? 3 : 1;
    else if (kind === 'skip') {
      this.sim.runToEnd();
      this.finishRun(true);
    } else if (kind === 'buy') {
      if (A.Eco.buyPiece(arg)) this.sel = arg;
    } else if (kind === 'up') A.Eco.buyUpgrade(arg);
    else if (kind === 'row') A.Eco.buyRow();
    else if (kind === 'cash') {
      this.P.money += A.data.balance.TestCash;
      A.Save.write();
    } else if (kind === 'clear') {
      this.P.pieces = [];
      A.Save.write();
    } else if (kind === 'reset') {
      if (this.resetArm) {
        A.Save.reset();
        this.resetArm = false;
        this.cam = -40;
        this.sel = null;
        this.pickDefault();
      } else this.resetArm = true;
    }
  }

  // ---------------------------------------------------------------- run
  startRun() {
    this.sim = new A.Sim(A.data, this.P.pieces, this.P.aim, A.Eco.runValues(), this.P.bonusCol, A.Eco.starWorld(this.P));
    this.buildCam = this.cam;
    this.pay = null;
    this.doneFor = 0;
    this.mode = 'run';
  }
  updateRun(dt) {
    const s = this.sim;
    if (!s.done) s.advance(dt * this.speed);
    if (s.done) {
      if (!this.pay) this.finishRun(false);
      this.doneFor += dt;
      if (this.doneFor > 0.7) this.mode = 'result';
    }
    const m = this.view.metrics();
    const target = Math.max(-40, s.y - ((m.bottom - m.top) / m.ppu) * 0.45);
    this.cam += (target - this.cam) * Math.min(1, dt * 5 * this.speed);
  }
  finishRun(now) {
    if (!this.pay) this.pay = A.Eco.payRun(this.sim);
    if (now) this.mode = 'result';
  }

  // ---------------------------------------------------------------- interface
  drawUI() {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const P = this.P;
    const top = A.Layout.TOP;
    // top bar: title on the left, pills (stars, money, best) from the right
    ui.rect(0, 0, W, top, T.panelDark, 235);
    const pill = (text, color, right, icon) => {
      const w = Math.max(icon ? 96 : 110, text.length * 16 + (icon ? 66 : 36));
      ui.round(right - w, 30, w, 56, 28, T.panel);
      if (icon) {
        ui.star(right - w + 30, 58, 15);
        ui.text(text, right - w + 52, 58, 27, color, 'left');
      } else ui.text(text, right - w / 2, 58, 26, color, 'center', w - 20);
      return right - w - 10;
    };
    let right = W - 14;
    right = pill('Best ' + P.best.toFixed(1) + ' m', T.ink, right);
    right = pill(A.util.money(P.money), T.accent, right);
    right = pill(String(P.starTotal || 0), T.ink, right, true);
    ui.text('Ascend', 20, 44, 44, T.ink, 'left', Math.max(60, right - 24));
    ui.text('Prototype · placeholder art', 22, 88, 19, T.muted, 'left', Math.max(60, right - 24));
    // run read-out
    if (this.mode === 'run' && this.sim) {
      ui.text(this.sim.height().toFixed(1) + ' m', W / 2, top + 64, 64, T.ink, 'center', 0, { outline: true });
      if (this.sim.chainActive()) ui.text('Chain x' + this.sim.chain, W / 2, top + 124, 34, T.accent, 'center', 0, { outline: true });
      if (this.sim.stars.length) {
        const got = this.sim.starsGot;
        ui.star(W - 92, top + 42, 18, got ? T.accent : '200;200;215');
        ui.text(got + ' / ' + this.sim.stars.length, W - 66, top + 42, 30, T.ink, 'left', 0, { outline: true });
      }
    }
    this.drawTray();
    if (this.mode === 'result') this.drawResult();
    if (this.mode === 'shop') this.drawShop();
    if (this.mode === 'goals') this.drawGoals();
  }
  hint() {
    if (this.msg && Date.now() < this.msg.until) return this.msg.text;
    const P = this.P;
    const Hn = A.data.hints || {};
    if (this.mode !== 'build') return '';
    if (!P.runs) return P.pieces.length ? Hn.Placed || '' : Hn.First || '';
    if (P.runs < 3) return Hn.Trail || '';
    if (P.runs < 5) return Hn.Stars || '';
    if (P.runs < 7) return Hn.Bonus || '';
    return '';
  }
  drawTray() {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const H = ui.H;
    const y0 = H - A.Layout.TRAY;
    const hint = this.hint();
    if (hint) {
      ui.round(16, y0 - 64, W - 32, 52, 16, '0;0;0', 160);
      ui.text(hint, W / 2, y0 - 38, 24, T.ink, 'center', W - 56);
    }
    ui.rect(0, y0, W, A.Layout.TRAY, T.panel);
    const pad = 16;
    if (this.mode === 'run') {
      const bw = (W - pad * 3) / 3;
      ui.button('speed', pad, y0 + 24, bw, 110, 'Speed x' + this.speed, { size: 32 });
      ui.button('skip', pad * 2 + bw, y0 + 24, W - pad * 3 - bw, 110, 'Skip to result', { color: T.go, size: 36 });
      ui.text('Watch your contraption go!', W / 2, y0 + 190, 26, T.muted, 'center', W - 40);
      return;
    }
    const D = A.data;
    const types = D.pieces.filter((p) => (this.P.own[p.Id] || 0) > 0);
    const items = types.map((p) => ({ tag: 'sel:' + p.Id, id: p.Id, name: p.Name, color: p.Color, count: A.Eco.available(p.Id) }));
    items.push({ tag: 'sel:erase', id: 'erase', name: 'Remove', color: '140;140;150' });
    const per = 4;
    const gap = 10;
    const bw = (W - pad * 2 - gap * (per - 1)) / per;
    const bh = 96;
    items.forEach((it, i) => {
      const x = pad + (i % per) * (bw + gap);
      const y = y0 + 14 + Math.floor(i / per) * (bh + gap);
      const on = this.sel === it.id;
      ui.button(it.tag, x, y, bw, bh, '', { color: on ? T.buttonOn : T.button, line: on ? T.accent : null, lineW: 4 });
      ui.round(x + bw / 2 - 16, y + 14, 32, 32, it.id === 'erase' ? 16 : 8, it.color);
      ui.text(it.name, x + bw / 2, y + 70, 24, T.ink, 'center', bw - 12);
      if (it.count !== undefined) ui.text(String(it.count), x + bw - 12, y + 22, 24, it.count > 0 ? T.accent : '255;120;120', 'right');
    });
    const ay = y0 + 14 + 2 * (bh + gap) + 8;
    const sw = (W - pad * 4) * 0.27;
    ui.button('shop', pad, ay, sw, 100, 'Shop', { size: 32 });
    ui.button('goals', pad * 2 + sw, ay, sw, 100, 'Goals', { size: 32 });
    ui.button('launch', pad * 3 + sw * 2, ay, W - pad * 4 - sw * 2, 100, 'Launch', { color: T.go, size: 40 });
  }
  drawResult() {
    const ui = this.ui;
    const T = A.Theme;
    const B = A.data.balance;
    const W = ui.W;
    const H = ui.H;
    const r = this.sim.result;
    const pay = this.pay;
    ui.sheet();
    ui.rect(0, 0, W, H, '11;14;32', 170);
    const rows = [
      { name: 'Height pay', sub: r.height.toFixed(1) + ' m × $' + A.Eco.value('pay').toFixed(1), v: pay.heightPay },
      { name: 'Chain bonus', sub: r.fired + ' pieces fired · longest chain x' + r.bestChain, v: r.chainPay },
    ];
    if (pay.stars) rows.push({ name: 'Stars', sub: pay.stars + ' collected × $' + B.StarPay, v: pay.starPay, star: pay.stars });
    if (pay.recordPay) rows.push({ name: 'Record bonus', sub: Math.round(B.RecordBonus * 100) + '% of height pay', v: pay.recordPay });
    if (pay.bonusPay) rows.push({ name: 'Bonus pad', sub: 'Landed on the gold pad: pay x' + B.BonusPadMultiplier, v: pay.bonusPay });
    for (const m of pay.missions || []) rows.push({ name: 'Goal done!', sub: m.text, v: m.money, star: m.stars, goal: true });
    for (const u of pay.unlocked || []) rows.push({ name: 'Unlocked!', sub: 'New ' + u.kind + ': ' + u.name + ' (Shop, Balls & trails)', v: null, goal: true });
    const grand = pay.total + (pay.missions || []).reduce((a, m) => a + m.money, 0);
    // The sheet grows with its rows, up to just under the top bar; rows shrink if they must.
    const head = 216;
    const foot = 96 + 150;
    const maxH = H - A.Layout.TOP - 16;
    const rowH = Math.max(64, Math.min(84, (maxH - head - foot) / rows.length));
    const h = Math.min(maxH, head + rows.length * rowH + foot);
    const y0 = H - h;
    ui.round(0, y0, W, h + 40, 36, T.panel);
    const x = 32;
    ui.text(r.reason, x, y0 + 46, 28, T.muted, 'left');
    ui.text(r.height.toFixed(1) + ' m', x, y0 + 112, 92, T.accent, 'left');
    const notes = [];
    if (pay.record) notes.push('New best height!');
    if (pay.bonus) notes.push('Landed on the bonus pad!');
    if (notes.length) ui.text(notes.join('  ·  '), x, y0 + 180, 28, T.accent, 'left', W - 2 * x);
    let y = y0 + head;
    for (const row of rows) {
      ui.rect(x, y, W - 2 * x, 2, '255;255;255', 24);
      ui.text(row.name, x, y + rowH * 0.36, 28, row.goal ? T.accent : T.ink, 'left');
      ui.text(row.sub, x, y + rowH * 0.74, 21, T.muted, 'left', W - 2 * x - 190);
      if (row.v !== null) ui.text(A.util.money(row.v), W - x, y + rowH * 0.36, 30, T.accent, 'right');
      if (row.star) {
        ui.star(W - x - 52, y + rowH * 0.74, 12);
        ui.text('+' + row.star, W - x, y + rowH * 0.74, 22, T.ink, 'right');
      }
      y += rowH;
    }
    ui.rect(x, y, W - 2 * x, 2, '255;255;255', 24);
    ui.text('Total', x, y + 46, 34, T.ink, 'left');
    ui.text(A.util.money(grand), W - x, y + 46, 44, T.accent, 'right');
    ui.button('back', x, H - 140, W - 2 * x, 104, 'Back to building', { color: T.go, size: 36 });
  }
  drawGoals() {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const H = ui.H;
    const P = this.P;
    const M = A.Missions;
    ui.sheet();
    ui.rect(0, 0, W, H, '11;14;32', 170);
    const cardH = 190;
    const h = 200 + P.missions.length * (cardH + 16) + 40;
    const y0 = H - h;
    ui.round(0, y0, W, h + 40, 36, T.panel);
    const x = 32;
    ui.text('Goals', x, y0 + 52, 52, T.ink, 'left');
    ui.text('Finish them in any run for rewards.', x, y0 + 104, 24, T.muted, 'left', W - 2 * x - 170);
    ui.button('close', W - x - 150, y0 + 26, 150, 80, 'Close', { size: 30 });
    const price = M.swapPrice(P);
    let y = y0 + 150;
    P.missions.forEach((m, i) => {
      ui.round(x, y, W - 2 * x, cardH, 24, T.panelDark);
      ui.text(M.text(m), x + 24, y + 44, 32, T.ink, 'left', W - 2 * x - 48);
      const prog = M.progressText(m);
      if (prog) {
        const bw = W - 2 * x - 48;
        const f = Math.min(1, (m.progress || 0) / m.n);
        ui.round(x + 24, y + 78, bw, 18, 9, '255;255;255', 30);
        if (f > 0) ui.round(x + 24, y + 78, Math.max(18, bw * f), 18, 9, T.accent);
        ui.text(prog, x + 24, y + 112, 22, T.muted, 'left');
      }
      const ry = prog ? y + 158 : y + 146;
      ui.text('Reward', x + 24, ry, 22, T.muted, 'left');
      ui.text(A.util.money(m.money), x + 112, ry, 30, T.accent, 'left');
      const mw = A.util.money(m.money).length * 17 + 130;
      if (m.stars) {
        ui.star(x + mw, ry, 14);
        ui.text('+' + m.stars, x + mw + 20, ry, 26, T.ink, 'left');
      }
      ui.button('swap:' + i, W - x - 24 - 170, y + 116, 170, 60, 'Swap ' + A.util.money(price), { size: 24, disabled: P.money < price });
      y += cardH + 16;
    });
  }
  shopRows() {
    const D = A.data;
    const E = A.Eco;
    const P = this.P;
    const rows = [{ head: 'Pieces' }];
    for (const p of D.pieces) {
      const price = E.piecePrice(p.Id);
      rows.push({ name: p.Name, note: 'own ' + (P.own[p.Id] || 0), sub: p.Info, tag: 'buy:' + p.Id, label: A.util.money(price), off: P.money < price, swatch: p.Color });
    }
    rows.push({ head: 'Upgrades' });
    for (const u of D.upgrades) {
      const mx = E.maxed(u.Id);
      const price = E.upgradePrice(u.Id);
      rows.push({ name: u.Name, note: 'level ' + (P.lv[u.Id] || 0), sub: E.describe(u.Id) + (mx ? ' · max' : ' → ' + E.describe(u.Id, (P.lv[u.Id] || 0) + 1)), tag: 'up:' + u.Id, label: mx ? 'Max' : A.util.money(price), off: mx || P.money < price });
    }
    rows.push({ head: 'Tower' });
    const top = P.rows >= D.balance.MaxRows;
    rows.push({ name: 'Build floor ' + (P.rows + 1), sub: 'One more row of squares to build in', tag: 'row', label: top ? 'Max' : A.util.money(E.rowPrice()), off: top || P.money < E.rowPrice() });
    rows.push({ head: 'Prototype tools' });
    rows.push({ name: 'Test cash', sub: 'For trying later pieces quickly', tag: 'cash', label: '+' + A.util.money(D.balance.TestCash) });
    rows.push({ name: 'Clear track', sub: 'Returns every piece to your tray', tag: 'clear', label: 'Clear' });
    rows.push({ name: 'Reset progress', sub: 'Starts over from nothing', tag: 'reset', label: this.resetArm ? 'Tap again' : 'Reset' });
    return rows;
  }
  drawShop() {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const H = ui.H;
    ui.sheet();
    ui.rect(0, 0, W, H, '11;14;32', 170);
    const y0 = A.Layout.TOP + 12;
    ui.round(0, y0, W, H - y0 + 40, 36, T.panel);
    const style = this.shopTab === 'style';
    const listTop = y0 + 220;
    const listBottom = H - 24;
    // The list first, partly scrolled out rows and cards included; a strip in the panel colour hides
    // what is above the list, and the header is drawn over it.
    if (style) this.drawStyle(listTop, listBottom);
    else this.drawPieceList(listTop, listBottom);
    ui.rect(0, y0 + 36, W, listTop - y0 - 36, T.panel);
    ui.text('Shop', 32, y0 + 52, 52, T.ink, 'left');
    if (style) {
      ui.star(46, y0 + 104, 13);
      ui.text('You have ' + this.P.starTotal + ' stars', 66, y0 + 104, 26, T.accent, 'left');
    } else ui.text('You have ' + A.util.money(this.P.money), 34, y0 + 104, 26, T.accent, 'left');
    ui.button('close', W - 32 - 150, y0 + 26, 150, 80, 'Close', { size: 30 });
    const tw = (W - 64 - 12) / 2;
    ui.button('tab:up', 32, y0 + 140, tw, 64, 'Pieces & upgrades', { size: 26, color: style ? T.button : T.buttonOn });
    ui.button('tab:style', 32 + tw + 12, y0 + 140, tw, 64, 'Balls & trails', { size: 26, color: style ? T.buttonOn : T.button });
  }
  // The Pieces & upgrades tab: a scrolling list of rows.
  drawPieceList(listTop, listBottom) {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const rows = this.shopRows();
    const heights = rows.map((r) => (r.head ? 64 : 124));
    const total = heights.reduce((a, b) => a + b, 0);
    this.shopScroll = A.util.clamp(this.shopScroll, 0, Math.max(0, total - (listBottom - listTop)));
    let y = listTop - this.shopScroll;
    const x = 32;
    // Shapes may be cut (the cover hides them); text and buttons draw over the cover, so only whole ones show.
    const vis = (cy, r) => cy - r >= listTop && cy + r <= listBottom + 24;
    const top = (yy) => Math.max(yy, listTop - 40); // nothing reaches above the cover strip
    rows.forEach((r, i) => {
      const h = heights[i];
      if (y + h > listTop && y < listBottom) {
        if (r.head) {
          if (vis(y + 38, 16)) ui.text(r.head, x, y + 38, 26, T.muted, 'left');
        } else {
          if (y >= listTop - 40) ui.rect(x, y, W - 2 * x, 2, '255;255;255', 24);
          let nx = x;
          if (r.swatch) {
            if (y + 26 >= listTop - 40) ui.round(x, y + 26, 28, 28, 7, r.swatch);
            nx += 42;
          }
          const bw = 170;
          const tw = W - 2 * x - bw - 20 - (nx - x);
          if (vis(y + 40, 18)) {
            const name = ui.text(r.name, nx, y + 40, 30, T.ink, 'left', tw);
            if (r.note) ui.text(r.note, nx + name.getWidth() + 12, y + 42, 22, T.muted, 'left');
          }
          if (vis(y + 86, 14)) ui.text(r.sub, x, y + 86, 22, T.muted, 'left', W - 2 * x - bw - 20);
          const by = y + 20;
          if (by >= listTop && by + 84 <= listBottom + 24) {
            ui.button(r.tag, W - x - bw, by, bw, 84, r.label, { color: T.accent, textColor: T.dark, disabled: !!r.off, size: 30 });
          } else if (by + 84 > listTop - 40) {
            // A button cut by the edge of the list: its box only, not tappable.
            const t = top(by);
            ui.round(W - x - bw, t, bw, by + 84 - t, 18, r.off ? '58;62;88' : T.accent);
          }
        }
      }
      y += h;
    });
  }

  // The Balls & trails tab: cards in a scrolling grid, 3 to a row.
  drawStyle(listTop, listBottom) {
    const ui = this.ui;
    const T = A.Theme;
    const S = A.Skins;
    const P = this.P;
    const W = ui.W;
    const x = 32;
    const gap = 14;
    const cw = (W - 2 * x - 2 * gap) / 3;
    const ch = 236;
    const sections = [
      { head: 'Balls', kind: 'ball' },
      { head: 'Trails', kind: 'trail' },
    ];
    let total = 0;
    for (const s of sections) total += 56 + Math.ceil(S.list(s.kind).length / 3) * (ch + gap);
    total += 70;
    this.shopScroll = A.util.clamp(this.shopScroll, 0, Math.max(0, total - (listBottom - listTop)));
    let y = listTop - this.shopScroll;
    this.clip = { top: listTop, bottom: listBottom };
    const fits = (top, h) => top >= listTop - 2 && top + h <= listBottom + 2;
    const shows = (top, h) => top + h > listTop && top < listBottom; // partly in view: the cover hides the rest
    for (const s of sections) {
      if (y + 18 >= listTop && y < listBottom) ui.text(s.head, x, y + 34, 26, T.muted, 'left');
      y += 56;
      S.list(s.kind).forEach((it, i) => {
        const cx = x + (i % 3) * (cw + gap);
        const cy = y + Math.floor(i / 3) * (ch + gap);
        if (shows(cy, ch)) this.drawSkinCard(s.kind, it, cx, cy, cw, ch);
      });
      y += Math.ceil(S.list(s.kind).length / 3) * (ch + gap);
    }
    if (fits(y, 70)) ui.text('Looks only: every ball flies the same. Placeholder art.', W / 2, y + 34, 21, T.muted, 'center', W - 2 * x);
  }
  drawSkinCard(kind, it, x, y, w, h) {
    const ui = this.ui;
    const T = A.Theme;
    const P = this.P;
    const st = A.Skins.status(P, kind, it.Id);
    const worn = st.state === 'worn';
    const clip = this.clip;
    const vis = (cy, r) => cy - r >= clip.top && cy + r <= clip.bottom + 24; // text and sprites draw over the cover: only whole ones
    const top = Math.max(y, clip.top - 40); // never higher than the cover strip (its rounded corners stay hidden)
    const hy = Math.max(y, clip.top); // the tap area is only the part in view
    const hb = Math.min(y + h, clip.bottom);
    const pressed = ui.pressed(x, hy, w, hb - hy);
    ui.round(x, top, w, y + h - top, 22, pressed ? '24;28;56' : T.panelDark, 255, worn ? T.accent : null, worn ? 4 : 0);
    const px = x + w / 2;
    const py = y + 74;
    const t = this.scene.getTimeManager().getTimeFromStart() / 1000;
    if (kind === 'ball') {
      if (vis(py, 42)) ui.sprite('Ball', it.Id, px, py, 2.1, (t * 40) % 360);
    } else if (y > clip.top - 150) {
      // A sample of the trail (left out once it would reach above the cover strip) along an arc up to a small ball.
      const pts = [];
      for (let k = 0; k <= 30; k++) {
        const f = k / 30;
        pts.push(x + 20 + f * (w - 60), py + 36 - Math.sin(f * Math.PI * 0.75) * 66);
      }
      A.Trails.draw(ui.paint, it.Id, pts, 1.6, t);
      if (vis(pts[pts.length - 1], 18)) ui.sprite('Ball', P.ball, pts[pts.length - 2], pts[pts.length - 1], 0.9, (t * 120) % 360);
    }
    if (st.state === 'locked') ui.round(x + 6, Math.max(y + 6, top), w - 12, y + 146 - Math.max(y + 6, top), 18, '0;0;0', 120);
    if (vis(y + 168, 16)) ui.text(it.Name, px, y + 168, 26, T.ink, 'center', w - 16);
    if (st.state === 'price') {
      const c = st.afford ? T.accent : T.muted;
      const lw = String(st.price).length * 15;
      ui.star(px - lw / 2 - 8, y + 208, 13);
      if (vis(y + 208, 16)) ui.text(st.text, px + 10, y + 208, 28, c, 'center');
    } else if (st.state === 'locked') {
      const u = it.Unlock;
      if (vis(y + 202, 12)) ui.text(st.text, px, y + 202, 20, T.muted, 'center', w - 16);
      if (vis(y + 224, 11)) ui.text(Math.floor(A.Skins.progress(P, u)) + ' / ' + u.Value, px, y + 224, 18, T.muted, 'center', w - 16);
    } else if (vis(y + 208, 16)) ui.text(st.text, px, y + 208, 26, worn ? T.accent : T.ink, 'center', w - 16);
    if (hb - hy > 40) ui.area('skin:' + kind + ':' + it.Id, x, hy, w, hb - hy);
  }

  // For the play-tests.
  debugState() {
    const P = this.P;
    return {
      mode: this.mode,
      money: P.money,
      best: P.best,
      runs: P.runs,
      rows: P.rows,
      pieces: P.pieces.map((p) => ({ ...p })),
      own: { ...P.own },
      lv: { ...P.lv },
      aim: P.aim,
      bonusCol: P.bonusCol,
      starPos: P.starPos.map((c) => ({ ...c })),
      starTotal: P.starTotal,
      missions: P.missions.map((m) => ({ ...m })),
      missionLevel: P.missionLevel,
      skins: P.skins.slice(),
      ball: P.ball,
      trail: P.trail,
      shopTab: this.shopTab,
      sel: this.sel,
      cam: this.cam,
      sim: this.sim ? { done: this.sim.done, y: this.sim.y, result: this.sim.result } : null,
      pay: this.pay,
    };
  }
};
