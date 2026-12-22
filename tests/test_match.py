"""マッチ棒パズルの通しテスト（Playwright / python）
使い方:  python3 tests/test_match.py [--no-shots] [名前の一部]"""
import itertools
import json
import sys
import time

from playwright.sync_api import sync_playwright
from helpers import (BROKEN, NO_STORAGE, check, new_page, no_overflow, page_errors, pwa_checks,
                     shot, start_server, stored, common_checks)
import helpers
helpers.KEY = "matchbou.v1"

R = "matchbou/"
QUIET = {"tutorial": {"match": True}, "settings": {"se": False, "bgm": False}}


def st(pg):
    return pg.evaluate("__mb.state()")


def wait_result(pg):
    pg.wait_for_selector("#scr-result:not([hidden])", timeout=6000)
    pg.wait_for_timeout(550)


def solve_api(pg):
    for fr, to in pg.evaluate("__mb.plan()"):
        r = pg.evaluate("__mb.move(%s,%s)" % (json.dumps(fr), json.dumps(to)))
        if r:
            return r
    return ""


def mouse_drag(pg, fr, to, hold=None, dx=0):
    a = pg.evaluate("__mb.xy(%s)" % json.dumps(fr))
    c = pg.evaluate("__mb.xy(%s)" % json.dumps(to))
    lift = pg.evaluate("__mb.C.LIFT_PX")
    pg.mouse.move(a["x"], a["y"])
    pg.mouse.down()
    pg.mouse.move(c["x"] + dx, c["y"] + lift - dx, steps=8)
    if hold:
        hold()
    pg.mouse.up()


def touch_drag(pg, fr, to):
    """本物の タッチ（CDP の touch イベント）で つまんで 運ぶ"""
    cdp = pg.context.new_cdp_session(pg)
    a = pg.evaluate("__mb.xy(%s)" % json.dumps(fr))
    c = pg.evaluate("__mb.xy(%s)" % json.dumps(to))
    lift = pg.evaluate("__mb.C.LIFT_PX")
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": a["x"], "y": a["y"]}]})
    for k in range(1, 9):
        x = a["x"] + (c["x"] - a["x"]) * k / 8
        y = a["y"] + (c["y"] + lift - a["y"]) * k / 8
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    cdp.detach()


# ---------- 自前の 全探索（ゲームの js とは 別に 書いた もの） ----------
DIG = {"abcdef": 0, "bc": 1, "abdeg": 2, "abcdg": 3, "bcfg": 4, "acdfg": 5, "acdefg": 6, "abc": 7, "abcdefg": 8, "abcdfg": 9}
DIGM = {}
for s, d in DIG.items():
    DIGM[sum(1 << "abcdefg".index(ch) for ch in s)] = d
SYMM = {1: "-", 3: "+", 12: "="}


def py_read(cells, masks):
    toks = []
    for c, m in zip(cells, masks):
        if c == "d":
            if m not in DIGM:
                return None
            toks.append(DIGM[m])
        else:
            if m not in SYMM:
                return None
            toks.append(SYMM[m])
    groups, syms, cur = [], [], []
    for t in toks:
        if isinstance(t, int):
            cur.append(t)
        else:
            groups.append(cur); syms.append(t); cur = []
    groups.append(cur)
    if len(groups) != 3 or any(not g for g in groups) or any(len(g) > 1 and g[0] == 0 for g in groups):
        return None
    n = [int("".join(map(str, g))) for g in groups]
    if (syms[0] == "=") == (syms[1] == "="):
        return None
    if syms[1] == "=":
        l = n[0] + n[1] if syms[0] == "+" else n[0] - n[1]
        r = n[2]
    else:
        l = n[0]
        r = n[1] + n[2] if syms[1] == "+" else n[1] - n[2]
    return l == r


