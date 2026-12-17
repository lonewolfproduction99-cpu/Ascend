// ===== Ascend: ball skins and trails (cosmetic only: every skin flies the same) =====
// Data: Skins.Balls and Skins.Trails. An item with a Price is bought with stars; an item with an
// Unlock {Type, Value} is earned (Type best = best height in m, chain = best chain, goals = goals
// finished, runs = runs played) and unlocks by itself after the run that reaches it.
// Owned items are in profile.skins as "ball:<id>" / "trail:<id>"; profile.ball / profile.trail are worn.
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.Skins = {
  list(kind) {
    const S = A.data.skins || {};
    return (kind === 'ball' ? S.Balls : S.Trails) || [];
  },
  item(kind, id) {
    return this.list(kind).find((x) => x.Id === id);
  },
  key: (kind, id) => kind + ':' + id,
  owns(P, kind, id) {
    const it = this.item(kind, id);
    return !!it && ((!it.Unlock && !it.Price) || (P.skins || []).includes(this.key(kind, id)));
  },
  progress(P, u) {
    if (!u) return 0;
    return { best: P.best, chain: P.bestChain, goals: P.missionLevel, runs: P.runs }[u.Type] || 0;
  },
  // Newly earned items (milestones reached); adds them to the profile.
  checkUnlocks(P) {
    const out = [];
    for (const kind of ['ball', 'trail']) {
      for (const it of this.list(kind)) {
        if (!it.Unlock || this.owns(P, kind, it.Id)) continue;
        if (this.progress(P, it.Unlock) >= it.Unlock.Value) {
          P.skins.push(this.key(kind, it.Id));
          out.push({ kind, id: it.Id, name: it.Name });
        }
      }
    }
    return out;
  },
  // What a card shows: worn / owned / a star price / how to earn it.
  status(P, kind, id) {
    const it = this.item(kind, id);
    if ((kind === 'ball' ? P.ball : P.trail) === id) return { state: 'worn', text: 'Equipped' };
    if (this.owns(P, kind, id)) return { state: 'owned', text: 'Equip' };
    if (it.Unlock) return { state: 'locked', text: it.Text || 'Locked' };
    return { state: 'price', text: String(it.Price), price: it.Price, afford: (P.starTotal || 0) >= it.Price };
  },
  // A tap on a card: equip what you own, buy with stars what you can afford. Returns a message or ''.
  tap(P, kind, id) {
    const it = this.item(kind, id);
    if (!it) return '';
    if (!this.owns(P, kind, id)) {
      if (it.Unlock) return it.Name + ': ' + (it.Text || 'not unlocked yet');
      if ((P.starTotal || 0) < it.Price) return it.Name + ' costs ' + it.Price + ' stars';
      P.starTotal -= it.Price;
      P.skins.push(this.key(kind, id));
    }
    if (kind === 'ball') P.ball = id;
    else P.trail = id;
    A.Save.write();
    return '';
  },
  // Keeps a save valid when items are added or removed from the data.
  fix(P) {
    if (!Array.isArray(P.skins)) P.skins = [];
    P.skins = P.skins.filter((k) => {
      const [kind, id] = String(k).split(':');
      return this.item(kind, id);
    });
    if (!this.owns(P, 'ball', P.ball)) P.ball = (this.list('ball')[0] || {}).Id || 'classic';
    if (!this.owns(P, 'trail', P.trail)) P.trail = (this.list('trail')[0] || {}).Id || 'classic';
  },
};

// Trails: drawn by code with a shape painter from the ball's recent path.
// pts: flat [x, y, ...] oldest to newest (painter coordinates); w: width scale; t: time in seconds.
A.Trails = {
  draw(paint, style, pts, w, t) {
    const n = pts.length / 2;
    if (n < 2 || style === 'none') return;
    const f = (i) => i / (n - 1); // 0 = oldest, 1 = newest
    const seg = (i, width, color, alpha) => paint.line(pts[2 * i - 2], pts[2 * i - 1], pts[2 * i], pts[2 * i + 1], width, color, Math.round(alpha));
    switch (style) {
      case 'sparkle':
        for (let i = 0; i < n; i++) {
          const k = f(i);
          const r = w * (2 + 3 * k) * (0.6 + 0.4 * Math.sin(t * 18 + i * 1.7));
          const x = pts[2 * i] + Math.sin(i * 2.1) * 4 * w;
          const y = pts[2 * i + 1] + Math.cos(i * 1.3) * 4 * w;
          paint.circle(x, y, Math.max(1, r * 1.6), '255;170;40', k * 90);
          paint.circle(x, y, Math.max(0.5, r), i % 3 ? '255;250;200' : '255;210;60', k * 255);
        }
        break;
      case 'rainbow':
        for (let i = 1; i < n; i++) seg(i, w * 5, A.util.hsv((i * 14 + t * 220) % 360, 0.75, 1), f(i) * 230);
        break;
      case 'smoke':
        for (let i = 0; i < n; i += 2) {
          const k = f(i);
          paint.circle(pts[2 * i], pts[2 * i + 1], w * (3 + (1 - k) * 7), '125;130;148', k * 150);
        }
        break;
      case 'bubbles':
        for (let i = 0; i < n; i += 4) {
          const k = f(i);
          const bx = pts[2 * i] + Math.sin(i + t * 4) * 3 * w;
          const br = w * (2.5 + (1 - k) * 3);
          paint.circle(bx, pts[2 * i + 1], br, '40;120;200', k * 70);
          paint.ring(bx, pts[2 * i + 1], br, '20;90;170', k * 240, Math.max(1, w * 1.1));
        }
        break;
      case 'comet':
        for (let i = 1; i < n; i++) seg(i, w * (1.5 + 6 * f(i)), A.util.mix('200;40;20', '255;220;90', f(i)), f(i) * 235);
        paint.circle(pts[2 * n - 2], pts[2 * n - 1], w * 8, '255;160;60', 70);
        break;
      default: // classic gold
        for (let i = 1; i < n; i++) seg(i, w * 3, '255;220;80', f(i) * 200);
    }
  },
};
