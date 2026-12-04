"""Build guide/guide.html, the source of the printable options-selling guide.

Numbers come from the AAPL chain snapshot taken on 2026-12-04 so the guide
stays internally consistent. Print to PDF with headless Chromium (see README).
"""

import json
import math
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
SNAP = json.loads((HERE / "aapl_2026-12-04.json").read_text())
S, R, Q = SNAP["spot"], SNAP["rate"], SNAP["divYield"]
TODAY = date(2026, 12, 4)
EXP = date(2027, 1, 15)
DAYS = (EXP - TODAY).days
CH = next(e for e in SNAP["expirations"] if e["date"] == EXP.isoformat())
SITE = "ghzgod.github.io/theta-farm"


def N(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def bs(k, iv, t, call):
    if t <= 0:
        return max(S - k, 0) if call else max(k - S, 0)
    s = iv * math.sqrt(t)
    d1 = (math.log(S / k) + (R - Q + iv * iv / 2) * t) / s
    d2 = d1 - s
    if call:
        return S * math.exp(-Q * t) * N(d1) - k * math.exp(-R * t) * N(d2)
    return k * math.exp(-R * t) * N(-d2) - S * math.exp(-Q * t) * N(-d1)


def p_itm(k, iv, call):
    s = iv * math.sqrt(DAYS / 365)
    d2 = (math.log(S / k) + (R - Q - iv * iv / 2) * DAYS / 365) / s
    return N(d2) if call else N(-d2)


def row(side, k):
    return next(r for r in CH[side] if r[0] == k)


def usd(v, sign=False, cents=False):
    body = f"${abs(v):,.2f}" if cents else f"${abs(round(v)):,}"
    if v < 0:
        return "−" + body
    return ("+" + body) if sign and v > 0 else body


# ---------------------------------------------------------------- the trades
CALL_K, PUT_K = 365.0, 330.0
CALL_BID, PUT_BID = row("calls", CALL_K)[1], row("puts", PUT_K)[1]
CALL_PREM, PUT_PREM = CALL_BID * 100, PUT_BID * 100
BASIS = S
def cc(p):
    return (min(p, CALL_K) - BASIS) * 100 + CALL_PREM
def csp(p):
    return PUT_PREM - max(PUT_K - p, 0) * 100
def nc(p):
    return CALL_PREM - max(p - CALL_K, 0) * 100
CALL_CHANCE = p_itm(CALL_K, row("calls", CALL_K)[4], True)
PUT_CHANCE = p_itm(PUT_K, row("puts", PUT_K)[4], False)

# ------------------------------------------------------------------- charts
DEFS = """<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<pattern id="hg" width="4.5" height="4.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="4.5" class="hg"/></pattern>
<pattern id="hl" width="4.5" height="4.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="4.5" class="hl"/><line x1="0" y1="0" x2="4.5" y2="0" class="hl"/></pattern>
</defs></svg>"""


def payoff(pl, kinks, xlo, xhi, ylo, yhi, ystep, marks, dots=(), w=640, h=300, uid="a", unlimited=None):
    px0, px1, py0, py1 = 62, w - 14, 14, h - 34
    def sx(p):
        return px0 + (p - xlo) / (xhi - xlo) * (px1 - px0)
    def sy(v):
        return py0 + (yhi - v) / (yhi - ylo) * (py1 - py0)
    xs = sorted({xlo, xhi, *[k for k in kinks if xlo < k < xhi]})
    pts = [(sx(p), sy(pl(p))) for p in xs]
    z = sy(0)
    line = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    area = f"{pts[0][0]:.1f},{z:.1f} {line} {pts[-1][0]:.1f},{z:.1f}"
    g = []
    v = math.ceil(ylo / ystep) * ystep
    while v <= yhi:
        cls = "zero" if v == 0 else "grid"
        g.append(f'<line class="{cls}" x1="{px0}" x2="{px1}" y1="{sy(v):.1f}" y2="{sy(v):.1f}"/>')
        g.append(f'<text class="ty" x="{px0 - 8}" y="{sy(v) + 4:.1f}" text-anchor="end">{usd(v, sign=True) if v else "$0"}</text>')
        v += ystep
    step = 20 if xhi - xlo > 120 else 10
    p = math.ceil(xlo / step) * step
    while p <= xhi:
        g.append(f'<text class="tx" x="{sx(p):.1f}" y="{py1 + 20}" text-anchor="middle">${p:g}</text>')
        p += step
    m = []
    for kind, p, label, anchor in marks:
        x = sx(p)
        dx = -6 if anchor == "end" else 6
        if kind == "be":
            m.append(f'<circle class="be" cx="{x:.1f}" cy="{z:.1f}" r="3.5"/>')
            m.append(f'<text class="ml" x="{x + dx:.1f}" y="{z - 8:.1f}" text-anchor="{anchor}">{label}</text>')
        else:
            m.append(f'<line class="{kind}" x1="{x:.1f}" x2="{x:.1f}" y1="{py0}" y2="{py1}"/>')
            y = py0 + 11 if kind == "today" else py1 - 7
            m.append(f'<text class="ml" x="{x + dx:.1f}" y="{y}" text-anchor="{anchor}">{label}</text>')
    for letter, p in dots:
        x, y = sx(p), sy(pl(p))
        m.append(f'<circle class="dot" cx="{x:.1f}" cy="{y:.1f}" r="9"/><text class="dl" x="{x:.1f}" y="{y + 4:.1f}" text-anchor="middle">{letter}</text>')
    if unlimited:
        ex, ey = pts[-1]
        m.append(f'<path class="arrow" d="M{ex - 2:.1f} {ey - 8:.1f} L{ex + 2:.1f} {ey + 4:.1f} L{ex - 10:.1f} {ey + 1:.1f}"/>')
        m.append(f'<text class="ml warnl" x="{ex - 20:.1f}" y="{ey + 4:.1f}" text-anchor="end">{unlimited}</text>')
    return f"""<svg class="chart" viewBox="0 0 {w} {h}" role="img">
<defs><clipPath id="u{uid}"><rect x="{px0}" y="0" width="{px1 - px0}" height="{z:.1f}"/></clipPath>
<clipPath id="d{uid}"><rect x="{px0}" y="{z:.1f}" width="{px1 - px0}" height="{h - z:.1f}"/></clipPath></defs>
{''.join(g)}
<polygon points="{area}" fill="url(#hg)" clip-path="url(#u{uid})"/>
<polygon points="{area}" fill="url(#hl)" clip-path="url(#d{uid})"/>
<polyline class="curve" points="{line}"/>
{''.join(m)}</svg>"""


def mini(shape, uid):
    """Small loss-shape icon for the scorecard."""
    w, h = 132, 64
    z = 32
    paths = {
        "cc": [(8, 58), (84, 14), (124, 14)],
        "csp": [(8, 58), (48, 14), (124, 14)],
        "nc": [(8, 24), (60, 24), (124, 62)],
        "np": [(8, 62), (50, 24), (124, 24)],
    }[shape]
    pts = " ".join(f"{x},{y}" for x, y in paths)
    area = f"{paths[0][0]},{z} {pts} {paths[-1][0]},{z}"
    arrow = ""
    if shape == "nc":
        arrow = '<path class="arrow" d="M120 54 L126 64 L114 64"/>'
    return f"""<svg class="mini" viewBox="0 0 {w} {h}" aria-hidden="true">
<defs><clipPath id="mu{uid}"><rect x="0" y="0" width="{w}" height="{z}"/></clipPath><clipPath id="md{uid}"><rect x="0" y="{z}" width="{w}" height="{h - z}"/></clipPath></defs>
<polygon points="{area}" fill="url(#hg)" clip-path="url(#mu{uid})"/><polygon points="{area}" fill="url(#hl)" clip-path="url(#md{uid})"/>
<line class="zero" x1="4" x2="{w - 4}" y1="{z}" y2="{z}"/><polyline class="curve" points="{pts}"/>{arrow}</svg>"""


def ladder(side, strikes, call):
    rows_ = []
    for k in strikes:
        r = row(side, k)
        pct = p_itm(k, r[4], call)
        sel = " sel" if k in (CALL_K, PUT_K) else ""
        rows_.append(f"""<div class="lr{sel}"><span class="lk">${k:g}</span>
<span class="lbar"><span style="width:{pct * 100:.1f}%"></span></span><span class="lp">{pct * 100:.0f}%</span><span class="lc">{usd(r[1] * 100)}</span></div>""")
    return "".join(rows_)


def decay():
    k, iv = 350.0, row("calls", 350.0)[4]
    pts = [(d, bs(k, iv, d / 365, True) * 100) for d in range(DAYS, -1, -1)]
    w, h, px0, px1, py0, py1 = 430, 200, 48, 420, 14, 168
    top = math.ceil(pts[0][1] / 250) * 250
    def sx(d):
        return px0 + (DAYS - d) / DAYS * (px1 - px0)
    def sy(v):
        return py0 + (top - v) / top * (py1 - py0)
    line = " ".join(f"{sx(d):.1f},{sy(v):.1f}" for d, v in pts)
    area = f"{sx(DAYS):.1f},{py1} {line} {sx(0):.1f},{py1}"
    g = []
    for v in range(0, int(top) + 1, 250):
        g.append(f'<line class="{"zero" if v == 0 else "grid"}" x1="{px0}" x2="{px1}" y1="{sy(v):.1f}" y2="{sy(v):.1f}"/>')
        g.append(f'<text class="ty" x="{px0 - 8}" y="{sy(v) + 4:.1f}" text-anchor="end">${v:,}</text>')
    for d in (42, 35, 28, 21, 14, 7, 0):
        g.append(f'<text class="tx" x="{sx(d):.1f}" y="{py1 + 20}" text-anchor="middle">{d}</text>')
    v21 = dict(pts)[21]
    marks = (f'<line class="today" x1="{sx(21):.1f}" x2="{sx(21):.1f}" y1="{py0}" y2="{py1}"/>'
             f'<circle class="be" cx="{sx(21):.1f}" cy="{sy(v21):.1f}" r="3.5"/>'
             f'<text class="ml" x="{sx(21) + 8:.1f}" y="{sy(v21) - 8:.1f}">Halfway in time, still worth {usd(v21)}</text>')
    return f"""<svg class="chart" viewBox="0 0 {w} {h + 10}" role="img">{''.join(g)}
<polygon points="{area}" fill="url(#hg)"/><polyline class="curve" points="{line}"/>{marks}
<text class="tx" x="{(px0 + px1) / 2:.1f}" y="{h + 8}" text-anchor="middle">Days left until Jan 15</text></svg>""", pts[0][1], v21


def rosette(size):
    paths = []
    for i in range(9):
        pts = []
        for n in range(721):
            th = math.radians(n / 2)
            r = 7.6 + 3.6 * math.sin(11 * th + i * 2 * math.pi / 27) * math.cos(2 * th + i * 0.2) ** 2
            pts.append(f"{12 + r * math.cos(th):.2f},{12 + r * math.sin(th):.2f}")
        paths.append(f'<polyline points="{" ".join(pts)}"/>')
    return (f'<svg class="mark" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" '
            f'stroke="currentColor" stroke-width="0.32" aria-hidden="true">{"".join(paths)}</svg>')


# -------------------------------------------------------------- page shell
TABS = ["The flip", "Covered calls", "Cash-secured puts", "Assignment", "Risk", "Choosing", "At Fidelity"]
TOTAL = 10


def page(n, tab, body, cls=""):
    rail = "".join(f'<span class="tab{" on" if t == tab else ""}">{t}</span>' for t in TABS)
    foot = f'<footer class="foot"><span>Selling options, a plain guide</span><span>{n} of {TOTAL}</span></footer>'
    return f'<section class="page {cls}"><div class="body">{body}</div><nav class="rail">{rail}</nav>{foot}</section>'


def outcome(letter, title, lines, total, pct, tone):
    items = "".join(f'<li><span class="amt {c}">{a}</span><span>{t}</span></li>' for a, t, c in lines)
    return f"""<div class="oc"><div class="oc-h"><span class="oc-l">{letter}</span><h3>{title}</h3></div>
<ul class="oc-lines">{items}</ul>
<p class="oc-t"><span class="oc-big {tone}">{total}</span><span class="pct">{pct}</span></p></div>"""


# ------------------------------------------------------------------- pages
P = []

P.append(f"""<section class="page cover"><div class="cover-in">
<div class="cover-mark">{rosette(150)}</div>
<h1 class="title">Get paid to wait</h1>
<p class="lede">A plain guide to selling options: what you collect, what you risk, what happens when the buyer exercises, and how to place the trade at Fidelity.</p>
<dl class="cover-facts">
<div><dt>Sell one AAPL call</dt><dd>{usd(CALL_PREM)}</dd><p>lands in your account the day you sell it</p></div>
<div><dt>You promise</dt><dd>${CALL_K:g}</dd><p>to sell your 100 shares at this price if the buyer asks, any day until Jan 15</p></div>
</dl>
<p class="cover-note">Every number in this guide comes from the real Apple (AAPL) option prices on Fri, Dec 4, 2026, with AAPL at {usd(S, cents=True)}. Try your own trades at <b>{SITE}</b></p>
</div></section>""")

P.append(page(2, "The flip", f"""
<h1>You have bought options. Now be the other side.</h1>
<p class="lede">When you bought a call or a put, someone sold it to you. They took your money up front and took on a promise. Selling an option puts you in their seat.</p>
<div class="flip">
<div class="side"><h2>The buyer</h2><ul>
<li><b>Pays</b> the premium today</li><li><b>Gets</b> a right: to buy (call) or sell (put) 100 shares at the strike</li>
<li><b>Hopes</b> the stock moves a lot, fast</li><li><b>Worst case</b> loses the premium</li></ul></div>
<div class="arrow-col">{usd(CALL_PREM)}<svg viewBox="0 0 120 24" aria-hidden="true"><path d="M2 12h110m-10-8 10 8-10 8" class="flow"/></svg>premium</div>
<div class="side you"><h2>You, the seller</h2><ul>
<li><b>Collects</b> the premium today and keeps it no matter what</li><li><b>Owes</b> an obligation: to sell (call) or buy (put) 100 shares at the strike if asked</li>
<li><b>Hopes</b> the stock stays calm, so the option expires worthless</li><li><b>Worst case</b> depends on whether you are covered: see page 6</li></ul></div>
</div>
<h2 class="sec">Words you already know, from the seller's chair</h2>
<dl class="words">
<div><dt>Sell to Open</dt><dd>The order that starts your trade. You are creating a new short option. Never pick Sell to Close by mistake: that only sells an option you already own.</dd></div>
<div><dt>Buy to Close</dt><dd>The order that ends it early. You pay to buy the same option back and the obligation is gone.</dd></div>
<div><dt>Premium</dt><dd>Quoted per share, paid per 100. A call quoted at {CALL_BID:.2f} pays you {usd(CALL_PREM)}.</dd></div>
<div><dt>Assignment</dt><dd>When a buyer exercises, the system picks a seller at random to fill it. If it picks you, you must deliver or take the shares.</dd></div>
<div><dt>Covered</dt><dd>You already hold what you might owe: the 100 shares for a call, the cash for a put. Covered sellers can never lose more than an owner of the stock would.</dd></div>
<div><dt>Out of the money</dt><dd>The strike is on the safe side of today's price. That is the side sellers live on: the option expires worthless if it stays there.</dd></div>
</dl>"""))

P.append(page(3, "Covered calls", f"""
<h1>Covered call: rent out shares you own</h1>
<p class="lede">You own 100 AAPL. You sell one call at a strike above today's price and collect cash. If AAPL stays below the strike, you keep the cash and the shares. If it rises above, your shares are sold at the strike.</p>
<div class="trade-strip">
<div><dt>You own</dt><dd>100 AAPL</dd></div>
<div><dt>Bought at</dt><dd>{usd(BASIS, cents=True)}</dd></div>
<div><dt>You sell</dt><dd>Jan 15 ${CALL_K:g} call</dd></div>
<div><dt>You collect</dt><dd class="pos">{usd(CALL_PREM)}</dd></div>
<div><dt>Chance of assignment</dt><dd>{CALL_CHANCE * 100:.0f}%</dd></div>
</div>
<div class="chart-wrap"><h2 class="ch-t">Your profit or loss on Jan 15, shares plus option</h2>
{payoff(cc, [CALL_K], 290, 400, -6000, 3000, 2000, [("today", S, f"Today {usd(S, cents=True)}", "end"), ("strike", CALL_K, f"Strike ${CALL_K:g}", "start"), ("be", BASIS - CALL_BID, f"Break-even {usd(BASIS - CALL_BID, cents=True)}", "end")], [("A", 320), ("B", S), ("C", 380)], uid="cc")}
</div>
<div class="ocs">
{outcome("A", "AAPL drops to $320", [(usd(CALL_PREM, sign=True), "you keep the premium", "pos"), (usd((320 - BASIS) * 100), "your shares are worth less", "neg")], usd(cc(320), sign=True), "the premium softened the drop by $425", "neg")}
{outcome("B", f"AAPL stays near {usd(S, cents=True)}", [(usd(CALL_PREM, sign=True), "you keep the premium", "pos"), ("$0", "shares unchanged, still yours", "")], usd(cc(S), sign=True), f"{CALL_BID / S * 100:.2f}% in {DAYS} days", "pos")}
{outcome("C", "AAPL jumps to $380", [(usd(CALL_PREM, sign=True), "you keep the premium", "pos"), (usd((CALL_K - BASIS) * 100, sign=True), "shares called away at $365", "pos")], usd(cc(380), sign=True), "but you miss the last $1,500 of the rise", "pos")}
</div>
<p class="key"><b>The trade-off in one line.</b> You swap the upside above ${CALL_K:g} for {usd(CALL_PREM)} today. The downside of owning the stock stays with you.</p>"""))

P.append(page(4, "Cash-secured puts", f"""
<h1>Cash-secured put: get paid to wait for a lower price</h1>
<p class="lede">You would happily own AAPL, but cheaper. You sell one put at a strike below today's price, set aside the cash to buy 100 shares there, and collect a premium. If AAPL stays above the strike, you keep the premium. If it falls below, you buy the shares at the strike.</p>
<div class="trade-strip">
<div><dt>Cash set aside</dt><dd>{usd(PUT_K * 100)}</dd></div>
<div><dt>You sell</dt><dd>Jan 15 ${PUT_K:g} put</dd></div>
<div><dt>You collect</dt><dd class="pos">{usd(PUT_PREM)}</dd></div>
<div><dt>Chance of assignment</dt><dd>{PUT_CHANCE * 100:.0f}%</dd></div>
</div>
<div class="chart-wrap"><h2 class="ch-t">Your profit or loss on Jan 15</h2>
{payoff(csp, [PUT_K], 290, 400, -4000, 1000, 1000, [("strike", PUT_K, f"Strike ${PUT_K:g}", "end"), ("today", S, f"Today {usd(S, cents=True)}", "start"), ("be", PUT_K - PUT_BID, f"Break-even {usd(PUT_K - PUT_BID, cents=True)}", "end")], [("A", 370), ("B", 335), ("C", 315)], uid="csp")}
</div>
<div class="ocs">
{outcome("A", "AAPL rises to $370", [(usd(PUT_PREM, sign=True), "you keep the premium", "pos"), ("$0", "the put expires, your cash is free", "")], usd(csp(370), sign=True), f"{PUT_BID / PUT_K * 100:.2f}% on the cash in {DAYS} days", "pos")}
{outcome("B", "AAPL dips to $335", [(usd(PUT_PREM, sign=True), "you keep the premium", "pos"), ("$0", "still above $330, nothing happens", "")], usd(csp(335), sign=True), "same result: the full premium", "pos")}
{outcome("C", "AAPL falls to $315", [(usd(PUT_PREM, sign=True), "you keep the premium", "pos"), (usd(-PUT_K * 100), "you buy 100 shares at $330", "neg")], usd(csp(315), sign=True), f"on paper; your real cost is {usd(PUT_K - PUT_BID, cents=True)} a share", "neg")}
</div>
<p class="key"><b>The trade-off in one line.</b> You agree to buy at ${PUT_K:g} no matter how far AAPL falls, and get paid {usd(PUT_PREM)} for that promise.</p>"""))

P.append(page(5, "Assignment", f"""
<h1>The buyer exercised. Now what?</h1>
<p class="lede">Assignment is not a penalty, it is the deal doing what it said. It moves shares and cash. Here is what happens and when.</p>
<ol class="timeline">
<li><span class="when">Any day before expiration</span><div><h3>Early assignment can happen</h3><p>US stock options can be exercised any day. It is rare while the option still has time value, and most common when a call is deep in the money the day before the stock pays a dividend, or a put is deep in the money with days left.</p></div></li>
<li><span class="when">Expiration day, 4:00 PM ET</span><div><h3>The market closes</h3><p>Any option at least $0.01 in the money is exercised automatically. AAPL at $365.01 means your $365 call gets exercised. Buyers can still decide until about 5:30 PM, so after-hours news can flip a close call.</p></div></li>
<li><span class="when">That night</span><div><h3>Sellers are picked at random</h3><p>Exercised contracts are matched to sellers through the clearing house and your broker. You cannot choose whether it is you.</p></div></li>
<li><span class="when">Next business day</span><div><h3>Your account shows it</h3><p>The option is gone from your positions, and the shares or cash have moved. You keep the premium either way.</p></div></li>
</ol>
<div class="assign">
<div class="as"><h2>Covered call assigned</h2>
<div class="acct"><div class="col"><span class="h">Before</span><span>100 AAPL</span><span>1 short $365 call</span><span>{usd(CALL_PREM)} premium in cash</span></div>
<svg viewBox="0 0 40 24" aria-hidden="true"><path d="M2 12h30m-8-7 8 7-8 7" class="flow"/></svg>
<div class="col"><span class="h">After</span><span class="neg">0 AAPL</span><span>no option</span><span class="pos">{usd(CALL_PREM + CALL_K * 100)} in cash</span></div></div>
<p>Want to keep the shares? Buy the call back before it is exercised, or buy shares again after.</p></div>
<div class="as"><h2>Cash-secured put assigned</h2>
<div class="acct"><div class="col"><span class="h">Before</span><span>{usd(PUT_K * 100 + PUT_PREM)} in cash</span><span>1 short $330 put</span><span>no AAPL</span></div>
<svg viewBox="0 0 40 24" aria-hidden="true"><path d="M2 12h30m-8-7 8 7-8 7" class="flow"/></svg>
<div class="col"><span class="h">After</span><span class="neg">{usd(PUT_PREM)} in cash</span><span>no option</span><span class="pos">100 AAPL</span></div></div>
<p>Many sellers then sell a covered call on the new shares. Doing both in a loop is called "the wheel".</p></div>
</div>
<p class="key"><b>Not ready to be assigned?</b> Buy to close or roll before expiration day whenever the stock is near or past your strike. On calls, also check the ex-dividend date.</p>"""))

P.append(page(6, "Risk", f"""
<h1>Risk and reward, side by side</h1>
<p class="lede">Same stock, same date, four ways to sell. The first two are covered and are what this guide teaches. The last two are uncovered, called naked, and are shown so you know what to avoid.</p>
<table class="score">
<thead><tr><th>Strategy</th><th>Shape</th><th class="n">Most you can make</th><th class="n">Most you can lose</th><th>Money tied up</th><th>Fidelity tier</th><th>In an IRA</th></tr></thead>
<tbody>
<tr><td><b>Covered call</b><span>own 100 shares, sell a call</span></td><td>{mini("cc", 1)}</td><td class="n pos">{usd(cc(999))}</td><td class="n neg">{usd(cc(0))}<span>if AAPL went to $0, same as just owning it, less the premium</span></td><td>100 shares</td><td>Tier 1</td><td>Yes</td></tr>
<tr><td><b>Cash-secured put</b><span>hold the cash, sell a put</span></td><td>{mini("csp", 2)}</td><td class="n pos">{usd(PUT_PREM)}</td><td class="n neg">{usd(csp(0))}<span>if AAPL went to $0</span></td><td>{usd(PUT_K * 100)} cash</td><td>Tier 1</td><td>Yes</td></tr>
<tr class="danger"><td><b>Naked call</b><span>sell a call, no shares</span></td><td>{mini("nc", 3)}</td><td class="n pos">{usd(CALL_PREM)}</td><td class="n neg">No limit<span>every $1 above $369.25 costs $100</span></td><td>Margin</td><td>Tier 3</td><td>Never</td></tr>
<tr class="danger"><td><b>Naked put</b><span>sell a put, cash not set aside</span></td><td>{mini("np", 4)}</td><td class="n pos">{usd(PUT_PREM)}</td><td class="n neg">{usd(csp(0))}<span>but on borrowed buying power</span></td><td>Margin</td><td>Tier 3</td><td>Never</td></tr>
</tbody></table>
<div class="legend"><span><svg viewBox="0 0 24 14"><rect width="24" height="14" fill="url(#hg)"/></svg>profit</span><span><svg viewBox="0 0 24 14"><rect width="24" height="14" fill="url(#hl)"/></svg>loss</span></div>
<div class="truths">
<div><h2>What sellers get right</h2><ul><li>Most options expire worthless, so the seller usually keeps the premium.</li><li>Time passing pays you every day the stock stays put.</li><li>Covered selling never adds risk beyond owning the stock or buying it at the strike.</li></ul></div>
<div><h2>What catches sellers out</h2><ul><li>Gains are capped at the premium, losses are not. One bad month can erase many good ones.</li><li>A covered call can sell a stock just before it soars.</li><li>A put can hand you shares in a company that keeps falling.</li><li>Big news days (earnings) make premiums fat for a reason.</li></ul></div>
</div>"""))

decay_svg, d0, d21 = decay()
P.append(page(7, "Choosing", f"""
<h1>Picking a strike and a date</h1>
<p class="lede">Every strike is a trade between cash now and the chance of assignment. Further from today's price pays less and gets assigned less.</p>
<div class="two">
<div><h2 class="ch-t">Jan 15 AAPL calls</h2>
<div class="lad"><div class="lr head"><span class="lk">Strike</span><span class="lbar">Chance the call ends in the money</span><span class="lp"></span><span class="lc">Collect</span></div>
{ladder("calls", [350, 355, 360, 365, 370, 375, 380, 385, 390], True)}</div></div>
<div><h2 class="ch-t">Jan 15 AAPL puts</h2>
<div class="lad"><div class="lr head"><span class="lk">Strike</span><span class="lbar">Chance the put ends in the money</span><span class="lp"></span><span class="lc">Collect</span></div>
{ladder("puts", [345, 340, 335, 330, 325, 320, 315, 310, 305], False)}</div></div>
</div>
<p class="tip">On Fidelity's option chain, <b>Delta</b> is a quick stand-in for this chance: a call with a delta of 0.27 has roughly a 27% chance of ending in the money.</p>
<div class="two decay">
<div><h2 class="ch-t">How a $350 call loses value while AAPL sits still</h2>{decay_svg}</div>
<div class="rules"><h2>Rules of thumb sellers use</h2><ul>
<li><b>30 to 45 days out.</b> Time value melts fastest in the last weeks, and that melt is your income.</li>
<li><b>15% to 30% chance of assignment</b> (delta 0.15 to 0.30) is the usual comfort zone.</li>
<li><b>Take profits at half.</b> If you collected {usd(CALL_PREM)} and it can be bought back for about {usd(CALL_PREM / 2)}, many sellers close and move on.</li>
<li><b>Check the calendar.</b> Earnings and dividend dates change the odds.</li>
<li><b>Busy contracts only.</b> High open interest and a tight bid and ask mean fair fills.</li>
</ul></div></div>"""))

P.append(page(8, "At Fidelity", """
<h1>At Fidelity, step 1: get approved for options</h1>
<p class="lede">Fidelity sorts options trading into three tiers. Covered calls and cash-secured puts are both in Tier 1, the easiest to get.</p>
<table class="tiers"><thead><tr><th>Tier</th><th>What it adds</th><th>Who it suits</th></tr></thead><tbody>
<tr class="hl"><td><b>Tier 1</b></td><td>Covered calls, rolling covered calls, buy-writes, cash-covered puts, buying calls and puts</td><td>Everything in this guide</td></tr>
<tr><td><b>Tier 2</b></td><td>Spreads with up to four legs, covered puts</td><td>Defined-risk strategies</td></tr>
<tr><td><b>Tier 3</b></td><td>Uncovered (naked) calls and puts, short straddles</td><td>Experienced traders with margin</td></tr>
</tbody></table>
<div class="two acct-types">
<div><h2>Regular brokerage account</h2><p>Covered calls and cash-secured puts in Tier 1. Higher tiers are possible with experience and a margin account.</p></div>
<div><h2>IRA or Roth IRA</h2><p>Covered calls and cash-secured puts are allowed. Uncovered selling is never allowed in a retirement account. Gains inside the IRA are not taxed each year.</p></div>
</div>
<h2 class="sec">Apply</h2>
<div class="paths">
<div class="path"><h3>On Fidelity.com</h3><ol class="steps">
<li>Log in and open <b>Accounts &amp; Trade</b>, then <b>Account Features</b>.</li>
<li>Find <b>Margin and Options</b> and choose <b>Apply</b> for options on the account you will trade in.</li>
<li>Answer the questions about your income, net worth, goals and options experience. You have bought options before: say so.</li>
<li>Pick <b>Tier 1</b>, read and sign the options agreement, submit.</li></ol></div>
<div class="path"><h3>In the Fidelity app</h3><ol class="steps">
<li>Open the account, tap <b>Account features</b> (or search "options" in the app).</li>
<li>Choose <b>Options trading</b> and start the application.</li>
<li>Same questions as the website, then sign and submit.</li>
<li>Watch for an approval message, usually within a few business days.</li></ol></div>
</div>
<p class="key"><b>What it costs.</b> $0 commission plus $0.65 per contract. Buying back an option for $0.65 or less costs nothing.</p>"""))

TICKET = """<div class="ticket"><div class="t-h">Trade options</div>
<div class="t-r"><span>Account</span><b>Individual brokerage</b></div>
<div class="t-r"><span>Symbol</span><b>AAPL</b></div>
<div class="t-r hl"><span>Action</span><b>Sell To Open</b></div>
<div class="t-r"><span>Quantity</span><b>1</b></div>
<div class="t-r"><span>Option</span><b>Jan 15 2027 $365 Call</b></div>
<div class="t-r"><span>Order type</span><b>Limit</b></div>
<div class="t-r hl"><span>Limit price</span><b>4.30</b></div>
<div class="t-r"><span>Time in force</span><b>Day</b></div>
<div class="t-b"><span>Preview order</span></div></div>"""

P.append(page(9, "At Fidelity", f"""
<h1>Step 2: place a Sell to Open</h1>
<p class="lede">Example: the covered call from page 3. One contract covers your 100 shares. The steps are the same for a put; pick the put row and make sure the cash is in the account.</p>
<div class="place">
<ol class="steps big">
<li><b>Open the option chain.</b> On Fidelity.com, go to <b>Trade</b> and choose <b>Options</b>, or search AAPL and open <b>Options</b> on its quote page. In the app, search AAPL, tap <b>Trade</b>, then <b>Options</b>.</li>
<li><b>Pick the expiration.</b> Jan 15, 2027. The chain shows calls on one side, puts on the other.</li>
<li><b>Pick the strike.</b> Find $365 on the call side and read the <b>Bid</b>, <b>Ask</b> and <b>Delta</b>. Tap the bid (or the row) to load a sell order.</li>
<li><b>Action: Sell To Open.</b> Not Sell To Close. Quantity is contracts, so 1 means 100 shares.</li>
<li><b>Order type: Limit.</b> Set the price between bid {CALL_BID:.2f} and ask {row("calls", CALL_K)[2]:.2f}, about the middle. Never use a market order on options.</li>
<li><b>Time in force: Day.</b> If it does not fill, lower the limit by a few cents and try again.</li>
<li><b>Preview, check, place.</b> The preview should say you receive about {usd(CALL_BID * 100 + 5)} less the $0.65 fee, and show the position as covered.</li>
</ol>
<figure class="wire">{TICKET}<figcaption>Simplified drawing of the order ticket</figcaption></figure>
</div>
<div class="decode"><h2>Reading the order back</h2>
<p class="order"><span>Sell to open</span><span>1</span><span>AAPL</span><span>Jan 15 2027</span><span>$365 call</span><span>at 4.30 limit</span></p>
<p class="order-k"><span>a new short option</span><span>contract, so 100 shares</span><span>the stock</span><span>expiration</span><span>the strike you promise</span><span>$430 or better, never less</span></p></div>
<p class="key"><b>Check before you place.</b> The action says Sell To Open, the quantity matches your shares divided by 100, the price is a limit, and the date and strike are the ones you meant.</p>"""))

P.append(page(10, "At Fidelity", f"""
<h1>Step 3: manage it until it is done</h1>
<p class="lede">After the order fills, one of four things ends the trade. You choose the first two; the market decides the last two.</p>
<div class="ends">
<div class="end"><h2>Close it early</h2><p>Place a <b>Buy To Close</b> on the same option, limit order, same ticket as before. You pay the current price and keep the difference. Common once half the premium is earned.</p></div>
<div class="end"><h2>Roll it</h2><p>Buy to close this option and sell to open a later one in a single order (Fidelity's ticket handles multi-leg orders). Used to avoid assignment or to collect more time value.</p></div>
<div class="end"><h2>Let it expire</h2><p>If it ends out of the money, it disappears from your positions after expiration day and the whole premium is yours. Nothing to do.</p></div>
<div class="end"><h2>Get assigned</h2><p>If it ends at least $0.01 in the money, or a buyer exercises early, shares and cash move as shown on page 5. Your history shows the assignment.</p></div>
</div>
<h2 class="sec">Your checklist for every trade</h2>
<ul class="check">
<li>I would be fine selling these shares at the strike (calls) or owning them at the strike (puts).</li>
<li>The cash or shares are in the same account as the option.</li>
<li>No earnings report before expiration, unless I want that risk.</li>
<li>Chance of assignment around 15% to 30%, expiration 30 to 45 days out.</li>
<li>Sell To Open, limit order near the middle of bid and ask.</li>
<li>A plan to buy back at about half the premium, and a date I will look again.</li>
</ul>
<div class="cta">{rosette(56)}<div><h2>Practice first, free</h2><p>Try any of 35 stocks on real option prices, drag the price at expiration, and see what happens to your shares or cash.</p><p class="url">{SITE}</p></div></div>"""))

if __name__ == "__main__":
    css = (HERE / "guide.css").read_text()
    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Selling options, a plain guide</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,400..800&family=Public+Sans:wght@400..700&display=swap" rel="stylesheet">
<style>{css}</style></head><body>{DEFS}{''.join(P)}</body></html>"""
    (HERE / "guide.html").write_text(html)
    print("wrote", HERE / "guide.html", len(html))