def py_solutions(p, typ):
    cells, init, twist = p["cells"], p["init"], p["twist"]
    pos = [(i, 1 << b) for i, c in enumerate(cells) for b in range(7 if c == "d" else 4) if c == "d" or twist]
    on = [q for q in pos if init[q[0]] & q[1]]
    off = [q for q in pos if not init[q[0]] & q[1]]
    nr, na = {"move1": (1, 1), "move2": (2, 2), "move3": (3, 3), "take": (1, 0), "add": (0, 1)}[typ]
    sols = []
    for rem in itertools.combinations(on, nr):
        for add in itertools.combinations(off, na):
            m = list(init)
            for q in rem + add:
                m[q[0]] ^= q[1]
            if py_read(cells, m):
                sols.append(m)
    return sols


def test_first_play(browser, base):
    print("[1] お手本 → 第1問（指でつまむ・置ける場所が光る）→ 結果・記録・スタンプ・実績 → 次の問題")
    ctx, pg = new_page(browser, base, storage=json.dumps({"settings": {"se": False, "bgm": False}}))
    pg.goto(base + R)
    check("最初の1回は お手本が出る", pg.is_visible("#tut"))
    pg.wait_for_selector("#tut-actions:not([hidden])", timeout=12000)
    pg.click("#tut-skip")
    shot(pg, "matchbou-start.png")
    check("タイトル：解いた問題 0/108 以上", "/1" in pg.inner_text("#best-label"))
    pg.click("#start")
    check("お手本を見たことを保存", stored(pg)["tutorial"].get("match") is True)
    s = st(pg)
    check("第1問：成り立っていない式から", s["idx"] == 0 and not s["ok"] and s["mode"] == "stage", s)
    fr, to = pg.evaluate("__mb.plan()")[0]

    def during():
        s2 = st(pg)
        check("つまむと 浮く（指の上の棒が出る）", s2["dragging"] and pg.is_visible("#mb-drag"))
        check("置ける場所が光る（空いた場所の目印・吸いつく場所）",
              pg.locator("#mb-board .slot").count() > 3 and pg.locator("#mb-board .slot.hot").count() == 1 and s2["hot"] == to, s2)
        shot(pg, "matchbou-drag.png")
    shot(pg, "matchbou-play.png")
    mouse_drag(pg, fr, to, during, dx=14)
    s = st(pg)
    check("置くと 正しい式になり 正解", s["ok"] and s["done"], s)
    check("正解の表示", "正解" in pg.inner_text("#mb-status"))
    wait_result(pg)
    d = stored(pg)
    check("★3（ヒントなし・早い）", pg.locator("#res-num .mb-stars .on").count() == 3)
    check("進みを保存（第1問 ★3）", d["games"]["match"]["extra"]["prog"].startswith("3"), d["games"]["match"]["extra"])
    check("スタンプ", len(d["stamps"]) == 1)
    check("実績：最初の1問・即答", "first" in d["badges"]["match"] and "fast10" in d["badges"]["match"])
    check("結果に 問題→答え の図", pg.locator(".mb-eq .mb-svg").count() == 2)
    shot(pg, "matchbou-result.png", full=True)
    check("「次の問題（第2問）」", "第2問" in pg.inner_text("#again"))
    pg.click("#again")
    check("第2問が始まる", st(pg)["idx"] == 1)
    # 本物のタッチで 解く
    fr, to = pg.evaluate("__mb.plan()")[0]
    touch_drag(pg, fr, to)
    check("タッチ操作で 解ける", st(pg)["done"], st(pg))
    wait_result(pg)
    pg.click("#res-ready")
    check("タイトル：続きから 第3問", "第3問" in pg.inner_text("#start"))
    common_checks(pg, "マッチ棒パズル")
    ctx.close()


