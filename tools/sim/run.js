// Runs the game's own physics (src/02_sim.js) in Node: no browser, no GDevelop.
// Usage:
//   node tools/sim/run.js                 the built-in checks (exit code 1 if one fails)
//   node tools/sim/run.js track.json      one run of a track: {"pieces":[{t,c,r,o}], "aim":0, "levels":{pad:2}}
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
global.gdjs = {};
for (const f of ['00_core.js', '02_sim.js']) vm.runInThisContext('(function(){' + fs.readFileSync(path.join(ROOT, 'src', f), 'utf8') + '\n})();', { filename: f }); // each file in its own scope, as in GDevelop
const A = gdjs.Ascend;
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'game_data.json'), 'utf8'));
const D = A.prepareData({ balance: raw.Balance, launcher: raw.Launcher, pieces: raw.Pieces, upgrades: raw.Upgrades });

function values(levels) {
  const v = {};
  for (const u of D.upgrades) v[u.Id] = u.Base + u.PerLevel * ((levels || {})[u.Id] || 0);
  return v;
}
function run(pieces, aim, levels, bonusCol) {
  const sim = new A.Sim(D, pieces, aim || 0, values(levels), bonusCol === undefined ? null : bonusCol);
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
