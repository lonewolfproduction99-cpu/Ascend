// Runs the game's own physics (src/02_sim.js) in Node: no browser, no GDevelop.
// Usage:
//   node tools/sim/run.js                 the built-in checks (exit code 1 if one fails)
//   node tools/sim/run.js track.json      one run of a track: {"pieces":[{t,c,r,o}], "aim":0, "levels":{pad:2}}
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
global.gdjs = {};
for (const f of ['00_core.js', '01_save.js', '02_sim.js', '06_missions.js', '07_skins.js']) vm.runInThisContext('(function(){' + fs.readFileSync(path.join(ROOT, 'src', f), 'utf8') + '\n})();', { filename: f }); // each file in its own scope, as in GDevelop
const A = gdjs.Ascend;
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'game_data.json'), 'utf8'));
const D = A.prepareData({ balance: raw.Balance, launcher: raw.Launcher, pieces: raw.Pieces, upgrades: raw.Upgrades, missions: raw.Missions || {}, skins: raw.Skins || {} });
A.data = D;

function values(levels) {
  const v = {};
  for (const u of D.upgrades) v[u.Id] = u.Base + u.PerLevel * ((levels || {})[u.Id] || 0);
  return v;
}
function run(pieces, aim, levels, bonusCol, stars) {
  const sim = new A.Sim(D, pieces, aim || 0, values(levels), bonusCol === undefined ? null : bonusCol, stars);
  return sim.runToEnd();
}

if (process.argv[2]) {
  const t = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  console.log(run(t.pieces || [], t.aim, t.levels));
  process.exit(0);
}

let failed = 0;
function check(name, ok, info) {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : ''));
  if (!ok) failed++;
}
const fmt = (r) => r.height.toFixed(2) + ' m, ' + r.reason + ', fired ' + r.fired + ', chain x' + r.bestChain;