def test_all_unique(browser, base):
    print("[2] 生成した全問題：正しい式に ちょうど1通りでなる（別に書いた全探索で確かめる）")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    S = pg.evaluate("window.MB_STAGES")
    check("100問以上（%d問）" % len(S), len(S) >= 100)
    chs = {}
    for p in S:
        chs[p["ch"]] = chs.get(p["ch"], 0) + 1
    check("4章（1本動かす・取る/足す・2本動かす・ひねり）", sorted(chs) == [1, 2, 3, 4] and min(chs.values()) >= 20, chs)
    bad = []
    plain4 = 0
    for i, p in enumerate(S):
        r0 = py_read(p["cells"], p["init"])
        if p.get("odd"):
            # 式になっていない形（＝が ない・2つ）から始まる問題：数字・記号の形は そろっていて、＝が ちょうど1つ ではない
            glyph_ok = all((m in DIGM) if c == "d" else (m in SYMM) for c, m in zip(p["cells"], p["init"]))
            n_eq = sum(1 for c, m in zip(p["cells"], p["init"]) if c == "s" and m == 12)
            if r0 is not None or not glyph_ok or n_eq == 1 or not p["twist"]:
                bad.append((i, "odd の形が おかしい"))
                continue
        elif r0 is not False:
            bad.append((i, "はじめが 成り立つ/読めない"))
            continue
        sols = py_solutions(p, p["type"])
        if len(sols) != 1 or sols[0] != p["ans"]:
            bad.append((i, "答えの数 %d" % len(sols)))
        if py_read(p["cells"], p["ans"]) is not True:
            bad.append((i, "答えが 成り立たない"))
        if p["type"] in ("move2", "move3") and py_solutions(p, "move1"):
            bad.append((i, "1本で解ける"))
        if p["type"] == "move3" and py_solutions(p, "move2"):
            bad.append((i, "2本で解ける"))
        if p["ch"] != 4 and p["twist"] and not (p["ch"] == 2 and i >= 53):
            bad.append((i, "ひねりでない章に 記号も動かせる問題（第2章の終わりの3問だけ）"))
        if p["ch"] == 4 and not p["twist"]:
            bad.append((i, "第4章なのに 記号が動かせない"))
        if p["ch"] == 4 and not any(c == "s" and a != b for c, a, b in zip(p["cells"], p["init"], p["ans"])):
            plain4 += 1
    check("全%d問：答えは ちょうど1通り・答えの式と一致・少ない本数では解けない（python の全探索）" % len(S), not bad, bad[:5])
    check("第4章：記号が かわらない「ひっかけ」は 1〜2問だけ（%d問）" % plain4, 1 <= plain4 <= 2)
    keys = set(p["cells"] + str(p["init"]) + p["type"] for p in S)
    check("同じ問題がない", len(keys) == len(S))
    check("ゲームの js の検査でも 全問 答えは1つ", pg.evaluate("__mb.STAGES.every(function(p){return MB.isUnique(p)})"))
    types = set(p["type"] for p in S)
    check("種類：1本動かす・1本取る・1本足す・2本動かす・3本動かす", types == {"move1", "take", "add", "move2", "move3"}, types)
    check("章の問題数は 30・26・26・26 のまま（番号は ずらさない）", [chs[k] for k in (1, 2, 3, 4)] == [30, 26, 26, 26], chs)
    # 今日の1問（30日ぶん）
    days = pg.evaluate("""(function(){var out=[];for(var i=0;i<30;i++){var d=HM.addDays('2026-12-13',i);
        out.push(MB.dailyPuzzle(d,HM.hash,HM.rng));}return out;})()""")
    badd = [i for i, p in enumerate(days) if not p or len(py_solutions(p, p["type"])) != 1 or py_read(p["cells"], p["init"]) is not False]
    check("今日の1問（30日ぶん）も 答えは1つだけ", not badd, badd)
    check("今日の1問は 日付で決まる（同じ日は同じ）",
          pg.evaluate("JSON.stringify(MB.dailyPuzzle('2026-12-13',HM.hash,HM.rng))==JSON.stringify(MB.dailyPuzzle('2026-12-13',HM.hash,HM.rng))")
          and days[0] != days[1])
    ctx.close()


def find(S, **kw):
    for i, p in enumerate(S):
        if all(p.get(k) == v for k, v in kw.items()):
            return i
    return -1


