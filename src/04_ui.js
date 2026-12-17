// ===== Ascend: interface drawing (immediate mode) =====
// Every frame the game redraws its interface: panels and buttons with shape painters, labels with a
// pool of UiText objects. Buttons register tap areas (tags such as "launch" or "buy:pad"); a tap is
// matched against the areas drawn in the previous frame, which is what the player saw.
// Two levels: the base (top bar, tray) and the "top" level for sheets (shop, results), which
// covers the base and takes every tap while it is open.
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.Theme = {
  ink: '243;245;255',
  muted: '169;176;214',
  accent: '255;207;51',
  go: '255;90;54',
  panel: '32;38;74',
  panelDark: '14;18;38',
  button: '46;54;102',
  buttonOn: '74;86;166',
  dark: '27;27;27',
};

A.UI = class {
  constructor(scene) {
    this.scene = scene;
    this.base = new A.Paint(A.create(scene, 'UiPaint', 'UI', 10));
    this.over = new A.Paint(A.create(scene, 'UiPaint', 'UI', 30));
    this.texts = [];
    this.ti = 0;
    this.sprites = {}; // pools of sprites shown on the interface, by object name: {list, i}
    this.hits = [];
    this.next = [];
    this.top = false;
    this.pointer = null;
  }
  get W() {
    return this.scene.getGame().getGameResolutionWidth();
  }
  get H() {
    return this.scene.getGame().getGameResolutionHeight();
  }
  begin() {
    this.base.o.clear();
    this.over.o.clear();
    this.ti = 0;
    for (const k in this.sprites) this.sprites[k].i = 0;
    this.next = [];
    this.top = false;
  }
  end() {
    for (let i = this.ti; i < this.texts.length; i++) this.texts[i].hide(true);
    for (const k in this.sprites) {
      const p = this.sprites[k];
      for (let i = p.i; i < p.list.length; i++) p.list[i].hide(true);
    }
    this.hits = this.next;
  }
  // Draw on the sheet level from here on (until the frame ends).
  sheet() {
    this.top = true;
    this.next.push({ tag: null, x: 0, y: 0, w: this.W, h: this.H, blocker: true, top: true });
  }
  get paint() {
    return this.top ? this.over : this.base;
  }
  rect(x, y, w, h, color, alpha) {
    this.paint.rect(x, y, x + w, y + h, color, alpha);
  }
  round(x, y, w, h, r, color, alpha, line, lineW) {
    this.paint.round(x, y, x + w, y + h, r, color, alpha, line, lineW);
  }
  // A sprite on the interface (an animation of a scene object), centred at x, y.
  sprite(name, anim, x, y, scale, angle) {
    const p = this.sprites[name] || (this.sprites[name] = { list: [], i: 0 });
    let o = p.list[p.i];
    if (!o) o = p.list[p.i] = A.create(this.scene, name, 'UI', 25);
    p.i++;
    o.hide(false);
    o.setZOrder(this.top ? 45 : 25);
    if (o.getAnimationName() !== anim) o.setAnimationName(anim);
    o.setScale(scale || 1);
    o.setAngle(angle || 0);
    o.setPosition(x, y);
    return o;
  }
  // A five-pointed star icon (the font has no star character).
  star(cx, cy, r, color) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    this.paint.poly(pts, color || A.Theme.accent);
  }
  // A label. y is its vertical middle; align is left / center / right around x. maxW shrinks the size to fit.
  text(str, x, y, size, color, align, maxW, opts) {
    opts = opts || {};
    str = String(str);
    let o = this.texts[this.ti];
    if (!o) {
      o = A.create(this.scene, 'UiText', 'UI', 20);
      this.texts.push(o);
    }
    this.ti++;
    o.hide(false);
    o.setZOrder(this.top ? 40 : 20);
    const key = str + '|' + size + '|' + (maxW || 0) + '|' + !!opts.outline;
    if (o._key !== key) {
      o._key = key;
      o.setText(str);
      o.setOutlineEnabled(!!opts.outline);
      if (opts.outline) {
        o.setOutlineColor('20;16;30');
        o.setOutlineThickness(Math.max(3, Math.round(size / 7)));
      }
      let s = size;
      o.setCharacterSize(s);
      while (maxW && s > 12 && o.getWidth() > maxW) o.setCharacterSize(--s);
    }
    o.setColor(color || A.Theme.ink);
    o.setOpacity(opts.alpha === undefined ? 255 : opts.alpha);
    const w = o.getWidth();
    o.setX(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
    o.setY(y - o.getHeight() / 2);
    return o;
  }
  pressed(x, y, w, h) {
    const p = this.pointer;
    return p && p.down && !p.dragging && p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
  }
  // A button: a rounded box with a label (and an optional second line), registered for taps.
  button(tag, x, y, w, h, label, opts) {
    opts = opts || {};
    const T = A.Theme;
    let color = opts.color || T.button;
    if (opts.disabled) color = '58;62;88';
    else if (this.pressed(x, y, w, h)) color = A.util.mix(color, '0;0;0', 0.25);
    this.round(x, y, w, h, opts.radius || 18, color, 255, opts.line, opts.lineW);
    const tc = opts.disabled ? '140;144;170' : opts.textColor || T.ink;
    const size = opts.size || 30;
    if (opts.sub) {
      this.text(label, x + w / 2, y + h / 2 - size * 0.45, size, tc, 'center', w - 16);
      this.text(opts.sub, x + w / 2, y + h / 2 + size * 0.6, Math.round(size * 0.7), tc, 'center', w - 16, { alpha: 220 });
    } else this.text(label, x + w / 2, y + h / 2, size, tc, 'center', w - 16);
    this.next.push({ tag, x, y, w, h, disabled: !!opts.disabled, top: this.top });
  }
  // What a tap at (x, y) hits: {tag} for a button, {blocked} when a sheet is open, or {} for the world.
  // A tap area with no drawing of its own (cards draw themselves).
  area(tag, x, y, w, h) {
    this.next.push({ tag, x, y, w, h, disabled: false, top: this.top });
  }
  hitTest(x, y) {
    const hasTop = this.hits.some((h) => h.top);
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (hasTop && !h.top) continue;
      if (x < h.x || x > h.x + h.w || y < h.y || y > h.y + h.h) continue;
      if (h.blocker) return { blocked: true };
      if (h.disabled) return { blocked: true, tag: null };
      return { tag: h.tag };
    }
    return hasTop ? { blocked: true } : {};
  }
  // For the play-tests: the area of a button drawn in the last frame.
  findHit(tag) {
    const h = this.hits.find((x) => x.tag === tag);
    return h ? { x: h.x, y: h.y, w: h.w, h: h.h, disabled: h.disabled } : null;
  }
};
