/* このゲームの情報・実績（バッジ）の一覧。このゲームだけで完結する。 */
(function () {
  'use strict';
  var HM = (window.HM = window.HM || {});

  HM.TITLE = 'マッチ棒パズル';
  HM.GAMES = [
    { id: 'match', no: '', title: 'マッチ棒パズル', repo: 'matchbou', unit: '★',
      modes: [{ id: 'stage', label: 'ステージ' }, { id: 'daily', label: '今日の1問' }] }
  ];

  /* 実績。mark は色にたよらない しるし（文字） */
  HM.BADGES = {
    match: [
      { id: 'first', mark: '1', name: '最初の1問', desc: 'はじめて問題を解く' },
      { id: 'ch1', mark: '一', name: '第1章 修了', desc: '「1本動かす」を全問クリア' },
      { id: 'ch2', mark: '二', name: '第2章 修了', desc: '「1本取る・足す」を全問クリア' },
      { id: 'ch3', mark: '三', name: '第3章 修了', desc: '「2本動かす」を全問クリア' },
      { id: 'ch4', mark: '四', name: '第4章 修了', desc: '「ひねり」を全問クリア' },
      { id: 'star3x10', mark: '★', name: '三つ星 10問', desc: '★3つを10問で取る' },
      { id: 'star3x50', mark: '★★', name: '三つ星 50問', desc: '★3つを50問で取る' },
      { id: 'allstar', mark: '全', name: '完全制覇', desc: '全問を★3つでクリア' },
      { id: 'fast10', mark: '速', name: '即答', desc: '10秒以内に解く' },
      { id: 'nohint20', mark: '独', name: '自力で20問', desc: 'ヒントなしで20問解く' },
      { id: 'daily1', mark: '日', name: '今日の1問', desc: '今日の1問を解く' },
      { id: 'daily7', mark: '7', name: '日課', desc: '今日の1問を通算7回解く' }
    ]
  };
  HM.badgeTotal = function (id) {
    var n = 0;
    for (var g in HM.BADGES) if (!id || g === id) n += HM.BADGES[g].length;
    return n;
  };
  HM.badgeGot = function (id) {
    var n = 0;
    for (var g in HM.BADGES) {
      if (id && g !== id) continue;
      var got = HM.store.badges(g);
      HM.BADGES[g].forEach(function (b) { if (got[b.id]) n++; });
    }
    return n;
  };
  HM.modesOf = function (g) { return g.modes || [{ id: 'normal', label: '' }]; };
  HM.gameById = function (id) {
    for (var i = 0; i < HM.GAMES.length; i++) if (HM.GAMES[i].id === id) return HM.GAMES[i];
    return null;
  };
})();