def test_rules(browser, base):
    print("[3] 決まり：動かせる本数・取る/足す・2本・ひねり・1手戻す・やり直し・ヒント")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    S = pg.evaluate("window.MB_STAGES")
    pg.evaluate("__mb.startStage(0)")
    fr, to = pg.evaluate("__mb.plan()")[0]
    # まちがった棒を1本動かす → 2本目は つまめない
    other = [k for k in pg.evaluate("MB.positions(__mb.STAGES[0].cells,0).map(function(q){return q[0]+':'+q[1]})")]
    init = S[0]["init"]
    on = [k for k in other if init[int(k.split(":")[0])] & int(k.split(":")[1]) and k != fr]
    off = [k for k in other if not init[int(k.split(":")[0])] & int(k.split(":")[1]) and k != to]
    r = pg.evaluate("__mb.move(%s,%s)" % (json.dumps(on[0]), json.dumps(off[0])))
    check("1本 動かせる", r == "" and st(pg)["rem"] == 1)
    r = pg.evaluate("__mb.move(%s,%s)" % (json.dumps(on[1]), json.dumps(off[1])))
    check("1本動かす問題で 2本目は 動かせない（理由を表示）", "1本まで" in r, r)
    r = pg.evaluate("__mb.move(%s,%s)" % (json.dumps(off[0]), json.dumps(off[1])))
    check("動かした棒は 何度でも 置きなおせる", r == "" and st(pg)["rem"] == 1)
    pg.click("#mb-undo")
    check("1手戻す", st(pg)["hist"] == 1 and st(pg)["rem"] == 1)
    pg.click("#mb-reset")
    check("やり直し（最初の形）", st(pg)["rem"] == 0 and st(pg)["text"] == pg.evaluate("MB.read(__mb.STAGES[0].cells,__mb.STAGES[0].init).text"))
    pg.click("#mb-undo")
    check("やり直しも 1手戻せる", st(pg)["rem"] == 1)
    pg.click("#mb-reset")
    # ヒント
    pg.click("#mb-hint")
    s = st(pg)
    check("ヒント：動かす1本を光らせる", s["hintKey"] == fr and pg.locator("#mb-board .stick.hint").count() == 1, s)
    pg.click("#mb-hint")
    check("ヒント2回目：置く場所も光る", st(pg)["hintSlot"] == to and pg.locator("#mb-board .slot.hint").count() == 1)
    solve_api(pg)
    wait_result(pg)
    check("ヒント2回 → ★1", pg.locator("#res-num .mb-stars .on").count() == 1)
    check("★はタイムとヒントで（仮決め）", pg.evaluate("[__mb.stars(1,5,0),__mb.stars(1,25,0),__mb.stars(1,5,1),__mb.stars(1,61,1),__mb.stars(1,5,2)]") == [3, 2, 2, 1, 1])
    # 取る
    i = find(S, type="take")
    pg.evaluate("__mb.startStage(%d)" % i)
    check("取る問題：置き場が出る", pg.is_visible("#mb-tray"))
    fr, to = pg.evaluate("__mb.plan()")[0]
    check("取る問題の手順は 置き場へ", to == "tray")
    mouse_drag(pg, fr, "tray")
    check("置き場へ ドラッグして 取る → 正解", st(pg)["done"] and st(pg)["tray"] == 1, st(pg))
    wait_result(pg)
    # 足す
    i = find(S, type="add")
    pg.evaluate("__mb.startStage(%d)" % i)
    check("足す問題：置き場に 1本", st(pg)["tray"] == 1 and pg.locator("#mb-tray-sticks .tray-stick").count() == 1)
    k0 = [k for k in pg.evaluate("MB.positions(__mb.STAGES[%d].cells,0).map(function(q){return q[0]+':'+q[1]})" % i)
          if S[i]["init"][int(k.split(":")[0])] & int(k.split(":")[1])][0]
    r = pg.evaluate("__mb.move(%s,'tray')" % json.dumps(k0))
    check("足す問題：元の棒は動かせない", "足すだけ" in r, r)
    fr, to = pg.evaluate("__mb.plan()")[0]
    a = pg.locator("#mb-tray-sticks .tray-stick").bounding_box()
    c = pg.evaluate("__mb.xy(%s)" % json.dumps(to))
    pg.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
    pg.mouse.down()
    pg.mouse.move(c["x"], c["y"] + pg.evaluate("__mb.C.LIFT_PX"), steps=10)
    pg.mouse.up()
    check("置き場から ドラッグして 足す → 正解", st(pg)["done"], st(pg))
    wait_result(pg)
    # 2本
    i = find(S, type="move2", ch=3)
    pg.evaluate("__mb.startStage(%d)" % i)
    plan = pg.evaluate("__mb.plan()")
    check("2本動かす：手順は2つ", len(plan) == 2)
    pg.evaluate("__mb.move(%s,%s)" % tuple(json.dumps(x) for x in plan[0]))
    check("1本目だけでは まだ", not st(pg)["done"] and st(pg)["rem"] == 1)
    mouse_drag(pg, *plan[1])
    check("2本目で 正解", st(pg)["done"])
    wait_result(pg)
    # 記号は 動かせない（ひねり以外）
    pg.evaluate("__mb.startStage(0)")
    r = pg.evaluate("__mb.move('1:1','0:1')")
    check("ひねり以外は 記号を動かせない", "記号" in r, r)
    pg.click("#quit")
    # ひねり
    i = find(S, ch=4)
    pg.evaluate("__mb.startStage(%d)" % i)
    check("ひねり：記号も動かせる と表示", "記号も動かせる" in pg.inner_text("#mb-task"))
    plan = pg.evaluate("__mb.plan()")
    check("ひねり：答えの手順に 記号の棒がある", any(S[i]["cells"][int(k.split(":")[0])] == "s" for st_ in plan for k in st_ if k != "tray"), plan)
    solve_api(pg)
    check("ひねり：解ける", st(pg)["done"])
    wait_result(pg)
    ctx.close()


