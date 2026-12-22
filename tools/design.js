/* 問題づくりの 道具（手で選ぶための 候補さがし）。  node tools/design.js '<cells>' <type> <twist> [odd] [min読める]
 * はやい全探索：セルごとに「なれる形（取る本数・足す本数）」の表を引いて 組み合わせる。
 * 採用する前に js/mb-logic.js の solve（別の書き方）で 確かめる（tools/build_stages.js と tests）。 */
'use strict';
const MB = require('../js/mb-logic.js');
const bits = MB.bits;
const DG = MB.D_MASK.map((m, d) => ({ m, ch: String(d) }));
const SG = [{ m: 1, ch: '−' }, { m: 3, ch: '+' }, { m: 12, ch: '=' }];
function trans(list) { // from mask → [{m, r, a}]
  const t = {};
  list.forEach(x => { t[x.m] = list.map(y => ({ m: y.m, r: bits(x.m & ~y.m), a: bits(y.m & ~x.m) })); });
  return t;
}
const TD = trans(DG), TS = trans(SG);
const NR = { move1: 1, move2: 2, move3: 3, take: 1, add: 0 }, NA = { move1: 1, move2: 2, move3: 3, take: 0, add: 1 };
/* 種類どおり（ちょうど nr 本取り na 本置く）で 読める式になる盤面。cb(masks, ok) */
function each(cells, init, nr, na, twist, cb) {
  const n = cells.length, m = init.slice();
  (function go(i, r, a) {
    if (i === n) { if (r === 0 && a === 0) { const x = MB.read(cells, m); if (x) cb(m, x.ok, x); } return; }
    const isS = cells[i] === 's';
    if (isS && !twist) { go(i + 1, r, a); return; }
    const t = (isS ? TS : TD)[init[i]];
    for (let k = 0; k < t.length; k++) { const c = t[k]; if (c.r <= r && c.a <= a) { m[i] = c.m; go(i + 1, r - c.r, a - c.a); } }
    m[i] = init[i];
  })(0, nr, na);
}
function solutions(p, type) {
  const out = []; type = type || p.type;
  each(p.cells, p.init, NR[type], NA[type], p.twist, (m, ok) => { if (ok) out.push(m.slice()); });
  return out;
}
function readableCount(p) { let n = 0; each(p.cells, p.init, NR[p.type], NA[p.type], p.twist, () => n++); return n; }
function shortcut(p) {
  if (p.type === 'move2') return solutions(p, 'move1').length;
  if (p.type === 'move3') return solutions(p, 'move1').length + solutions(p, 'move2').length;
  return 0;
}
function show(cells, masks) {
  let s = '';
  for (let i = 0; i < cells.length; i++) s += cells[i] === 'd' ? (MB.MASK_D[masks[i]] === undefined ? '?' : MB.MASK_D[masks[i]]) : (MB.MASK_S[masks[i]] || '?');
  return s;
}
function parse(text) { // '12+3=15' → {cells, masks}
  const cells = [], masks = [];
  for (const c of text) {
    if (/\d/.test(c)) { cells.push('d'); masks.push(MB.D_MASK[+c]); }
    else { cells.push('s'); masks.push(MB.SYM_MASK[c === '-' ? '−' : c]); }
  }
  return { cells: cells.join(''), masks };
}
/* 文字で 1問を 調べる：info('6+4=4','move1',1) */
function info(q, type, twist) {
  const e = parse(q), p = { cells: e.cells, init: e.masks, type, twist: twist ? 1 : 0 };
  const sols = solutions(p);
  return { q, type, twist: p.twist, sols: sols.map(m => show(p.cells, m)), shortcut: shortcut(p), readable: readableCount(p), p };
}
/* cells の形の はじめの盤面を 全部 回して、答えが1つ（近道なし）のものを 返す。
 * odd: 0 ふつう（読める・成り立たない式から）/ 1 式になっていない形（＝が 0こ か 2こ）から */
function search(cells, type, twist, odd, pre) {
  const n = cells.length, init = new Array(n), out = [];
  const symIdx = []; for (let i = 0; i < n; i++) if (cells[i] === 's') symIdx.push(i);
  (function go(i) {
    if (i === n) {
      const r0 = MB.read(cells, init);
      if (odd) { if (r0) return; const eq = symIdx.filter(j => init[j] === 12).length; if (eq === 1) return; /* 先頭0など */ }
      else if (!r0 || r0.ok) return;
      if (odd) { // 数は ふつうに 読めること（先頭の0なし）
        let ok = true, first = true;
        for (let j = 0; j < n; j++) { if (cells[j] === 's') first = true; else { if (first && init[j] === MB.D_MASK[0] && j + 1 < n && cells[j + 1] === 'd') ok = false; first = false; } }
        if (!ok) return;
      }
      const p = { cells, init: init.slice(), type, twist };
      if (pre && !pre(p)) return;
      const s = solutions(p);
      if (s.length !== 1) return;
      if (shortcut(p)) return;
      p.ans = s[0];
      out.push(p);
      return;
    }
    const g = cells[i] === 'd' ? DG : SG;
    for (let k = 0; k < g.length; k++) { init[i] = g[k].m; go(i + 1); }
  })(0);
  return out;
}
function feat(p) {
  let sym = 0, ch = 0; const gs = new Set(); let g = 0;
  for (let i = 0; i < p.cells.length; i++) {
    if (p.cells[i] === 's') { g++; if (p.init[i] !== p.ans[i]) { sym++; ch++; } }
    else if (p.init[i] !== p.ans[i]) { ch++; gs.add(g); }
  }
  return { q: show(p.cells, p.init), a: show(p.cells, p.ans), readable: readableCount(p), sym, ch, nums: gs.size };
}
module.exports = { each, solutions, readableCount, shortcut, show, parse, info, search, feat, NR, NA };
if (require.main === module) {
  const [cells, type, tw, odd, minR] = process.argv.slice(2);
  const res = search(cells, type, +tw || 0, +odd || 0).map(p => Object.assign(feat(p), {}));
  res.sort((x, y) => y.readable - x.readable);
  console.log(res.length + '問');
  res.filter(f => f.readable >= (+minR || 0)).slice(0, 400).forEach(f => console.log([f.q, '→', f.a, '読める' + f.readable, '記号' + f.sym, 'かわるセル' + f.ch, '数' + f.nums].join('\t')));
}
