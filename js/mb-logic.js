/* マッチ棒パズルの しくみ（画面なし）。ブラウザでは window.MB、node では require で使う。
 * 盤面＝セルの並び（d：数字 7本、s：記号 5本）。各セルは ビットの重ね（mask）で 置いてある棒を表す。
 *  数字の棒  a:上 b:右上 c:右下 d:下 e:左下 f:左上 g:中（電卓の形）
 *  記号の棒  M:中よこ V:たて T:上よこ B:下よこ  →  − = M、＋ = M+V、＝ = T+B
 *  （≠ は入れない：≠ にすると たいていの式が「成り立つ」ので、答えが1つにならない）
 * 問題の種類  move1：1本動かす / take：1本取る / add：1本足す / move2：2本動かす / move3：3本動かす
 * twist（ひねり）のときだけ 記号の棒も 動かせる・記号の場所にも 置ける。
 * odd（手で作った問題だけ）：はじめの形が 式になっていない（＝が ない／2つ ある）。動かし方の決まりは 同じ。 */
(function (root) {
  'use strict';
  var SEG = 'abcdefg';
  var DIGITS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
  var D_MASK = DIGITS.map(function (s) { var m = 0; for (var i = 0; i < s.length; i++) m |= 1 << SEG.indexOf(s[i]); return m; });
  var MASK_D = {}; D_MASK.forEach(function (m, d) { MASK_D[m] = d; });
  var SYM = 'MVTB';
  var S_M = 1, S_V = 2, S_T = 4, S_B = 8;
  var MASK_S = {}; MASK_S[S_M] = '−'; MASK_S[S_M | S_V] = '+'; MASK_S[S_T | S_B] = '=';
  var SYM_MASK = { '−': S_M, '-': S_M, '+': S_M | S_V, '=': S_T | S_B };

  function bits(m) { var n = 0; while (m) { n += m & 1; m >>= 1; } return n; }

  /* 盤面を 式に読む。読めなければ null。{ text, ok（式が成り立つ） } */
  function read(cells, masks) {
    var groups = [], syms = [], cur = [];
    for (var i = 0; i < cells.length; i++) {
      if (cells[i] === 'd') {
        var d = MASK_D[masks[i]];
        if (d === undefined) return null;
        cur.push(d);
      } else {
        var s = MASK_S[masks[i]];
        if (!s) return null;
        groups.push(cur); syms.push(s); cur = [];
      }
    }
    groups.push(cur);
    if (groups.length !== 3) return null;
    var nums = [];
    for (var g = 0; g < 3; g++) {
      var a = groups[g];
      if (!a.length) return null;
      if (a.length > 1 && a[0] === 0) return null; // 先頭の 0 は だめ
      var v = 0; a.forEach(function (x) { v = v * 10 + x; });
      nums.push(v);
    }
    var cmp1 = syms[0] === '=', cmp2 = syms[1] === '=';
    if (cmp1 === cmp2) return null; // 比べる記号は ちょうど1つ
    var l, r;
    if (cmp2) { l = syms[0] === '+' ? nums[0] + nums[1] : nums[0] - nums[1]; r = nums[2]; }
    else { l = nums[0]; r = syms[1] === '+' ? nums[1] + nums[2] : nums[1] - nums[2]; }
    var text = groups[0].join('') + syms[0] + groups[1].join('') + syms[1] + groups[2].join('');
    return { text: text, ok: l === r };
  }

  /* 盤面を 文字に（式として 成り立たない・読めない形でも）。読めない形の所は ? */
  function show(cells, masks) {
    var s = '';
    for (var i = 0; i < cells.length; i++) {
      if (cells[i] === 'd') s += MASK_D[masks[i]] === undefined ? '?' : MASK_D[masks[i]];
      else s += MASK_S[masks[i]] || '?';
    }
    return s;
  }

  /* 位置の一覧。位置 = [セル番号, ビット]。twist でなければ 数字の棒だけ */
  function positions(cells, twist) {
    var out = [];
    for (var i = 0; i < cells.length; i++) {
      var n = cells[i] === 'd' ? 7 : 4;
      if (cells[i] === 's' && !twist) continue;
      for (var b = 0; b < n; b++) out.push([i, 1 << b]);
    }
    return out;
  }

  /* 初めの盤面から、種類どおりに 動かして 成り立つ 盤面を 全部 さがす（全探索）。
   * 返すのは 成り立つ盤面（masks の配列）の一覧。上限 limit をこえたら 打ち切り */
  function solve(p, limit) {
    limit = limit || 1e9;
    var pos = positions(p.cells, p.twist);
    var on = [], off = [];
    pos.forEach(function (q) { (p.init[q[0]] & q[1] ? on : off).push(q); });
    var nr = { move1: 1, move2: 2, move3: 3, take: 1, add: 0 }[p.type];
    var na = { move1: 1, move2: 2, move3: 3, take: 0, add: 1 }[p.type];
    var found = [];
    var m = p.init.slice();
    function test() {
      var r = read(p.cells, m);
      if (r && r.ok) found.push(m.slice());
    }
    function pickAdd(start, k) {
      if (found.length >= limit) return;
      if (k === 0) { test(); return; }
      for (var j = start; j < off.length; j++) { var q = off[j]; m[q[0]] ^= q[1]; pickAdd(j + 1, k - 1); m[q[0]] ^= q[1]; }
    }
    function pickRem(start, k) {
      if (k === 0) { pickAdd(0, na); return; }
      for (var j = start; j < on.length; j++) { var q = on[j]; m[q[0]] ^= q[1]; pickRem(j + 1, k - 1); m[q[0]] ^= q[1]; }
    }
    pickRem(0, nr);
    return found;
  }
  /* 2本・3本動かす問題は「少ない本数で解けてしまう」ものも 数える */
  function isUnique(p) {
    var r0 = read(p.cells, p.init);
    if (r0 ? r0.ok : !p.odd) return false; // はじめから 成り立っている・（odd でないのに）読めない は だめ
    if (!r0 && show(p.cells, p.init).indexOf('?') >= 0) return false; // odd でも 数字・記号の形は そろっていること
    var s = solve(p, 2);
    if (s.length !== 1) return false;
    var less = { move2: ['move1'], move3: ['move1', 'move2'] }[p.type] || [];
    for (var i = 0; i < less.length; i++) if (solve({ cells: p.cells, init: p.init, type: less[i], twist: p.twist }, 1).length) return false;
    return true;
  }
  /* 答えとの ちがい（取る棒・置く棒） */
  function diff(cells, a, b) {
    var rem = [], add = [];
    for (var i = 0; i < cells.length; i++) {
      var n = cells[i] === 'd' ? 7 : 4;
      for (var k = 0; k < n; k++) {
        var bit = 1 << k;
        if ((a[i] & bit) && !(b[i] & bit)) rem.push([i, bit]);
        if (!(a[i] & bit) && (b[i] & bit)) add.push([i, bit]);
      }
    }
    return { rem: rem, add: add };
  }

  /* ---------- 問題を つくる ---------- */
  /* 章の決まり：type の候補・数の けた・記号 */
  var CHAPTERS = [
    { no: 1, name: '1本動かす', types: ['move1'], twist: false, maxDigits: 3, ops: ['+', '−'] },
    { no: 2, name: '1本取る・足す', types: ['take', 'add'], twist: false, maxDigits: 3, ops: ['+', '−'] },
    { no: 3, name: '2本動かす', types: ['move2'], twist: false, maxDigits: 4, ops: ['+', '−'] },
    { no: 4, name: 'ひねり', types: ['move1', 'move1', 'move2'], twist: true, maxDigits: 4, ops: ['+', '−'] }
  ];

  function digitsOf(n) { return String(n).split('').map(Number); }
  /* 成り立つ式を 1つ（a op b = c か、c = a op b） */
  function randomEquation(rnd, ch) {
    for (var t = 0; t < 200; t++) {
      var op = ch.ops[Math.floor(rnd() * ch.ops.length)];
      var big = ch.maxDigits > 3 && rnd() < 0.7;
      var a = Math.floor(rnd() * (big ? 20 : 10)), b = Math.floor(rnd() * 10);
      var c = op === '+' ? a + b : a - b;
      if (c < 0) continue;
      var nd = digitsOf(a).length + digitsOf(b).length + digitsOf(c).length;
      if (nd > ch.maxDigits) continue;
      if (big && nd < 4) continue;
      var rev = ch.twist && rnd() < 0.3; // c = a op b の形
      var parts = rev ? [digitsOf(c), '=', digitsOf(a), op, digitsOf(b)] : [digitsOf(a), op, digitsOf(b), '=', digitsOf(c)];
      var cells = [], masks = [];
      parts.forEach(function (x) {
        if (typeof x === 'string') { cells.push('s'); masks.push(SYM_MASK[x]); }
        else x.forEach(function (d) { cells.push('d'); masks.push(D_MASK[d]); });
      });
      return { cells: cells.join(''), masks: masks };
    }
    return null;
  }
  /* 答えから さかのぼって 初めの盤面を つくる（答えが1つだけのものを 採用） */
  function makePuzzle(rnd, chNo, tries, wantType) {
    var ch = CHAPTERS[chNo - 1];
    tries = tries || 4000;
    for (var t = 0; t < tries; t++) {
      var eq = randomEquation(rnd, ch);
      if (!eq) continue;
      var type = wantType || ch.types[Math.floor(rnd() * ch.types.length)];
      var pos = positions(eq.cells, ch.twist);
      var on = [], off = [];
      pos.forEach(function (q) { (eq.masks[q[0]] & q[1] ? on : off).push(q); });
      // 答え → 初め は、取る⇄置く を 逆にする
      var nRem = { move1: 1, move2: 2, take: 0, add: 1 }[type]; // 答えから 抜く本数
      var nAdd = { move1: 1, move2: 2, take: 1, add: 0 }[type]; // 答えに 足す本数
      var init = eq.masks.slice();
      var used = {};
      var okPick = true;
      var picks = [];
      for (var k = 0; k < nRem; k++) {
        var q = on[Math.floor(rnd() * on.length)], key = q[0] + ':' + q[1];
        if (used[key]) { okPick = false; break; }
        used[key] = 1; init[q[0]] ^= q[1]; picks.push(q);
      }
      for (k = 0; k < nAdd && okPick; k++) {
        var q2 = off[Math.floor(rnd() * off.length)], key2 = q2[0] + ':' + q2[1];
        if (used[key2]) { okPick = false; break; }
        used[key2] = 1; init[q2[0]] ^= q2[1]; picks.push(q2);
      }
      if (!okPick) continue;
      // ひねりは 記号の棒が かかわるものだけ
      if (ch.twist && !picks.some(function (q) { return eq.cells[q[0]] === 's'; })) continue;
      var p = { ch: chNo, type: type, twist: ch.twist ? 1 : 0, cells: eq.cells, init: init, ans: eq.masks };
      if (!isUnique(p)) continue;
      return p;
    }
    return null;
  }
  /* 今日の1問（日付から決まる）。章は 曜日で 変える */
  function dailyPuzzle(dateStr, hash, rng) {
    var h = hash('matchbou:' + dateStr);
    var chNo = [1, 3, 4, 2, 4, 3, 4][h % 7];
    var rnd = rng(h);
    for (var i = 0; i < 20; i++) {
      var p = makePuzzle(rnd, chNo, 3000);
      if (p) return p;
    }
    return null;
  }

  var MB = {
    SEG: SEG, SYM: SYM, D_MASK: D_MASK, MASK_D: MASK_D, MASK_S: MASK_S, SYM_MASK: SYM_MASK, CHAPTERS: CHAPTERS,
    read: read, show: show, positions: positions, solve: solve, isUnique: isUnique, diff: diff, bits: bits,
    makePuzzle: makePuzzle, dailyPuzzle: dailyPuzzle,
    TYPE_LABEL: { move1: '1本動かす', move2: '2本動かす', move3: '3本動かす', take: '1本取る', add: '1本足す' }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MB;
  else root.MB = MB;
})(typeof window !== 'undefined' ? window : this);