def test_stages_daily(browser, base):
    print("[4] ステージ一覧（順に解く）・今日の1問（日付）")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET), init="window.HM={_fakeToday:'2026-12-20'};")
    pg.goto(base + R)
    pg.click("#open-stages")
    n = pg.locator("#stages .st-btn").count()
    check("ステージ一覧に 全問（%d）" % n, n >= 100)
    check("まだ解いていない先は 選べない", pg.locator("#stages .st-btn:disabled").count() == n - 1)
    pg.click('#stages .st-btn[data-stage="0"]')
    solve_api(pg)
    wait_result(pg)
    pg.click("#res-ready")
    pg.click("#open-stages")
    check("1問解くと 次が選べる", pg.locator("#stages .st-btn:disabled").count() == n - 2)
    check("一覧に ★", "★★★" in pg.inner_text('#stages .st-btn[data-stage="0"]'))
    pg.click("#stages [data-close]")
    pg.click("#open-daily")
    s = st(pg)
    check("今日の1問が 始まる", s["mode"] == "daily" and pg.inner_text("#mb-name") == "今日の1問")
    t1 = s["text"]
    solve_api(pg)
    wait_result(pg)
    d = stored(pg)
    check("今日の1問の記録（モード別）", d["games"]["match"]["modes"]["daily"]["plays"] == 1 and d["games"]["match"]["extra"]["dailyDone"] == "2026-12-20")
    check("実績：今日の1問", "daily1" in d["badges"]["match"])
    pg.click("#res-ready")
    check("タイトルに 今日の1問 済", "済" in pg.inner_text("#plays-label"))
    ctx.close()
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET), init="window.HM={_fakeToday:'2026-12-20'};")
    pg.goto(base + R)
    pg.click("#open-daily")
    check("同じ日は 同じ問題（別の端末でも）", st(pg)["text"] == t1)
    ctx.close()
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET), init="window.HM={_fakeToday:'2026-12-21'};")
    pg.goto(base + R)
    pg.click("#open-daily")
    check("次の日は 別の問題", st(pg)["text"] != t1)
    ctx.close()


def test_broken_storage(browser, base):
    print("[5] localStorage が空・壊れている・使えない")
    cases = dict(BROKEN)
    cases["空"] = None
    cases["進みが変"] = json.dumps({"games": {"match": {"extra": {"prog": "9x3", "times": "a,b,-1"}}}})
    for name, raw in cases.items():
        ctx, pg = new_page(browser, base, storage=raw)
        pg.goto(base + R)
        if pg.is_visible("#tut"):
            pg.click("#tut-skip")
        pg.click("#start")
        solve_api(pg)
        wait_result(pg)
        d = stored(pg)
        check("記録が %s でも 遊べて 保存できる" % name, d["games"]["match"]["modes"]["stage"]["plays"] == 1 and d["games"]["match"]["extra"]["prog"][0] in "123")
        ctx.close()
    ctx, pg = new_page(browser, base, init=NO_STORAGE)
    pg.goto(base + R)
    pg.click("#tut-skip")
    pg.click("#start")
    solve_api(pg)
    wait_result(pg)
    check("localStorage が使えなくても 遊べる", pg.is_visible("#res-num"))
    ctx.close()