const empty = run([]);
check('empty track lands near the launcher', empty.height > 3 && empty.height < 6 && empty.reason === 'Hit the ground', fmt(empty));
const onePad = run([{ t: 'pad', c: 5, r: 0, o: 0 }]);
check('a pad where the first throw falls lifts the ball higher', onePad.height > empty.height + 2 && onePad.fired === 1, fmt(onePad));
const again = run([{ t: 'pad', c: 5, r: 0, o: 0 }]);
check('deterministic: the same track gives the same flight', again.height === onePad.height && again.time === onePad.time);
const chain = run([{ t: 'pad', c: 5, r: 0, o: 0 }, { t: 'cannon', c: 6, r: 3, o: 5 }]);
check('pad then cannon makes a x2 chain', chain.bestChain === 2 && chain.fired === 2, fmt(chain));
const stronger = run([{ t: 'pad', c: 5, r: 0, o: 0 }], 0, { pad: 4 });
check('pad upgrades lift the ball higher', stronger.height > onePad.height, fmt(stronger));
const fan = run([{ t: 'fan', c: 3, r: 0, o: 0 }], 2);
check('a fan over the launcher pushes the ball up', fan.height > empty.height, fmt(fan));
// The gold bonus pad: landing in its column counts, any other column does not.
const landCol = Math.floor(empty.landX / D.balance.Cell);
check('the ball lands somewhere on the ground', empty.landX !== null && landCol >= 0 && landCol < D.balance.Cols, 'x ' + Math.round(empty.landX) + ', column ' + landCol);
check('landing on the bonus pad counts', run([], 0, null, landCol).bonus === true);
check('landing beside the bonus pad does not', run([], 0, null, (landCol + 1) % D.balance.Cols).bonus === false);
check('no bonus pad, no bonus', run([]).bonus === false);
check('the bonus pad does not change the flight', run([], 0, null, landCol).height === empty.height);
// Stars: one on the ball's path is collected, one beside it is not, and neither changes the flight.
{
  const sim = new A.Sim(D, [], 0, values(), null);
  sim.runToEnd();
  const k = Math.floor(sim.trail.length / 4) * 2; // a point on the way up
  const onPath = { x: sim.trail[k], y: sim.trail[k + 1] };
  const got = run([], 0, null, null, [onPath]);
  check('a star on the ball\'s path is collected', got.stars === 1, 'star at ' + onPath.x + ',' + onPath.y);
  check('a star away from the path is not', run([], 0, null, null, [{ x: 25, y: 300 }]).stars === 0);
  check('stars never change the flight', got.height === empty.height && got.time === empty.time);
}
// Missions: three different goals, finished ones pay and are replaced, totals add up over runs, swapping costs.
{
  const P = A.Save.upgrade(null);
  A.Save.profile = P;
  check('a new save has 3 goals of different types', P.missions.length === 3 && new Set(P.missions.map((m) => m.type)).size === 3, P.missions.map((m) => m.type).join(', '));
  check('a new save has its stars in owned floors', P.starPos.length === D.balance.StarCount && P.starPos.every((c) => c.r < P.rows));
  P.missions = [{ type: 'height', n: 5, money: 40, stars: 1, progress: 0 }, { type: 'total', n: 10, money: 50, stars: 2, progress: 0 }, { type: 'chain', n: 3, money: 45, stars: 1, progress: 0 }];
  const r1 = { height: 6, bestChain: 1, stars: 0, fired: 1, bonus: false, pieces: 1 };
  const money0 = P.money;
  const done = A.Missions.onRun(P, r1);
  check('a met goal pays and is replaced', done.length === 1 && P.money === money0 + 40 && P.starTotal === 1 && P.missionLevel === 1 && P.missions.length === 3, done.map((d) => d.text).join('; '));
  check('the new goal is a different type', P.missions[0].type !== 'height' && new Set(P.missions.map((m) => m.type)).size === 3, P.missions.map((m) => m.type).join(', '));
  const total = P.missions.find((m) => m.type === 'total');
  check('a running total keeps its progress', total && total.progress === 6);
  A.Missions.onRun(P, r1);
  check('the running total finishes on a later run', !P.missions.some((m) => m.type === 'total' && m.progress >= 10) && P.missionLevel === 2);
  P.money = 0;
  check('swapping needs money', A.Missions.swap(P, 0) === false);
  P.money = 1000;
  const t0 = P.missions[0].type;
  check('swapping replaces the goal with another type', A.Missions.swap(P, 0) === true && P.missions[0].type !== t0 && P.money < 1000);
  const old = A.Save.upgrade({ money: 5, rows: 6, pieces: [], own: {}, lv: {} });
  check('an old save gets goals and stars', old.missions.length === 3 && old.starPos.length === 3);
}
// Skins: free ones are owned, prices are paid in stars, milestones unlock by themselves, old saves are fixed.
{
  const S = A.Skins;
  const P = A.Save.upgrade(null);
  A.Save.profile = P;
  check('a new save wears the classic ball and gold trail', P.ball === 'classic' && P.trail === 'classic' && P.skins.length === 0);
  const priced = S.list('ball').find((b) => b.Price > 0);
  P.starTotal = priced.Price - 1;
  check('a skin needs enough stars', S.tap(P, 'ball', priced.Id) !== '' && P.ball === 'classic' && P.starTotal === priced.Price - 1);
  P.starTotal = priced.Price + 2;
  check('buying a skin spends stars and wears it', S.tap(P, 'ball', priced.Id) === '' && P.ball === priced.Id && P.starTotal === 2 && P.skins.includes('ball:' + priced.Id));
  S.tap(P, 'ball', 'classic');
  check('an owned skin is equipped again for free', S.tap(P, 'ball', priced.Id) === '' && P.starTotal === 2);
  const earned = S.list('ball').find((b) => b.Unlock && b.Unlock.Type === 'best');
  check('a milestone skin cannot be bought', S.tap(P, 'ball', earned.Id) !== '' && !S.owns(P, 'ball', earned.Id));
  P.best = earned.Unlock.Value - 0.5;
  check('not unlocked before the milestone', S.checkUnlocks(P).length === 0);
  P.best = earned.Unlock.Value + 1;
  const got = S.checkUnlocks(P);
  check('reaching the milestone unlocks it once', got.length === 1 && got[0].id === earned.Id && S.checkUnlocks(P).length === 0 && S.status(P, 'ball', earned.Id).state === 'owned');
  const pay = A.Eco.payRun({ result: { height: 2, chainPay: 0, bestChain: 1, fired: 0, stars: 0, bonus: false, pieces: 0 }, trail: [] });
  check('payRun reports unlocks', Array.isArray(pay.unlocked));
  const old = A.Save.upgrade({ money: 5, rows: 6, pieces: [], own: {}, lv: {}, skins: ['ball:nope', 'trail:sparkle'], ball: 'nope', trail: 'sparkle' });
  check('an old or broken save is fixed', old.ball === 'classic' && old.trail === 'sparkle' && old.skins.length === 1);
  check('every ball skin has a sprite', S.list('ball').every((b) => fs.existsSync(path.join(ROOT, 'game', 'assets', 'sprites', 'ball_' + b.Id + '.png'))));
}
// Runs end only on the ground, or sitting still on a piece: never in mid-air. Random tracks (fixed seed).
let seed = 12345;
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
const reasons = {};
let midAir = 0;
let timeUp = 0;
for (let n = 0; n < 1500; n++) {
  const pieces = [];
  const used = new Set();
  const count = 1 + Math.floor(rnd() * 8);
  for (let i = 0; i < count; i++) {
    const def = D.pieces[Math.floor(rnd() * D.pieces.length)];
    const c = Math.floor(rnd() * D.balance.Cols);
    const r = Math.floor(rnd() * 10);
    if (used.has(c + ',' + r)) continue;
    used.add(c + ',' + r);
    pieces.push({ t: def.Id, c, r, o: Math.floor(rnd() * def.Rotations.length) });
  }
  const sim = new A.Sim(D, pieces, Math.floor(rnd() * D.launcher.Angles.length), values({ pad: 3, fan: 4 }), null);
  const res = sim.runToEnd();
  reasons[res.reason] = (reasons[res.reason] || 0) + 1;
  if (res.reason === 'Time up') timeUp++;
  const onGround = sim.y <= sim.R + 0.01;
  const onPiece = sim.t - sim.contactT < 0.05;
  if (res.reason !== 'Time up' && !onGround && !onPiece) midAir++;
}
check('no run ends in mid-air (1500 random tracks)', midAir === 0, JSON.stringify(reasons));
check('almost no run needs the time limit', timeUp <= 15, timeUp + ' of 1500');
// Every piece type, every rotation, in every cell of a small tower: the run must always end.
let ended = 0;
let total = 0;
for (const p of D.pieces) {
  for (let o = 0; o < p.Rotations.length; o++) {
    for (let c = 0; c < D.balance.Cols; c++) {
      for (let r = 0; r < 3; r++) {
        const res = run([{ t: p.Id, c, r, o }, { t: 'pad', c: 5, r: 0, o: 0 }]);
        total++;
        if (res && res.time <= D.balance.MaxRunTime + 0.01) ended++;
      }
    }
  }
}
check('every single-piece track ends within MaxRunTime', ended === total, ended + '/' + total);
process.exit(failed ? 1 : 0);
