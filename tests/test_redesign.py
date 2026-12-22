"""問題の見直し（2026-12-23：30問を 手で作った問題に 入れかえ）のテスト（Playwright / python）
使い方:  python3 tests/test_redesign.py [--no-shots] [名前の一部]
・入れかえた 30問が ぜんぶ 画面で 開けて、指（マウスのドラッグ）で 解ける
・入れかえた問題の 記録だけ 最初からになる（写しを残す・お知らせは 1回）
・3つの画面の大きさで はみ出さない
写真は matchbou/shots/review/（コミットしない）"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright
from helpers import check, new_page, no_overflow, start_server, stored
import helpers
from test_match import DIGM, SYMM, R, QUIET, st, wait_result, mouse_drag, py_read, py_solutions
helpers.KEY = "matchbou.v1"

REVIEW = os.path.join(helpers.REPO, "shots", "review")
ARCHIVE = "matchbou.stages1.archive"
N = 108


def rshot(pg, name, full=False):
    if helpers.TAKE_SHOTS:
        os.makedirs(REVIEW, exist_ok=True)
        pg.screenshot(path=os.path.join(REVIEW, name), full_page=full)


def show(p, masks):
    return "".join(str(DIGM.get(m, "?")) if c == "d" else {"-": "−"}.get(SYMM.get(m, "?"), SYMM.get(m, "?")) for c, m in zip(p["cells"], masks))


def drag_plan(pg):
    """答えの手順を 本物の ドラッグで（置き場から／置き場へ も）"""
    lift = pg.evaluate("__mb.C.LIFT_PX")
    for fr, to in pg.evaluate("__mb.plan()"):
        if fr == "tray":
            a = pg.locator("#mb-tray-sticks .tray-stick").first.bounding_box()
            c = pg.evaluate("__mb.xy(%s)" % json.dumps(to))
            pg.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
            pg.mouse.down()
            pg.mouse.move(c["x"], c["y"] + lift, steps=8)
            pg.mouse.up()
        else:
            # 記号の棒は 重なっているので、はしを つまむ（よこ棒は 左はし・たて棒は 上はし）
            a = pg.evaluate("__mb.xy(%s)" % json.dumps(fr))
            cell, bit = [int(x) for x in fr.split(":")]
            if pg.evaluate("__mb.STAGES[__mb.state().idx].cells[%d]" % cell) == "s":
                off = 14 * a["scale"]
                top_on = pg.evaluate("__mb.state().masks[%d]" % cell) & 4   # 上の よこ棒が あるときは たて棒の 下はしを つまむ
                a["x"], a["y"] = (a["x"], a["y"] + (off if top_on else -off)) if bit == 2 else (a["x"] - off, a["y"])
            pg.mouse.move(a["x"], a["y"])
            pg.mouse.down()
            if to == "tray":
                c = pg.evaluate("__mb.xy('tray')")
            else:
                c = pg.evaluate("__mb.xy(%s)" % json.dumps(to))
            pg.mouse.move(c["x"], c["y"] + lift, steps=8)
            pg.mouse.up()


def test_changed_playable(browser, base):
    print("[1] 入れかえた 30問：開ける・表示が合っている・ドラッグで 解ける・結果が出る")
    ctx, pg = new_page(browser, base, storage=json.dumps(dict(QUIET, games={"match": {"extra": {"stagesRev": 2}}})))
    pg.goto(base + R)
    S = pg.evaluate("window.MB_STAGES")
    rev = pg.evaluate("window.MB_STAGES_REV")
    check("問題は 108問のまま・入れかえは 30問", len(S) == N and len(rev["changed"]) == 30 and rev["rev"] == 2, (len(S), rev))
    label = {"move1": "1本", "move2": "2本", "move3": "3本", "take": "1本", "add": "1本"}
    bad = []
    shots = {88: "new-088-no-equal.png", 93: "new-093-two-equals.png", 100: "new-100-minus-to-equal.png", 106: "new-106-three-moves.png", 71: "new-071-hard.png", 55: "new-055-take-sign.png"}
    for no in rev["changed"]:
        i = no - 1
        p = S[i]
        pg.evaluate("__mb.startStage(%d)" % i)
        s = st(pg)
        task = pg.inner_text("#mb-task")
        if not (s["idx"] == i and not s["done"] and label[p["type"]] in task and ("記号も動かせる" in task) == bool(p["twist"])):
            bad.append((no, "はじまり", s, task))
            continue
        if ("3本" in pg.inner_text("#mb-count")) != (p["type"] == "move3"):
            bad.append((no, "本数の表示", pg.inner_text("#mb-count")))
        if pg.is_visible("#mb-tray") != (p["type"] in ("take", "add")):
            bad.append((no, "置き場"))
        if no in shots:
            rshot(pg, shots[no])
        plan = pg.evaluate("__mb.plan()")
        if len(plan) != {"move1": 1, "move2": 2, "move3": 3, "take": 1, "add": 1}[p["type"]]:
            bad.append((no, "手順の数", plan))
        drag_plan(pg)
        s = st(pg)
        if not (s["done"] and s["ok"] and s["text"] == show(p, p["ans"])):
            bad.append((no, "ドラッグで解けない", s))
            continue
        wait_result(pg)
        txt = pg.inner_text(".mb-eq-text")
        if show(p, p["init"]) not in txt or show(p, p["ans"]) not in txt or "?" in txt:
            bad.append((no, "結果の式", txt))
        if pg.locator(".mb-eq .mb-svg").count() != 2:
            bad.append((no, "結果の図"))
        if no == 88:
            rshot(pg, "new-088-result.png", full=True)
        pg.click("#res-ready")
    check("30問とも 開けて ドラッグで解けて 結果に「はじめの形 → 答え」が出る", not bad, bad[:4])
    d = stored(pg)
    prog = d["games"]["match"]["extra"]["prog"]
    check("解いた 30問に ★が付く（ほかは 0 のまま）", all((prog[k] != "0") == ((k + 1) in rev["changed"]) for k in range(N)), prog)
    ctx.close()


def test_new_rules(browser, base):
    print("[2] 新しい型：＝がない形から・3本動かす・第2章/第4章の 取る/足す（記号）")
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    S = pg.evaluate("window.MB_STAGES")
    odd = [i for i, p in enumerate(S) if p.get("odd")]
    check("＝が ない／2つ の形から始まる問題は 7問（第4章だけ）", len(odd) == 7 and all(S[i]["ch"] == 4 and S[i]["type"] == "move2" for i in odd), odd)
    i = odd[0]
    pg.evaluate("__mb.startStage(%d)" % i)
    s = st(pg)
    check("＝がない形：はじめは 式として読めない（成り立っていない）・エラーなし", s["text"] is None and not s["ok"] and not s["done"], s)
    check("読み上げ用の説明は「式として読めない形」", "読めない" in pg.get_attribute("#mb-board svg", "aria-label"))
    plan = pg.evaluate("__mb.plan()")
    pg.evaluate("__mb.move(%s,%s)" % tuple(json.dumps(x) for x in plan[0]))
    check("1本目では まだ（読めない と知らせる）", not st(pg)["done"] and "読めません" in pg.inner_text("#mb-status"))
    pg.click("#mb-reset")
    pg.click("#mb-hint")
    check("ヒントは 記号の棒を 光らせる", st(pg)["hintKey"] is not None and S[i]["cells"][int(st(pg)["hintKey"].split(":")[0])] == "s", st(pg))
    drag_plan(pg)
    check("＝を作って 正解", st(pg)["done"] and st(pg)["ok"], st(pg))
    wait_result(pg)
    # 3本
    i3 = [k for k, p in enumerate(S) if p["type"] == "move3"]
    check("3本動かす問題は 2問（最後の難関）", i3 == [105, 107], i3)
    pg.evaluate("__mb.startStage(%d)" % i3[0])
    check("3本：表示", "3本" in pg.inner_text("#mb-task") and "0 / 3本" in pg.inner_text("#mb-count") and "3本動かす" not in pg.inner_text("#mb-chap"))
    plan = pg.evaluate("__mb.plan()")
    for k in (0, 1):
        pg.evaluate("__mb.move(%s,%s)" % tuple(json.dumps(x) for x in plan[k]))
    check("3本：2本では まだ", not st(pg)["done"] and st(pg)["rem"] == 2)
    pg.evaluate("__mb.move(%s,%s)" % tuple(json.dumps(x) for x in plan[2]))
    check("3本目で 正解（−と＝が 入れかわる）", st(pg)["done"] and st(pg)["text"] == "1=2−1", st(pg))
    wait_result(pg)
    check("結果の見出しに「3本動かす」", "3本動かす" in pg.inner_text(".mb-eq h3"))
    pg.evaluate("__mb.startStage(%d)" % i3[1])
    # まちがった 3本を 動かしたあと 4本目は つまめない
    S1 = S[i3[1]]
    keys = pg.evaluate("MB.positions(__mb.STAGES[%d].cells,1).map(function(q){return q[0]+':'+q[1]})" % i3[1])
    on = [k for k in keys if S1["cells"][int(k.split(":")[0])] == "d" and S1["init"][int(k.split(":")[0])] & int(k.split(":")[1])]
    off = [k for k in keys if S1["cells"][int(k.split(":")[0])] == "d" and not S1["init"][int(k.split(":")[0])] & int(k.split(":")[1])]
    rs = [pg.evaluate("__mb.move(%s,%s)" % (json.dumps(on[k]), json.dumps(off[k]))) for k in range(4)]
    check("3本動かす問題で 4本目は 動かせない（理由を表示）", rs[:3] == ["", "", ""] and "3本まで" in rs[3] and not st(pg)["done"], rs)
    pg.click("#quit")
    # 解けた直後（結果が出るまでの間）に 中断を押しても 記録が落ちない・エラーにならない
    pg.evaluate("__mb.startStage(0)")
    drag_plan(pg)
    pg.click("#quit")
    wait_result(pg)
    check("解けた直後に 中断を押しても 結果が出て ★が付く", stored(pg)["games"]["match"]["extra"]["prog"][0] in "123")
    pg.click("#res-ready")
    # 記号の場所の ねらい分け（棒が重なる所）
    lift = pg.evaluate("__mb.C.LIFT_PX")

    def hot_at(fr_xy, to_key):
        c = pg.evaluate("__mb.xy(%s)" % json.dumps(to_key))
        pg.mouse.move(fr_xy["x"], fr_xy["y"])
        pg.mouse.down()
        pg.mouse.move(c["x"], c["y"] + lift, steps=6)
        h = st(pg)["hot"]
        pg.mouse.move(5, 5, steps=3)
        pg.mouse.up()
        return h
    pg.evaluate("__mb.startStage(82)")   # 1−9=6（−を ＋に）
    fr = pg.evaluate("__mb.plan()")[0][0]
    h = hot_at(pg.evaluate("__mb.xy(%s)" % json.dumps(fr)), "1:4")
    check("−の 上の段に 持っていっても たて棒の場所（＋になるほう）が 光る", h == "1:2", h)
    pg.click("#quit")
    pg.evaluate("__mb.startStage(87)")   # 1+2+3（＋を ＝に）
    a = pg.evaluate("__mb.xy('3:1')")
    h = hot_at({"x": a["x"] - 14 * a["scale"], "y": a["y"]}, "3:4")
    check("＋の よこ棒を はしで つまんで 上の段へ → ＝の 上の棒の場所が 光る", h == "3:4", h)
    pg.click("#quit")
    pg.evaluate("__mb.startStage(54)")   # 9+8=1（＋の たて棒を 取る）
    a = pg.evaluate("__mb.xy('1:2')")
    c = pg.evaluate("__mb.xy('tray')")
    pg.mouse.move(a["x"], a["y"])
    pg.mouse.down()
    pg.mouse.move(c["x"], c["y"] + lift / 2, steps=6)
    pg.mouse.up()
    check("＋の まん中を つまむと たて棒（取ると −になるほう）", st(pg)["done"] and st(pg)["text"] == "9−8=1", st(pg))
    wait_result(pg)
    pg.click("#res-ready")
    # 取る（記号）
    it = [k for k, p in enumerate(S) if p["type"] == "take" and p["twist"]]
    pg.evaluate("__mb.startStage(%d)" % it[0])
    fr, to = pg.evaluate("__mb.plan()")[0]
    check("取る（記号も動かせる）：取るのは ＋の たて棒", S[it[0]]["cells"][int(fr.split(":")[0])] == "s" and fr.endswith(":2") and to == "tray", (fr, to))
    drag_plan(pg)
    check("＋の たて棒を 置き場へ → 正解", st(pg)["done"] and st(pg)["tray"] == 1, st(pg))
    wait_result(pg)
    ctx.close()


def seeded(prog, times, extra=None):
    e = {"prog": prog, "times": times, "solved": 120, "noHint": 80, "secs": 2000, "fastest": -4, "dailyCount": 3}
    e.update(extra or {})
    return json.dumps({"tutorial": {"match": True}, "settings": {"se": False, "bgm": False},
                       "games": {"match": {"modes": {"stage": {"best": 3, "plays": 120, "last": {"score": 3, "d": "2026-12-20"}, "daily": {}, "history": []}}, "extra": e}},
                       "badges": {"match": {"first": "2026-12-14", "ch1": "2026-12-15", "ch4": "2026-12-19"}}, "stamps": {"2026-12-20": ["match"]}})


def test_records(browser, base):
    print("[3] 記録：入れかえた問題のぶんだけ 最初から・写しを残す・お知らせは 1回")
    prog0 = "".join("123"[k % 3] for k in range(N))
    times0 = ",".join(str(5 + k) for k in range(N))
    ctx, pg = new_page(browser, base, storage=seeded(prog0, times0))
    pg.goto(base + R)
    ch = pg.evaluate("window.MB_STAGES_REV.changed")
    check("お知らせが 出る（問題を 30問 入れかえました）", pg.is_visible("#mb-news") and "30問" in pg.inner_text("#mb-news-title"))
    check("お知らせ：解いてあった問題の数・ほかの記録は そのまま", "30問）" in pg.inner_text("#mb-news") and "そのまま" in pg.inner_text("#mb-news"))
    rshot(pg, "news-390.png")
    d = stored(pg)
    e = d["games"]["match"]["extra"]
    prog, times = e["prog"], e["times"].split(",")
    check("入れかえた 30問の ★は 0、ほかの 78問は そのまま",
          all(prog[k] == ("0" if (k + 1) in ch else prog0[k]) for k in range(N)), prog)
    check("入れかえた 30問の タイムは 0、ほかは そのまま",
          all(times[k] == ("0" if (k + 1) in ch else str(5 + k)) for k in range(N)), times[:20])
    arc = stored(pg, ARCHIVE)
    check("写し（matchbou.stages1.archive）に もとの ★とタイム", arc and arc["prog"] == prog0 and arc["times"] == times0 and arc["changed"] == ch, arc)
    check("記録の中にも 写し（progV1 / timesV1）", e.get("progV1") == prog0 and e.get("timesV1") == times0)
    check("統計・実績・スタンプ・遊んだ回数は そのまま", e["solved"] == 120 and e["noHint"] == 80 and e["dailyCount"] == 3 and e["fastest"] == -4
          and sorted(d["badges"]["match"]) == ["ch1", "ch4", "first"] and d["stamps"] == {"2026-12-20": ["match"]} and d["games"]["match"]["modes"]["stage"]["plays"] == 120)
    keys = pg.evaluate("Object.keys(localStorage)")
    check("localStorage のキーは matchbou. で始まるものだけ", all(k.startswith("matchbou.") for k in keys), keys)
    pg.click("#mb-news-ok")
    check("「わかった」で 閉じる", not pg.is_visible("#mb-news"))
    check("「続きから」は 入れかえた最初の問題（第%d問）" % ch[0], "第%d問" % ch[0] in pg.inner_text("#start"))
    check("タイトルの「解いた問題」は 78/108", "78" in pg.inner_text("#best-label") and "/108" in pg.inner_text("#best-label"), pg.inner_text("#best-label"))
    pg.click("#open-stages")
    b = pg.locator('#stages .st-btn[data-stage="%d"]' % (ch[0] - 1))
    check("一覧：入れかえた問題は「未」で 選べる（前の問題が 解いてある）", "未" in b.inner_text() and b.is_enabled())
    # 16・17 のように 続けて 入れかえた所：2つ目は 1つ目を解くまで 選べない（その先は 解いてあるので 選べる）
    pair = [n for n in ch if n + 1 in ch][0]
    check("続けて入れかえた所：2つ目（第%d問）は まだ・その次（解いてある）は 選べる" % (pair + 1),
          pg.locator('#stages .st-btn[data-stage="%d"]' % pair).is_disabled() and pg.locator('#stages .st-btn[data-stage="%d"]' % (pair + 1)).is_enabled())
    pg.click("#stages [data-close]")
    # 新しい問題を 解く → その問題だけ ★
    pg.click("#start")
    check("「続きから」で 第%d問（新しい問題）" % ch[0], st(pg)["idx"] == ch[0] - 1)
    drag_plan(pg)
    wait_result(pg)
    e2 = stored(pg)["games"]["match"]["extra"]
    check("解くと その問題に ★・タイム", e2["prog"][ch[0] - 1] == "3" and int(e2["times"].split(",")[ch[0] - 1]) >= 1)
    # 開きなおしても 2回目の やり直し・お知らせは ない
    pg.reload()
    e3 = stored(pg)["games"]["match"]["extra"]
    check("開きなおしても もう 最初からにしない・お知らせも 出ない", e3["prog"] == e2["prog"] and e3["times"] == e2["times"] and pg.locator("#mb-news").count() == 0 and e3["stagesRev"] == 2)
    check("写しは 上書きしない", stored(pg, ARCHIVE)["prog"] == prog0)
    ctx.close()
    # はじめての人：お知らせなし・写しなし
    ctx, pg = new_page(browser, base, storage=json.dumps(QUIET))
    pg.goto(base + R)
    check("はじめての人：お知らせなし・写しなし・rev だけ 記録", pg.locator("#mb-news").count() == 0 and stored(pg, ARCHIVE) is None
          and stored(pg)["games"]["match"]["extra"].get("stagesRev") == 2 and "prog" not in stored(pg)["games"]["match"]["extra"])
    ctx.close()
    # お手本を まだ見ていない人（記録は ある）：お手本が先、お知らせは 次に開いたとき
    raw = json.loads(seeded(prog0, times0)); raw["tutorial"] = {}
    ctx, pg = new_page(browser, base, storage=json.dumps(raw))
    pg.goto(base + R)
    check("お手本が出ているときは お知らせを 重ねない", pg.is_visible("#tut") and pg.locator("#mb-news").count() == 0)
    pg.wait_for_selector("#tut-actions:not([hidden])", timeout=12000)
    pg.click("#tut-skip")
    pg.reload()
    check("次に開くと お知らせ", pg.is_visible("#mb-news"))
    ctx.close()
    # localStorage が 使えない：落ちない
    ctx, pg = new_page(browser, base, init=helpers.NO_STORAGE)
    pg.goto(base + R)
    check("localStorage が使えなくても 開ける", pg.is_visible("#scr-ready") or pg.is_visible("#tut"))
    ctx.close()
    # 進みが こわれている：落ちずに 直る
    ctx, pg = new_page(browser, base, storage=json.dumps({"tutorial": {"match": True}, "games": {"match": {"extra": {"prog": "9x3" + "3" * 30, "times": "a,b,-1"}}}}))
    pg.goto(base + R)
    e = stored(pg)["games"]["match"]["extra"]
    check("進みが こわれていても 落ちない（108文字・0〜3 に直る）", len(e["prog"]) == N and set(e["prog"]) <= set("0123") and e["stagesRev"] == 2, e)
    ctx.close()


def test_sizes(browser, base):
    print("[4] 画面 320x568 / 375x667 / 390x844：新しい問題が はみ出さない・ボタンが画面内・棒がつまめる")
    for w, h in ((320, 568), (375, 667), (390, 844)):
        ctx, pg = new_page(browser, base, width=w, height=h, storage=seeded("3" * N, ",".join(["9"] * N)))
        pg.goto(base + R)
        ok_news = pg.is_visible("#mb-news") and no_overflow(pg)
        bb = pg.locator("#mb-news-ok").bounding_box()
        ok_news = ok_news and bb["y"] + bb["height"] <= h + 1 and bb["y"] >= 0
        if w == 320:
            rshot(pg, "news-320.png")
        pg.click("#mb-news-ok")
        oks, px = [], []
        for no in (108, 105, 90, 71, 47, 54):   # 3本・＝2つ（6マス）・取る（置き場つき 6マス）・2けた・足す
            pg.evaluate("__mb.startStage(%d)" % (no - 1))
            sc = pg.evaluate("__mb.xy('0:1').scale")
            px.append(44 * sc)
            bottom = pg.locator(".mb-ctrl").bounding_box()
            oks.append(no_overflow(pg) and bottom["y"] + bottom["height"] <= h + 1)
            if no in (108, 105, 90):
                rshot(pg, "size-%d-%03d.png" % (w, no))
            drag_plan(pg)
            oks.append(st(pg)["done"])
            wait_result(pg)
            oks.append(no_overflow(pg))
            if no == 108 and w == 320:
                rshot(pg, "size-320-108-result.png", full=True)
            pg.click("#res-ready")
        check("%dx%d：お知らせ・プレイ・結果で はみ出さない・ドラッグで解ける・棒 %.0fpx 以上" % (w, h, min(px)), ok_news and all(oks) and min(px) >= 24, (ok_news, oks, px))
        ctx.close()


def main():
    srv, base = start_server()
    t0 = time.time()
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    tests = [test_changed_playable, test_new_rules, test_records, test_sizes]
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