def test_widths(browser, base):
    print("[6] 幅 320 / 390 / 430：はみ出さない・棒がつまめる大きさ")
    for w, h in ((320, 568), (390, 844), (430, 932)):
        ctx, pg = new_page(browser, base, width=w, height=h, storage=json.dumps(QUIET))
        pg.goto(base + R)
        ok_ready = no_overflow(pg)
        S = pg.evaluate("window.MB_STAGES")
        big = max(range(len(S)), key=lambda i: (len(S[i]["cells"]), S[i]["type"] in ("take", "add")))
        pg.evaluate("__mb.startStage(%d)" % big)
        ok_play = no_overflow(pg)
        sc = pg.evaluate("__mb.xy('0:1').scale")
        stick_px = 44 * sc
        bottom = pg.locator(".mb-ctrl").bounding_box()
        ok_fit = bottom["y"] + bottom["height"] <= h + 1
        fr, to = pg.evaluate("__mb.plan()")[0]
        mouse_drag(pg, fr, to)
        if not st(pg)["done"]:
            solve_api(pg)
        wait_result(pg)
        ok_res = no_overflow(pg)
        pg.click("#res-ready")
        pg.click("#open-stages")
        ok_list = no_overflow(pg)
        check("幅 %d：はじめ・プレイ・結果・一覧で はみ出さない・ボタンが画面内・棒 %.0fpx" % (w, stick_px),
              ok_ready and ok_play and ok_res and ok_list and ok_fit and stick_px >= 24, (ok_ready, ok_play, ok_res, ok_list, ok_fit, stick_px))
        ctx.close()


def test_settings_pwa(browser, base):
    print("[7] 設定・ホーム画面用・テーマ・「ほかのゲーム」の場所")
    ctx, pg = new_page(browser, base, storage=json.dumps({"tutorial": {"match": True}}))
    pg.goto(base + R)
    pg.click("#start")
    pg.wait_for_timeout(200)
    check("BGM が鳴る（設定 ON）", pg.evaluate("HM.sound.isBgmPlaying()"))
    pg.click("#quit")
    check("中断で BGM が止まり タイトルへ", not pg.evaluate("HM.sound.isBgmPlaying()") and pg.is_visible("#scr-ready"))
    pg.click("#open-settings")
    for k in ("se", "bgm", "cvd", "vibe"):
        pg.click('[data-setting="%s"]' % k)
    s = stored(pg)["settings"]
    check("設定を保存", s == {"se": False, "bgm": False, "cvd": True, "vibe": False}, s)
    pg.click("#settings [data-close]")
    pg.click("#open-records")
    check("記録：進み具合と統計", pg.is_visible("#mb-stats") and "第4章" in pg.inner_text("#mb-stats"))
    pg.click("#records [data-close]")
    pg.click("#open-badges")
    check("実績 12個", pg.locator("#badges .badge-item").count() == 12)
    pg.click("#badges [data-close]")
    pwa_checks(pg, R)
    check("テーマは css/theme.css（色の変数）", pg.evaluate("fetch('css/theme.css').then(r=>r.status)") == 200
          and pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--wood').trim()") != "")
    check("「ほかのゲーム」の場所（タイトル画面の一番上・キュッポ工房キットの帯）", pg.locator("#scr-ready > #other-games-slot:first-child + .bar").count() == 1)
    ctx.close()


def main():
    srv, base = start_server()
    t0 = time.time()
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    tests = [test_first_play, test_all_unique, test_rules, test_stages_daily, test_broken_storage, test_widths, test_settings_pwa]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for t in tests:
            if only and not any(o in t.__name__ for o in only):
                continue
            t(browser, base)
        browser.close()
    srv.shutdown()
    sys.exit(helpers.summary(t0))


if __name__ == "__main__":
    main()
