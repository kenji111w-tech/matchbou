/* マッチ棒パズル：画面と操作 */
(function () {
  'use strict';
  var HM = window.HM, MB = window.MB, $ = HM.$;
  var STAGES = window.MB_STAGES || [];
  var GID = 'match';

  /* ---------- 仮決めの数字 ---------- */
  var C = {
    PAR: [20, 30, 45, 45],   // 章ごとの ★3 の目安（秒）。★2 は その3倍まで
    LIFT_PX: 38,             // つまんだ棒を 指の上に 浮かせる量
    PICK_PX: 26,             // つまめる距離（画面の px の最小）
    SNAP_PX: 34,             // 置ける場所に 吸いつく距離（画面の px の最小）
    CLEAR_WAIT: 1100         // 解けてから 結果までの間
  };
  /* 盤面の形（SVG の単位） */
  var G_ = { DW: 64, SW: 50, GAP: 12, H: 120, PAD: 16, L: 44, LS: 38, T: 9 };
  var SEGPOS = [ // a b c d e f g ： [x, y, たて?]
    [32, 10, 0], [56, 35, 1], [56, 85, 1], [32, 110, 0], [8, 85, 1], [8, 35, 1], [32, 60, 0]
  ];
  var SYMPOS = [[25, 60, 0], [25, 60, 1], [25, 44, 0], [25, 76, 0]]; // M V T B（＝の2本は 少し はなす：指で ねらい分けやすいように）

  function stars(chNo, t, hints) {
    var par = C.PAR[chNo - 1] || 45;
    if (hints === 0 && t <= par) return 3;
    if (hints <= 1 && t <= par * 3) return 2;
    return 1;
  }

  /* ---------- 進み具合の保存（extra に 文字で） ---------- */
  function progStr() {
    var s = HM.store.getExtra(GID, 'prog', '');
    if (typeof s !== 'string') s = '';
    s = s.replace(/[^0-3]/g, '0');
    while (s.length < STAGES.length) s += '0';
    return s.slice(0, STAGES.length);
  }
  function starOf(i) { return +progStr()[i] || 0; }
  function setStar(i, v) {
    var s = progStr();
    if (v <= (+s[i] || 0)) return false;
    s = s.slice(0, i) + v + s.slice(i + 1);
    HM.store.setExtra(GID, 'prog', s);
    return true;
  }
  function times() {
    var t = String(HM.store.getExtra(GID, 'times', '')).split(',').map(function (x) { var n = parseInt(x, 10); return n > 0 ? n : 0; });
    while (t.length < STAGES.length) t.push(0);
    return t.slice(0, STAGES.length);
  }
  function setTime(i, sec) {
    var t = times();
    if (t[i] && t[i] <= sec) return;
    t[i] = sec;
    HM.store.setExtra(GID, 'times', t.join(','));
  }
  function clearedCount() { var s = progStr(), n = 0; for (var i = 0; i < s.length; i++) if (s[i] !== '0') n++; return n; }
  function starTotal() { var s = progStr(), n = 0; for (var i = 0; i < s.length; i++) n += +s[i]; return n; }
  function star3Count() { var s = progStr(), n = 0; for (var i = 0; i < s.length; i++) if (s[i] === '3') n++; return n; }
  function unlocked(i) { return i === 0 || starOf(i - 1) > 0 || starOf(i) > 0; }
  function firstUnsolved() { var s = progStr(); var k = s.indexOf('0'); return k < 0 ? STAGES.length - 1 : k; }
  function chapterRange(no) {
    var a = -1, b = -1;
    STAGES.forEach(function (p, i) { if (p.ch === no) { if (a < 0) a = i; b = i; } });
    return [a, b];
  }
  function chapterDone(no) { var r = chapterRange(no); if (r[0] < 0) return false; for (var i = r[0]; i <= r[1]; i++) if (!starOf(i)) return false; return true; }

  /* ---------- 問題の入れかえ（2026-12-23：30問を 手で作った問題に）----------
   * 入れかえた番号の ★とタイムだけ 最初からにする。もとの記録は 写しを残す（localStorage の matchbou.stages1.archive と、記録の中の progV1 / timesV1）。
   * ほかの問題の記録・統計・実績・今日の1問は さわらない。お知らせは 1回だけ。 */
  var REV = window.MB_STAGES_REV || { rev: 1, changed: [] };
  var ARCHIVE_KEY = 'matchbou.stages1.archive';
  function migrateStages() {
    var have = HM.store.getExtra(GID, 'stagesRev', 0);
    if (typeof have !== 'number') have = 0;
    if (have >= REV.rev) return;
    var prog0 = HM.store.getExtra(GID, 'prog', ''), times0 = HM.store.getExtra(GID, 'times', '');
    var played = typeof prog0 === 'string' && /[1-3]/.test(prog0);
    if (played) {
      var p = progStr(), t = times(), lost = 0;
      REV.changed.forEach(function (no) {
        var i = no - 1;
        if (i < 0 || i >= STAGES.length) return;
        if (p[i] !== '0') lost++;
        p = p.slice(0, i) + '0' + p.slice(i + 1);
        t[i] = 0;
      });
      if (HM.store.getExtra(GID, 'progV1', null) === null) {
        HM.store.setExtra(GID, 'progV1', prog0);
        HM.store.setExtra(GID, 'timesV1', typeof times0 === 'string' ? times0 : '');
      }
      try {
        if (HM.store.available() && window.localStorage.getItem(ARCHIVE_KEY) === null) {
          window.localStorage.setItem(ARCHIVE_KEY, JSON.stringify({ rev: 1, date: HM.today(), prog: prog0, times: typeof times0 === 'string' ? times0 : '', changed: REV.changed }));
        }
      } catch (e) { /* 写しが 書けなくても 記録の中の progV1 が ある */ }
      HM.store.setExtra(GID, 'prog', p);
      HM.store.setExtra(GID, 'times', t.join(','));
      HM.store.setExtra(GID, 'stagesNews', lost + 1); // お知らせ待ち（1 + 最初からになった問題の数）
    }
    HM.store.setExtra(GID, 'stagesRev', REV.rev);
  }
  migrateStages();

  var cursor = firstUnsolved();
  var playMode = 'stage';

  /* ---------- 盤面の SVG ---------- */
  function layout(cells) {
    var xs = [], x = G_.PAD;
    for (var i = 0; i < cells.length; i++) { xs.push(x); x += (cells[i] === 'd' ? G_.DW : G_.SW) + G_.GAP; }
    return { xs: xs, w: x - G_.GAP + G_.PAD, h: G_.H + G_.PAD * 2 - 4 };
  }
  function bitIndex(bit) { var k = 0; while (bit > 1) { bit >>= 1; k++; } return k; }
  function posGeom(cells, lay, cell, bit) {
    var p = cells[cell] === 'd' ? SEGPOS[bitIndex(bit)] : SYMPOS[bitIndex(bit)];
    return { x: lay.xs[cell] + p[0], y: p[1] + G_.PAD - 2, v: p[2], len: cells[cell] === 'd' ? G_.L : G_.LS };
  }
  function stickSVG(g, cls, attrs) {
    var L = g.len, T = G_.T;
    return '<g class="stick ' + (cls || '') + '" transform="translate(' + g.x + ' ' + g.y + ') rotate(' + (g.v ? 90 : 0) + ')"' + (attrs || '') + '>' +
      '<rect class="st-shadow" x="' + (-L / 2 + 1.5) + '" y="' + (-T / 2 + 2.5) + '" width="' + L + '" height="' + T + '" rx="' + T / 2 + '"/>' +
      '<rect class="st-wood" x="' + (-L / 2) + '" y="' + (-T / 2) + '" width="' + L + '" height="' + T + '" rx="' + T / 2 + '"/>' +
      '<rect class="st-grain" x="' + (-L / 2 + 3) + '" y="' + (-T / 2 + 1.6) + '" width="' + (L - 12) + '" height="1.6" rx=".8"/>' +
      '<ellipse class="st-head" cx="' + (L / 2 - 5) + '" cy="0" rx="6.6" ry="5.8"/></g>';
  }
  function slotSVG(g, key) {
    var L = g.len, T = G_.T + 4;
    return '<g class="slot" data-k="' + key + '" transform="translate(' + g.x + ' ' + g.y + ') rotate(' + (g.v ? 90 : 0) + ')">' +
      '<rect x="' + (-L / 2) + '" y="' + (-T / 2) + '" width="' + L + '" height="' + T + '" rx="' + T / 2 + '"/></g>';
  }
  /* 盤面をまるごと描く。opts: { masks, slots:[key], liftKey, hintKey, hintSlot, staticOnly } */
  function boardSVG(p, masks, opts) {
    opts = opts || {};
    var lay = layout(p.cells);
    var s = '<svg class="mb-svg" viewBox="0 0 ' + lay.w + ' ' + lay.h + '" role="img" aria-label="' + HM.esc(opts.label || '') + '">';
    // 記号の置き場の目印（ひねりのときだけ・うすく）
    var slots = opts.slots || [];
    slots.forEach(function (k) {
      var a = k.split(':');
      s += slotSVG(posGeom(p.cells, lay, +a[0], +a[1]), k);
    });
    for (var i = 0; i < p.cells.length; i++) {
      var n = p.cells[i] === 'd' ? 7 : 4;
      if (p.cells[i] === 'd' && !opts.staticOnly) {
        // 消えている棒の うすい影（電卓の形が わかるように）
        for (var b0 = 0; b0 < 7; b0++) {
          if (masks[i] & (1 << b0)) continue;
          var g0 = posGeom(p.cells, lay, i, 1 << b0);
          s += '<g class="ghost" transform="translate(' + g0.x + ' ' + g0.y + ') rotate(' + (g0.v ? 90 : 0) + ')"><rect x="' + (-g0.len / 2 + 4) + '" y="-1.5" width="' + (g0.len - 8) + '" height="3" rx="1.5"/></g>';
        }
      }
      for (var b = 0; b < n; b++) {
        var bit = 1 << b;
        if (!(masks[i] & bit)) continue;
        var key = i + ':' + bit;
        var cls = (opts.liftKey === key ? 'lifted' : '') + (opts.hintKey === key ? ' hint' : '') + (opts.movedKeys && opts.movedKeys[key] ? ' moved' : '') +
          (p.cells[i] === 's' && !p.twist ? ' fixed' : '');
        s += stickSVG(posGeom(p.cells, lay, i, bit), cls, ' data-k="' + key + '"');
      }
    }
    s += '</svg>';
    return s;
  }

  /* ---------- 1問の状態 ---------- */
  var P = null;     // いまの問題
  var S = null;     // { masks, tray, hist:[], hints, t0, done, label }
  var timerT = 0;
  var LIM = { move1: [1, 1], move2: [2, 2], move3: [3, 3], take: [1, 0], add: [0, 1] };
  var TRAY0 = { move1: 0, move2: 0, move3: 0, take: 0, add: 1 };
  var TRAY_END = { move1: 0, move2: 0, move3: 0, take: 1, add: 0 };

  function counts(masks) {
    var d = MB.diff(P.cells, P.init, masks);
    return { rem: d.rem.length, add: d.add.length, d: d };
  }
  function trayOf(masks) { var c = counts(masks); return TRAY0[P.type] + c.rem - c.add; }
  function movableKeys() {
    return MB.positions(P.cells, P.twist).map(function (q) { return q[0] + ':' + q[1]; });
  }
  function isOn(masks, key) { var a = key.split(':'); return !!(masks[+a[0]] & +a[1]); }
  function toggle(masks, key) { var a = key.split(':'); masks[+a[0]] ^= +a[1]; }
  function isOrig(key) { return isOn(P.init, key); }

  function taskText() {
    return { move1: 'マッチを<b>1本</b>動かして 正しい式に', move2: 'マッチを<b>2本</b>動かして 正しい式に', move3: 'マッチを<b>3本</b>動かして 正しい式に',
      take: 'マッチを<b>1本</b>取って 正しい式に', add: 'マッチを<b>1本</b>足して 正しい式に' }[P.type];
  }

  function startPuzzle(p, mode, idx) {
    P = p; playMode = mode;
    S = { masks: p.init.slice(), hist: [], hints: 0, t0: Date.now(), done: false, idx: idx, hintKey: null, hintSlot: null, drag: null };
    G.show('scr-play');
    $('#mb-name').textContent = mode === 'daily' ? '今日の1問' : '第' + (idx + 1) + '問';
    $('#mb-chap').textContent = mode === 'daily' ? HM.shortDate(HM.today()) + '・' + MB.TYPE_LABEL[p.type] + (p.twist ? '・ひねり' : '')
      : '第' + p.ch + '章 ' + MB.CHAPTERS[p.ch - 1].name;
    $('#mb-par').textContent = '★3 ' + C.PAR[p.ch - 1] + '秒';
    $('#mb-task').innerHTML = taskText() + (p.twist ? '<em>記号も動かせる</em>' : '');
    $('#mb-tray').hidden = !(p.type === 'take' || p.type === 'add');
    $('#mb-status').textContent = '';
    $('#mb-status').className = 'mb-status';
    render();
    clearInterval(timerT);
    timerT = setInterval(tick, 250);
    tick();
    HM.sound.bgmStart();
  }
  function elapsed() { return Math.floor(((S.doneAt || Date.now()) - S.t0) / 1000); }
  function fmtT(sec) { return Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0' : '') + (sec % 60); }
  function tick() { if (S) $('#mb-time').textContent = fmtT(elapsed()); }

  var lay = null, svgEl = null;
  function render() {
    var movedKeys = {};
    var c = counts(S.masks);
    c.d.add.forEach(function (q) { movedKeys[q[0] + ':' + q[1]] = 1; });
    var slots = [];
    if (S.drag) {
      movableKeys().forEach(function (k) { if (!isOn(S.masks, k)) slots.push(k); });
    }
    var shown = S.masks.slice();
    if (S.drag && S.drag.from !== 'tray') toggle(shown, S.drag.from); // つまんでいる棒は 盤面から 消して 指の上に
    $('#mb-board').innerHTML = boardSVG(P, shown, { slots: slots, hintKey: S.hintKey, movedKeys: movedKeys, label: readLabel(S.masks) });
    svgEl = $('#mb-board svg');
    lay = layout(P.cells);
    if (S.hintSlot) {
      var hs = svgEl.querySelector('.slot[data-k="' + S.hintSlot + '"]');
      if (hs) hs.classList.add('hint');
      else {
        var a = S.hintSlot.split(':');
        svgEl.insertAdjacentHTML('afterbegin', slotSVG(posGeom(P.cells, lay, +a[0], +a[1]), S.hintSlot).replace('class="slot"', 'class="slot hint"'));
      }
    }
    if (S.drag && S.drag.hot) {
      var hot = svgEl.querySelector('.slot[data-k="' + S.drag.hot + '"]');
      if (hot) hot.classList.add('hot');
    }
    svgEl.classList.toggle('dragging', !!S.drag);
    // 置き場
    var tr = trayOf(S.masks) - (S.drag && S.drag.from === 'tray' ? 1 : 0);
    var th = '';
    for (var i = 0; i < tr; i++) th += '<svg class="tray-stick" viewBox="-26 -9 52 18" data-tray="1">' + stickSVG({ x: 0, y: 0, v: 0, len: G_.L }, S.hintKey === 'tray' ? 'hint' : '') + '</svg>';
    if (!tr) th = '<span class="tray-empty">' + (P.type === 'take' ? 'ここへ 1本 持ってくる' : '空') + '</span>';
    $('#mb-tray-sticks').innerHTML = th;
    $('#mb-tray').classList.toggle('hot', !!(S.drag && S.drag.hot === 'tray'));
    $('#mb-tray').classList.toggle('hint', S.hintSlot === 'tray');
    var lim = LIM[P.type];
    var used = Math.max(c.rem, c.add);
    $('#mb-count').textContent = (P.type === 'add' ? '足した ' + c.add : P.type === 'take' ? '取った ' + c.rem : '動かした ' + used) + ' / ' + Math.max(lim[0], lim[1]) + '本';
    $('#mb-undo').disabled = !S.hist.length || S.done;
    $('#mb-reset').disabled = !S.hist.length || S.done;
    $('#mb-hint').disabled = S.done;
    $('#mb-hints').textContent = S.hints ? '（' + S.hints + '回）' : '';
  }
  function readLabel(m) { var r = MB.read(P.cells, m); return r ? '式 ' + r.text + (r.ok ? '（成り立っている）' : '（成り立っていない）') : '式として読めない形'; }

  function status(msg, kind) {
    var el = $('#mb-status');
    el.textContent = msg;
    el.className = 'mb-status' + (kind ? ' ' + kind : '');
  }

  /* 1本を from → to に（キーは 'cell:bit' か 'tray'）。できなければ 理由の文字列 */
  function canPick(from) {
    if (from === 'tray') return trayOf(S.masks) > 0 ? '' : '置き場は空です';
    if (P.cells[+from.split(':')[0]] === 's' && !P.twist) return 'この問題では記号は動かせません';
    var lim = LIM[P.type];
    if (isOrig(from)) {
      var c = counts(S.masks);
      if (lim[0] === 0) return 'この問題は足すだけ（元の棒は動かせません）';
      if (c.rem >= lim[0]) return '動かせるのは' + lim[0] + '本まで。「1手戻す」で戻せます';
    }
    return '';
  }
  function tryMove(from, to) {
    if (from === to) return 'same';
    var m = S.masks.slice();
    if (from !== 'tray') toggle(m, from);
    if (to !== 'tray') { if (isOn(m, to)) return 'そこには置けません'; toggle(m, to); }
    else if (P.type !== 'take' && P.type !== 'add') return 'この問題は置き場を使いません';
    var c = counts(m), lim = LIM[P.type];
    if (c.rem > lim[0]) return '動かせるのは' + lim[0] + '本まで';
    if (c.add > lim[1]) return lim[1] === 0 ? 'この問題は取るだけ（置き場へ）' : '置けるのは' + lim[1] + '本まで';
    S.hist.push(S.masks);
    S.masks = m;
    S.hintKey = null; S.hintSlot = null;
    return '';
  }
  function afterMove() {
    var c = counts(S.masks);
    var r = MB.read(P.cells, S.masks);
    var full = trayOf(S.masks) === TRAY_END[P.type] && (c.rem > 0 || c.add > 0) && c.rem - c.add === LIM[P.type][0] - LIM[P.type][1];
    var lim = LIM[P.type];
    if (r && r.ok && full) { solved(); return; }
    if (!r) status('このままでは式として読めません', '');
    else if (c.rem >= lim[0] && c.add >= lim[1]) status(r.text.replace(/=/, ' = ') + '　…成り立っていません', 'ng');
    else status('', '');
  }

  function solved() {
    S.done = true;
    S.doneAt = Date.now();
    clearInterval(timerT);
    tick();
    render();
    svgEl.classList.add('solved');
    var r = MB.read(P.cells, S.masks);
    status('正解　' + r.text, 'ok');
    HM.sound.play('solve');
    HM.vibrate([15, 40, 25]);
    var mine = S;
    setTimeout(function () { if (S === mine) finish(); }, C.CLEAR_WAIT); // 待っている間に ほかの問題を開いていたら 何もしない
  }

  function finish() {
    HM.sound.bgmStop();
    var t = elapsed(), st = stars(P.ch, t, S.hints);
    var idx = S.idx, mode = playMode;
    var prevStar = mode === 'stage' ? starOf(idx) : 0;
    var improved = false;
    if (mode === 'stage') { improved = setStar(idx, st); setTime(idx, Math.max(1, t)); }
    else { HM.store.setExtra(GID, 'dailyDate', HM.today()); HM.store.maxStat(GID, 'dailyBest_' + HM.today().replace(/-/g, ''), st); }
    var firstDaily = mode === 'daily' && HM.store.getExtra(GID, 'dailyDone', '') !== HM.today();
    if (firstDaily) { HM.store.setExtra(GID, 'dailyDone', HM.today()); HM.store.addStat(GID, 'dailyCount', 1); }
    HM.store.addStat(GID, 'solved', 1);
    if (!S.hints) HM.store.addStat(GID, 'noHint', 1);
    HM.store.maxStat(GID, 'fastest', -t); // 小さいほど よい → 負で 最大
    HM.store.addStat(GID, 'secs', t);
    var rec = { score: st, time: t, hints: S.hints, stage: mode === 'stage' ? idx + 1 : 0, ch: P.ch, type: P.type };
    var before = MB.show(P.cells, P.init), after = MB.read(P.cells, S.masks).text; // はじめの形は 式になっていないことがある（＝がない・2つ）
    var next = mode === 'stage' ? (idx + 1 < STAGES.length ? idx + 1 : firstUnsolved()) : firstUnsolved();
    cursor = next;
    var starHTML = '<div class="mb-stars" id="res-stars" aria-label="★' + st + '">' + [1, 2, 3].map(function (k) { return '<span class="' + (k <= st ? 'on' : '') + '">' + (k <= st ? '★' : '☆') + '</span>'; }).join('') + '</div>';
    var notes = [];
    if (mode === 'stage' && prevStar && !improved) notes.push('この問題の記録：★' + prevStar + '（更新なし）');
    if (mode === 'stage' && prevStar && improved) notes.push('★' + prevStar + ' → ★' + st + ' に更新');
    if (mode === 'stage' && chapterDone(P.ch) && STAGES[idx + 1] && STAGES[idx + 1].ch !== P.ch && !prevStar) notes.push('第' + P.ch + '章 修了。次は 第' + (P.ch + 1) + '章「' + MB.CHAPTERS[P.ch].name + '」');
    var extra = '<div class="panel mb-eq"><h3>' + (mode === 'daily' ? '今日の1問（' + HM.shortDate(HM.today()) + '）' : '第' + (idx + 1) + '問・' + MB.TYPE_LABEL[P.type]) + '</h3>' +
      '<div class="mb-eq-row"><div class="mb-mini">' + boardSVG(P, P.init, { staticOnly: true, label: '問題 ' + before }) + '</div><span class="mb-arrow">→</span>' +
      '<div class="mb-mini">' + boardSVG(P, S.masks, { staticOnly: true, label: '答え ' + after }) + '</div></div>' +
      '<p class="mb-eq-text"><span>' + HM.esc(before) + '</span> → <b>' + HM.esc(after) + '</b></p></div>';
    var share = [(mode === 'daily' ? '今日の1問（' + HM.today() + '）' : '第' + (idx + 1) + '問') + ' ' + '★★★'.slice(0, st) + '☆☆☆'.slice(0, 3 - st) + '　' + fmtT(t) + (S.hints ? '・ヒント' + S.hints + '回' : '・ヒントなし')];
    if (mode === 'stage') share.push('進み ' + clearedCount() + '/' + STAGES.length + '問・★' + starTotal());
    G.finish({
      rec: rec, mode: mode,
      subHTML: '<div class="mb-sub">' + fmtT(t) + '・' + (S.hints ? 'ヒント' + S.hints + '回' : 'ヒントなし') + '</div>',
      extraHTML: extra,
      stats: [[fmtT(t), 'タイム', 'res-time'], [S.hints + '<small>回</small>', 'ヒント', 'res-hints'],
        [mode === 'stage' ? clearedCount() + '<small>/' + STAGES.length + '</small>' : HM.store.stat(GID, 'dailyCount') + '<small>回</small>', mode === 'stage' ? '解いた問題' : '今日の1問 通算', 'res-prog']],
      notes: notes,
      shareLines: share,
      cardScore: fmtT(t), cardUnit: '', cardStars: st, cardStarMax: 3,
      cardLines: [mode === 'daily' ? '今日の1問' : '第' + (idx + 1) + '問・' + MB.TYPE_LABEL[P.type], before + ' → ' + after, S.hints ? 'ヒント ' + S.hints + '回' : 'ヒントなし'],
      afterShow: function () {
        var cmp = $('#res-cmp'); if (cmp) cmp.hidden = true;
        $('#res-num').innerHTML = starHTML; // 大きな数字の代わりに ★を出す
        var again = $('#again');
        if (mode === 'stage' && clearedCount() >= STAGES.length && idx === STAGES.length - 1) again.textContent = '第1問から 見直す';
        else again.textContent = '次の問題（第' + (cursor + 1) + '問）';
        if (mode === 'stage' && clearedCount() >= STAGES.length && idx === STAGES.length - 1) cursor = 0;
      }
    });
    S = null;
  }

  function quit() {
    if (!S || S.done) return; // 解けた直後（結果が出るまでの間）は 中断しない（解いた記録を 落とさない）
    HM.sound.play('tap');
    clearInterval(timerT);
    HM.sound.bgmStop();
    S = null;
    G.paintReady();
    G.show('scr-ready');
  }

  /* ---------- 指の操作（つまむ → 運ぶ → 置く） ---------- */
  function svgPoint(cx, cy) {
    var r = svgEl.getBoundingClientRect(), vb = svgEl.viewBox.baseVal;
    var k = vb.width / r.width;
    return { x: (cx - r.left) * k, y: (cy - r.top) * k, k: k };
  }
  function segDist(px, py, g) {
    var hx = g.v ? 0 : g.len / 2, hy = g.v ? g.len / 2 : 0;
    var ax = g.x - hx, ay = g.y - hy, bx = g.x + hx, by = g.y + hy;
    var dx = bx - ax, dy = by - ay, t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
    t = Math.max(0, Math.min(1, t));
    var qx = ax + t * dx - px, qy = ay + t * dy - py;
    return Math.sqrt(qx * qx + qy * qy);
  }
  /* いちばん近い位置。記号の場所は 棒が重なる（＋の よこ・たて、＝の 上下と たて）ので、
   * 棒までの距離が 同じくらいなら「まん中が近いほう」を えらぶ（＝の上の段を ねらえば 上の よこ棒）。
   * prefer(key) があれば、同じ記号の中で ほぼ重なっている候補（TIE 以内）は prefer が true のほうを えらぶ。 */
  var TIE = 5, CENTER_W = 0.35;
  function nearest(keys, pt, maxD, prefer) {
    var best = null, bs = Infinity, cand = [];
    keys.forEach(function (k) {
      var a = k.split(':'), g = posGeom(P.cells, lay, +a[0], +a[1]);
      var d = segDist(pt.x, pt.y, g);
      if (d >= maxD) return;
      var cx = g.x - pt.x, cy = g.y - pt.y;
      var sc = d + CENTER_W * Math.sqrt(cx * cx + cy * cy);
      if (P.cells[+a[0]] === 's' && +a[1] === 2) sc += 1.5; // まん中では よこ棒を 先に（たて棒は よこ棒と 同じ場所に 重なる）
      cand.push([k, d, sc]);
      if (sc < bs) { bs = sc; best = k; }
    });
    if (best && prefer && P.cells[+best.split(':')[0]] === 's' && !prefer(best)) {
      var cell = best.split(':')[0], alt = null, as = Infinity;
      cand.forEach(function (c) {
        if (c[0].split(':')[0] === cell && c[1] <= TIE && c[2] < as && prefer(c[0])) { alt = c[0]; as = c[2]; }
      });
      if (alt) best = alt;
    }
    return best;
  }
  /* 記号の場所で、その棒を 取った／置いた あとの形が 記号（− ＋ ＝）として 読めるか */
  function symValidAfter(key, without) {
    var a = key.split(':'), i = +a[0], m = S.masks[i];
    if (P.cells[i] !== 's') return false;
    if (without && without !== 'tray' && +without.split(':')[0] === i) m &= ~(+without.split(':')[1]);
    m ^= +a[1];
    return !!MB.MASK_S[m];
  }
  function overTray(cx, cy) {
    var t = $('#mb-tray');
    if (t.hidden) return false;
    var r = t.getBoundingClientRect();
    return cx >= r.left - 10 && cx <= r.right + 10 && cy >= r.top - 16 && cy <= r.bottom + 10;
  }
  var dragEl = $('#mb-drag');
  function drawDrag(cx, cy, vert) {
    var r = svgEl.getBoundingClientRect(), sc = r.width / svgEl.viewBox.baseVal.width;
    var L = G_.L * sc * 1.1;
    dragEl.hidden = false;
    dragEl.innerHTML = '<svg viewBox="-28 -28 56 56" style="width:' + (56 * sc * 1.1) + 'px;height:' + (56 * sc * 1.1) + 'px">' + stickSVG({ x: 0, y: 0, v: vert, len: G_.L }, 'lifted') + '</svg>';
    dragEl.style.transform = 'translate(' + (cx - 28 * sc * 1.1) + 'px,' + (cy - C.LIFT_PX - 28 * sc * 1.1) + 'px)';
    dragEl.dataset.l = L;
  }
  function pickAt(cx, cy, fromTray) {
    if (!S || S.done || S.drag) return false;
    var from;
    if (fromTray) from = 'tray';
    else {
      var pt = svgPoint(cx, cy);
      var on = movableKeys().filter(function (k) { return isOn(S.masks, k); });
      if (!P.twist) { /* 記号は つまめないが、さわったら 知らせる */ }
      from = nearest(on, pt, Math.max(24, C.PICK_PX * pt.k), function (k) { return symValidAfter(k, null); }); // ＋の まん中を つまんだら たて棒（取ると −になるほう）
      if (!from) {
        if (!P.twist) {
          var syms = [];
          for (var i = 0; i < P.cells.length; i++) if (P.cells[i] === 's') for (var b = 0; b < 4; b++) if (S.masks[i] & (1 << b)) syms.push(i + ':' + (1 << b));
          if (nearest(syms, pt, Math.max(20, 20 * pt.k))) { status('この問題では記号は動かせません', 'warn'); shake(); }
        }
        return false;
      }
    }
    var why = canPick(from);
    if (why) { status(why, 'warn'); shake(); HM.sound.play('nope'); return false; }
    var vert = 0;
    if (from !== 'tray') { var a = from.split(':'); vert = posGeom(P.cells, lay, +a[0], +a[1]).v; }
    S.drag = { from: from, hot: null, vert: vert, x: cx, y: cy };
    HM.sound.play('pick');
    HM.vibrate(8);
    status('', '');
    render();
    drawDrag(cx, cy, vert);
    return true;
  }
  function moveDrag(cx, cy) {
    if (!S || !S.drag) return;
    var d = S.drag;
    d.x = cx; d.y = cy;
    var pt = svgPoint(cx, cy - C.LIFT_PX);
    var empty = movableKeys().filter(function (k) { return !isOn(S.masks, k) || k === d.from; });
    var hot = nearest(empty, pt, Math.max(30, C.SNAP_PX * pt.k), function (k) { return k !== d.from && symValidAfter(k, d.from); }); // −の上に置くなら たて（＋になるほう）
    if (!hot && overTray(cx, cy - C.LIFT_PX / 2) && (P.type === 'take' || P.type === 'add')) hot = 'tray';
    var vert = d.vert;
    if (hot && hot !== 'tray') { var a = hot.split(':'); vert = posGeom(P.cells, lay, +a[0], +a[1]).v; }
    if (hot === 'tray') vert = 0;
    if (hot !== d.hot) {
      d.hot = hot;
      if (hot) HM.sound.play('hover');
      render();
    }
    drawDrag(cx, cy, vert);
    dragEl.classList.toggle('snap', !!hot);
  }
  function dropDrag() {
    if (!S || !S.drag) return;
    var d = S.drag;
    S.drag = null;
    dragEl.hidden = true;
    dragEl.classList.remove('snap');
    var err = d.hot ? tryMove(d.from, d.hot) : 'cancel';
    if (err === 'same' || err === 'cancel') { render(); if (err === 'cancel') HM.sound.play('back'); return; }
    if (err) { status(err, 'warn'); shake(); HM.sound.play('nope'); render(); return; }
    HM.sound.play('place');
    HM.vibrate(6);
    render();
    afterMove();
  }
  function cancelDrag() { if (S && S.drag) { S.drag = null; dragEl.hidden = true; render(); } }
  function shake() { var b = $('#mb-board'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }

  var activePid = null;
  $('#mb-boardwrap').addEventListener('pointerdown', function (e) {
    if (activePid !== null) return;
    if (pickAt(e.clientX, e.clientY, false)) { activePid = e.pointerId; e.preventDefault(); }
  });
  $('#mb-tray').addEventListener('pointerdown', function (e) {
    if (activePid !== null) return;
    if (pickAt(e.clientX, e.clientY, true)) { activePid = e.pointerId; e.preventDefault(); }
  });
  window.addEventListener('pointermove', function (e) { if (e.pointerId === activePid) { e.preventDefault(); moveDrag(e.clientX, e.clientY); } }, { passive: false });
  window.addEventListener('pointerup', function (e) { if (e.pointerId === activePid) { activePid = null; dropDrag(); } });
  window.addEventListener('pointercancel', function (e) { if (e.pointerId === activePid) { activePid = null; cancelDrag(); } });
  /* スマホで 画面が スクロールしないように */
  $('#scr-play').addEventListener('touchmove', function (e) { if (activePid !== null) e.preventDefault(); }, { passive: false });

  $('#mb-undo').addEventListener('click', function () {
    if (!S || S.done || !S.hist.length) return;
    S.masks = S.hist.pop(); S.hintKey = null; S.hintSlot = null;
    HM.sound.play('back'); status('1手戻しました', ''); render();
  });
  $('#mb-reset').addEventListener('click', function () {
    if (!S || S.done || !S.hist.length) return;
    S.hist.push(S.masks); S.masks = P.init.slice(); S.hintKey = null; S.hintSlot = null;
    HM.sound.play('back'); status('最初の形に戻しました', ''); render();
  });
  $('#mb-hint').addEventListener('click', function () {
    if (!S || S.done) return;
    var d = MB.diff(P.cells, S.masks, P.ans);
    S.hints++;
    // 動かす棒（いま あるが 答えには ない）と、置く場所（答えには あるが いまは ない）
    var from = d.rem.length ? d.rem[0][0] + ':' + d.rem[0][1] : (trayOf(S.masks) > TRAY_END[P.type] ? 'tray' : null);
    var to = d.add.length ? d.add[0][0] + ':' + d.add[0][1] : (trayOf(S.masks) < TRAY_END[P.type] ? 'tray' : null);
    S.hintKey = from; S.hintSlot = to === 'tray' ? 'tray' : null;
    var wrong = counts(S.masks);
    if (wrong.rem + wrong.add > 0 && d.rem.length + d.add.length > (LIM[P.type][0] + LIM[P.type][1])) status('一度「やり直し」してから 光った棒を動かしましょう', 'warn');
    else status('光っている棒を動かします' + (S.hints >= 2 ? '（置く場所も光らせました）' : ''), '');
    if (S.hints >= 2 && to && to !== 'tray') S.hintSlot = to;
    HM.sound.play('hint');
    render();
  });
  $('#quit').addEventListener('click', quit);

  /* ---------- ステージ一覧 ---------- */
  function stageListHTML() {
    var h = '';
    MB.CHAPTERS.forEach(function (ch) {
      var r = chapterRange(ch.no);
      if (r[0] < 0) return;
      var n = 0, st = 0;
      for (var i = r[0]; i <= r[1]; i++) { if (starOf(i)) n++; st += starOf(i); }
      h += '<div class="panel st-chap"><h3>第' + ch.no + '章　' + ch.name + '<span>' + n + '/' + (r[1] - r[0] + 1) + '問・★' + st + '</span></h3><div class="st-grid">';
      for (var j = r[0]; j <= r[1]; j++) {
        var s = starOf(j), u = unlocked(j);
        h += '<button class="st-btn' + (s ? ' done s' + s : '') + (j === cursor ? ' cur' : '') + '" data-stage="' + j + '"' + (u ? '' : ' disabled aria-label="第' + (j + 1) + '問（まだ解けません）"') + '>' +
          '<b>' + (j + 1) + '</b><small>' + (s ? '★★★'.slice(0, s) : u ? '未' : '—') + '</small></button>';
      }
      h += '</div></div>';
    });
    return h;
  }
  function openStages() {
    HM.sound.play('tap');
    $('#stages-body').innerHTML = stageListHTML();
    HM.openModal('stages');
    var cur = document.querySelector('#stages .st-btn.cur');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'center' });
  }
  function startStage(i) {
    if (!STAGES[i]) i = 0;
    cursor = i;
    startPuzzle(STAGES[i], 'stage', i);
  }
  var dailyCache = {};
  function daily() {
    var d = HM.today();
    if (!dailyCache[d]) dailyCache[d] = MB.dailyPuzzle(d, HM.hash, HM.rng);
    return dailyCache[d];
  }
  function startDaily() {
    HM.sound.play('tap');
    var p = daily();
    if (!p) { HM.toast('今日の1問を作れませんでした'); return; }
    startPuzzle(p, 'daily', -1);
  }

  function heroSVG() {
    var p = STAGES[0] || { cells: 'dsdsd', twist: 0, init: [MB.D_MASK[2], MB.SYM_MASK['+'], MB.D_MASK[3], MB.SYM_MASK['='], MB.D_MASK[6]] };
    var svg = boardSVG(p, p.init, { staticOnly: true, label: '' });
    return '<div class="mb-hero">' + svg.replace('class="mb-svg"', 'class="mb-svg hero-svg"') + '<span class="hero-q">1本動かして 正しい式に</span></div>';
  }

  function recordsExtra() {
    var st = function (k) { return HM.store.stat(GID, k); };
    var row = function (a, b, u) { return '<tr><th>' + a + '</th><td>' + b + (u ? '<small>' + u + '</small>' : '') + '</td></tr>'; };
    var solved = st('solved');
    var chap = MB.CHAPTERS.map(function (ch) {
      var r = chapterRange(ch.no), n = 0;
      for (var i = r[0]; i <= r[1]; i++) if (starOf(i)) n++;
      return row('第' + ch.no + '章 ' + ch.name, n + '/' + (r[1] - r[0] + 1), '問');
    }).join('');
    return '<div class="panel" id="mb-stats"><h3>進み具合と統計</h3><table class="stat-table">' +
      row('解いた問題', clearedCount() + '/' + STAGES.length, '問') + chap +
      row('★の合計', starTotal() + '/' + STAGES.length * 3, '') +
      row('★3つの問題', star3Count(), '問') +
      row('通算で解いた回数', solved, '回') +
      row('ヒントなしで解いた', st('noHint'), '回') +
      row('平均タイム', solved ? fmtT(Math.round(st('secs') / solved)) : '—', '') +
      row('最速', solved ? fmtT(-st('fastest')) : '—', '') +
      row('今日の1問 通算', st('dailyCount'), '回') +
      '</table></div>';
  }

  /* ---------- お手本 ---------- */
  function tutorial(G2, stage) {
    var p = { cells: 'dsdsd', twist: 0 };
    var m = [MB.D_MASK[2], MB.SYM_MASK['+'], MB.D_MASK[3], MB.SYM_MASK['='], MB.D_MASK[6]];
    stage.innerHTML = '<div class="tut-board" id="tut-board">' + boardSVG(p, m, { staticOnly: true, label: 'お手本 2+3=6' }) + '</div>';
    var svg = stage.querySelector('svg');
    var lay0 = layout(p.cells);
    var stick = svg.querySelector('[data-k="0:16"]'); // 2 の 左下（e）
    var from = posGeom(p.cells, lay0, 0, 16), to = posGeom(p.cells, lay0, 0, 4); // → 右下（c）
    var wrap = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    stick.parentNode.insertBefore(wrap, stick);
    wrap.appendChild(stick);
    wrap.style.transition = 'transform .9s cubic-bezier(.3,.7,.3,1)';
    var hand = G2.tutHand();
    G2.tutCap('式 <em>2+3=6</em> は まちがい。マッチを動かして 正しい式に');
    G2.tutAt(900, function () { G2.handTo(hand, stick); });
    G2.tutAt(1800, function () {
      G2.tap(hand);
      G2.tutCap('<em>指でつまむ</em>と 少し浮き、置ける場所が光る');
      stick.classList.add('lifted');
      wrap.style.transform = 'translate(0px,-14px)';
      svg.classList.add('dragging');
      svg.insertAdjacentHTML('afterbegin', slotSVG(to, '0:4').replace('class="slot"', 'class="slot hot"'));
      HM.sound.play('pick');
    });
    G2.tutAt(2900, function () {
      wrap.style.transform = 'translate(' + (to.x - from.x) + 'px,-14px)';
      var r = stick.getBoundingClientRect(), sr = $('#tut-stage').getBoundingClientRect();
      G2.moveHand(hand, r.left - sr.left + r.width / 2 + (to.x - from.x) * (r.width / 9) * 0, r.top - sr.top + r.height / 2);
      setTimeout(function () { G2.handTo(hand, svg.querySelector('.slot.hot')); }, 50);
    });
    G2.tutAt(3900, function () {
      wrap.style.transform = 'translate(' + (to.x - from.x) + 'px,0px)';
      stick.classList.remove('lifted');
      svg.classList.remove('dragging');
      var hs = svg.querySelector('.slot.hot'); if (hs) hs.remove();
      HM.sound.play('place');
      G2.tutCap('<em>3+3=6</em>　正解。答えは いつも ひとつだけ');
    });
    G2.tutAt(5300, function () {
      HM.sound.play('solve');
      svg.classList.add('solved');
      G2.tutCap('1手戻す・やり直しは 何度でも。<em>ヒント</em>は 動かす棒を光らせる（★が減る）');
      G2.tutDone();
    });
  }

  /* ---------- 外まわり ---------- */
  var G = HM.shell({
    id: GID, tag: 'MATCHSTICK PUZZLE', title: 'マッチ棒パズル', unit: '★',
    modes: [{ id: 'stage', label: 'ステージ' }, { id: 'daily', label: '今日の1問' }],
    mode: function () { return playMode; },
    catch: '答えはひとつ。動かすのは、ほんの1本',
    kyuTut: 'マッチ棒を うごかして、正しい式に しよう',
    kyuResult: 'おみごと！ ひらめいたね',
    hero: heroSVG(),
    startLabel: '続きから',
    readyExtra: '<div class="mb-ready-btns"><button class="btn" id="open-daily"><b>今日の1問</b><small id="daily-sub"></small></button>' +
      '<button class="btn" id="open-stages"><b>ステージ一覧</b><small id="stages-sub"></small></button></div>',
    onPaintReady: function () {
      var nxt = firstUnsolved();
      $('#start').innerHTML = clearedCount() >= STAGES.length ? '全問クリア（第1問から）' : (clearedCount() ? '続きから' : 'はじめる') + '<small class="start-sub">第' + (nxt + 1) + '問</small>';
      $('#best-label').innerHTML = '<span>解いた問題</span><b>' + clearedCount() + '<small>/' + STAGES.length + '</small></b>';
      $('#last-label').innerHTML = '<span>★の合計</span><b>' + starTotal() + '<small>/' + STAGES.length * 3 + '</small></b>';
      var dd = HM.store.getExtra(GID, 'dailyDone', '') === HM.today();
      $('#plays-label').innerHTML = '<span>今日の1問</span><b>' + (dd ? '済' : '未') + '<small>' + HM.shortDate(HM.today()) + '</small></b>';
      $('#daily-sub').textContent = dd ? '解いた（もう一度）' : HM.shortDate(HM.today()) + '・毎日かわる';
      $('#stages-sub').textContent = MB.CHAPTERS.length + '章・' + STAGES.length + '問';
    },
    recordsExtra: recordsExtra,
    tutorial: tutorial,
    onStart: function () {
      if (playMode === 'daily' && false) return;
      startStage(cursor);
    },
    badgeOK: function (id, rec) {
      var s3 = star3Count();
      switch (id) {
        case 'first': return true;
        case 'ch1': return chapterDone(1);
        case 'ch2': return chapterDone(2);
        case 'ch3': return chapterDone(3);
        case 'ch4': return chapterDone(4);
        case 'star3x10': return s3 >= 10;
        case 'star3x50': return s3 >= 50;
        case 'allstar': return s3 >= STAGES.length;
        case 'fast10': return rec.time <= 10;
        case 'nohint20': return HM.store.stat(GID, 'noHint') >= 20;
        case 'daily1': return HM.store.stat(GID, 'dailyCount') >= 1;
        case 'daily7': return HM.store.stat(GID, 'dailyCount') >= 7;
      }
      return false;
    }
  });
  $('#modals').insertAdjacentHTML('beforeend', '<div class="modal" id="stages" hidden role="dialog" aria-modal="true" aria-labelledby="stages-title"><div class="sheet"><h2 id="stages-title">ステージ一覧</h2><div id="stages-body"></div><button class="btn wide" data-close>閉じる</button></div></div>');
  /* 問題を入れかえた お知らせ（1回だけ。お手本が出ているときは 出さない） */
  function stagesNews() {
    var n = HM.store.getExtra(GID, 'stagesNews', 0);
    if (typeof n !== 'number' || n < 1) return;
    if (!HM.store.tutorialSeen(GID)) return; // お手本が先。お知らせは 次に開いたとき
    var lost = n - 1;
    $('#modals').insertAdjacentHTML('beforeend', '<div class="modal" id="mb-news" hidden role="dialog" aria-modal="true" aria-labelledby="mb-news-title"><div class="sheet">' +
      '<h2 id="mb-news-title">問題を ' + REV.changed.length + '問 入れかえました</h2>' +
      '<p class="mb-news-p">「＝が ない式」「＝が 2つある式」「3本動かす」など、ひらめきが いる問題を 入れました。</p>' +
      '<p class="mb-news-p">入れかえた問題は ★とタイムが 最初からです' + (lost ? '（解いてあった ' + lost + '問）' : '') + '。<b>ほかの問題の記録は そのまま</b>です。</p>' +
      '<p class="mb-news-nums">新しい問題：第 ' + REV.changed.join('・') + ' 問</p>' +
      '<button class="btn wide primary" data-close id="mb-news-ok">わかった</button></div></div>');
    HM.store.setExtra(GID, 'stagesNews', 0);
    HM.openModal('mb-news');
  }
  $('#stages').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.st-btn');
    if (!b || b.disabled) return;
    HM.closeModal('stages');
    if (!HM.store.tutorialSeen(GID)) HM.store.setTutorialSeen(GID, true);
    HM.sound.play('tap');
    startStage(+b.getAttribute('data-stage'));
  });
  // 「今日の1問」「ステージ一覧」は 大きなボタンの 下に
  var rb = document.querySelector('.mb-ready-btns'), ra = document.querySelector('.ready-actions');
  if (rb && ra) ra.parentNode.insertBefore(rb, ra.nextSibling);
  $('#open-stages').addEventListener('click', openStages);
  $('#open-daily').addEventListener('click', startDaily);
  // 「続きから」は いつも まだ解いていない最初の問題から
  $('#start').addEventListener('click', function () { cursor = clearedCount() >= STAGES.length ? 0 : firstUnsolved(); }, true);

  HM.sound.addSE({
    pick: function (t, a, tone, noise) { noise(t, 0.04, 0.08, 2600, 1.2); tone(660, t, 0.06, 'sine', 0.06, null, 880); },
    hover: function (t, a, tone) { tone(1180, t, 0.04, 'sine', 0.035); },
    place: function (t, a, tone, noise) { tone(210, t, 0.08, 'triangle', 0.2, null, 140); noise(t, 0.05, 0.1, 1200, 2); },
    back: function (t, a, tone) { tone(440, t, 0.07, 'sine', 0.07, null, 330); },
    nope: function (t, a, tone) { tone(180, t, 0.12, 'square', 0.04); },
    hint: function (t, a, tone) { tone(880, t, 0.1, 'sine', 0.08); tone(1320, t + 0.08, 0.14, 'sine', 0.06); },
    solve: function (t, a, tone) { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, t + i * 0.07, 0.3, 'triangle', 0.1); }); }
  });
  HM.sound.setBgm({ bpm: 76, vol: 0.016, chords: [[220.0, 261.63, 329.63], [196.0, 246.94, 293.66], [174.61, 220.0, 261.63], [164.81, 196.0, 246.94]], pattern: [0, 2, 1, 2, 0, 1, 2, 1] });

  /* ---------- テスト用の窓口（遊びには使わない） ---------- */
  window.__mb = {
    G: G, C: C, STAGES: STAGES, REV: REV, ARCHIVE_KEY: ARCHIVE_KEY,
    state: function () {
      if (!S) return null;
      var r = MB.read(P.cells, S.masks), c = counts(S.masks);
      return { text: r ? r.text : null, ok: r ? r.ok : false, rem: c.rem, add: c.add, tray: trayOf(S.masks), hints: S.hints, done: S.done, type: P.type, idx: S.idx, mode: playMode, hist: S.hist.length, dragging: !!S.drag, hot: S.drag ? S.drag.hot : null, hintKey: S.hintKey, hintSlot: S.hintSlot, masks: S.masks.slice() };
    },
    move: function (from, to) { if (!S || S.done) return 'none'; var w = from === 'tray' ? canPick(from) : canPick(from); if (w) return w; var e = tryMove(from, to); render(); if (!e) afterMove(); return e; },
    /* 答えへの 手順（[from, to] の並び） */
    plan: function () {
      var d = MB.diff(P.cells, S.masks, P.ans);
      var fr = d.rem.map(function (q) { return q[0] + ':' + q[1]; }), to = d.add.map(function (q) { return q[0] + ':' + q[1]; });
      var out = [];
      while (fr.length || to.length) out.push([fr.length ? fr.shift() : 'tray', to.length ? to.shift() : 'tray']);
      return out;
    },
    /* 位置の 画面の座標（ドラッグのテスト用） */
    xy: function (key) {
      if (key === 'tray') { var r0 = $('#mb-tray').getBoundingClientRect(); return { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 }; }
      var a = key.split(':'), g = posGeom(P.cells, lay, +a[0], +a[1]);
      var r = svgEl.getBoundingClientRect(), k = r.width / svgEl.viewBox.baseVal.width;
      return { x: r.left + g.x * k, y: r.top + g.y * k, scale: k };
    },
    startStage: startStage, startDaily: startDaily, daily: daily,
    stars: stars, progStr: progStr, setT0: function (sec) { if (S) S.t0 = Date.now() - sec * 1000; }
  };

  G.firstTutorial();
  stagesNews();
})();
