"""Build guide/quick.html, the short picture-first version of the selling guide.

Same AAPL snapshot and helpers as build_guide.py; one idea per page, few words.
"""

from build_guide import (
    CALL_BID, CALL_CHANCE, CALL_K, CALL_PREM, DEFS, HERE, PUT_BID, PUT_CHANCE, PUT_K, PUT_PREM,
    S, SITE, cc, csp, payoff, rosette, row, usd,
)

TOTAL = 7

# Lucide icon paths, stroke 1.75
IC = {
    "down": '<polyline points="22 17 13.5 8.5 8.5 13.5 2 7"/><polyline points="16 17 22 17 22 11"/>',
    "up": '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    "flat": '<path d="M3 12h18"/><path d="m17 8 4 4-4 4"/>',
    "user": '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
    "check": '<path d="M20 6 9 17l-5-5"/>',
    "x": '<path d="M18 6 6 18M6 6l12 12"/>',
    "clock": '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    "swap": '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
    "bolt": '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    "file": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="m9 15 2 2 4-4"/>',
    "list": '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    "target": '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    "tag": '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5"/>',
    "sliders": '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/>',
    "eye": '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    "alert": '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
}


def icon(name, size=20, cls="ic"):
    return (f'<svg class="{cls}" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            f'stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{IC[name]}</svg>')


def page(n, body, cls=""):
    foot = f'<footer class="foot"><span>Selling options in pictures</span><span>{n} of {TOTAL}</span></footer>'
    return f'<section class="page {cls}"><div class="body">{body}</div>{foot}</section>'


def shares(n_label, sub=""):
    """An engraved share certificate token."""
    return f"""<div class="tok cert"><span class="tok-m">{rosette(26)}</span><b>{n_label}</b><span>{sub}</span></div>"""


def cash(amount, sub=""):
    return f"""<div class="tok bill"><span class="tok-c">$</span><b>{amount}</b><span>{sub}</span></div>"""


def tile(letter, ic, price, result, tone, note):
    return f"""<div class="tile {tone}"><div class="t-top"><span class="dot-l">{letter}</span>{icon(ic, 22)}</div><p class="t-price">AAPL {price.lower()}</p>
<p class="t-res">{result}</p><p class="t-note">{note}</p></div>"""


P = []

# 1 cover
P.append(f"""<section class="page cover"><div class="cover-in">
<div class="cover-mark">{rosette(120)}</div>
<h1 class="title">Sell options. Get paid today.</h1>
<p class="cover-sub">The 7-page picture version.</p>
<div class="cover-big"><span class="cb-n">{usd(CALL_PREM)}</span><span class="cb-t">paid to you today<br>for one AAPL call</span></div>
<p class="cover-note">Real Apple (AAPL) prices from Fri, Dec 4, 2026. AAPL at {usd(S, cents=True)}.</p>
</div></section>""")

# 2 the deal
grid = "".join(f'<rect x="{(i % 10) * 15}" y="{(i // 10) * 15}" width="11" height="11" rx="1.5"/>' for i in range(100))
P.append(page(2, f"""
<h1>The deal</h1>
<p class="say">The buyer pays you now. You make a promise.</p>
<svg class="deal" viewBox="0 0 700 210" aria-hidden="true">
<g class="who" transform="translate(30 45)"><rect width="150" height="120" rx="6"/><g transform="translate(55 18) scale(1.7)" class="ic-g">{IC["user"]}</g><text x="75" y="100" text-anchor="middle">Buyer</text></g>
<g class="who you" transform="translate(520 45)"><rect width="150" height="120" rx="6"/><g transform="translate(55 18) scale(1.7)" class="ic-g">{IC["user"]}</g><text x="75" y="100" text-anchor="middle">You</text></g>
<path class="fl pay" d="M195 80 H505"/><path class="fl pay" d="M490 68 l15 12 -15 12"/>
<text class="fl-t pay" x="350" y="64" text-anchor="middle">{usd(CALL_PREM)} now</text>
<path class="fl owe" d="M505 135 H195"/><path class="fl owe" d="M210 123 l-15 12 15 12"/>
<text class="fl-t owe" x="350" y="164" text-anchor="middle">a promise</text>
</svg>
<div class="two-cards">
<div class="card"><h2 class="card-t">Call</h2>
<p class="big-say">You promise to <b>sell</b><br>100 shares at ${CALL_K:g}</p>
<div class="flow-row sm">{shares("100 AAPL", "yours")}{icon("swap", 26, "ic mid")}{cash(usd(CALL_K * 100), "if they ask")}</div></div>
<div class="card"><h2 class="card-t">Put</h2>
<p class="big-say">You promise to <b>buy</b><br>100 shares at ${PUT_K:g}</p>
<div class="flow-row sm">{cash(usd(PUT_K * 100), "set aside")}{icon("swap", 26, "ic mid")}{shares("100 AAPL", "if they ask")}</div></div>
</div>
<div class="hundred"><svg viewBox="0 0 146 146" class="grid100" aria-hidden="true">{grid}</svg>
<div><p class="h-k">1 contract = 100 shares</p><p class="h-eq">{CALL_BID:.2f} quote <span>×</span> 100 = <b>{usd(CALL_PREM)}</b></p></div></div>
""", "even"))

# 3 covered call
cc_chart = payoff(cc, [CALL_K], 290, 400, -6000, 3000, 2000,
                  [("today", S, f"Today {usd(S, cents=True)}", "end"), ("strike", CALL_K, f"Strike ${CALL_K:g}", "start")],
                  [("A", 320), ("B", S), ("C", 380)], w=700, h=430, uid="qcc")
P.append(page(3, f"""
<h1>Covered call</h1>
<p class="say">Own 100 shares. Sell a ${CALL_K:g} call. Collect <b class="pos">{usd(CALL_PREM)}</b>.</p>
<div class="chart-box">{cc_chart}<div class="legend"><span><i class="sw g"></i>profit</span><span><i class="sw l"></i>loss</span><span>on Jan 15, {CALL_CHANCE * 100:.0f}% chance of assignment</span></div></div>
<div class="tiles">
{tile("A", "down", "Falls to $320", usd(cc(320), sign=True), "neg", "Keep shares + $425")}
{tile("B", "flat", f"Stays at {usd(S, cents=True)}", usd(cc(S), sign=True), "pos", "Keep shares + $425")}
{tile("C", "up", "Jumps to $380", usd(cc(380), sign=True), "pos", "Shares sold at $365")}
</div>
<p class="rule">{icon("check", 18, "ic ok")}Keep the {usd(CALL_PREM)} no matter what.<span class="sep"></span>{icon("x", 18, "ic no")}Give up gains above ${CALL_K:g}.</p>
"""))

# 4 cash-secured put
csp_chart = payoff(csp, [PUT_K], 290, 400, -4000, 1000, 1000,
                   [("strike", PUT_K, f"Strike ${PUT_K:g}", "end"), ("today", S, f"Today {usd(S, cents=True)}", "start")],
                   [("A", 370), ("B", 335), ("C", 315)], w=700, h=430, uid="qcsp")
P.append(page(4, f"""
<h1>Cash-secured put</h1>
<p class="say">Set aside {usd(PUT_K * 100)}. Sell a ${PUT_K:g} put. Collect <b class="pos">{usd(PUT_PREM)}</b>.</p>
<div class="chart-box">{csp_chart}<div class="legend"><span><i class="sw g"></i>profit</span><span><i class="sw l"></i>loss</span><span>on Jan 15, {PUT_CHANCE * 100:.0f}% chance of assignment</span></div></div>
<div class="tiles">
{tile("A", "up", "Rises to $370", usd(csp(370), sign=True), "pos", "Cash freed + $420")}
{tile("B", "flat", "Dips to $335", usd(csp(335), sign=True), "pos", "Still above $330")}
{tile("C", "down", "Falls to $315", usd(csp(315), sign=True), "neg", f"You own 100 at {usd(PUT_K - PUT_BID, cents=True)} real cost")}
</div>
<p class="rule">{icon("check", 18, "ic ok")}Keep the {usd(PUT_PREM)} no matter what.<span class="sep"></span>{icon("x", 18, "ic no")}Must buy at ${PUT_K:g}, however low it falls.</p>
"""))

# 5 assignment
P.append(page(5, f"""
<h1>If the buyer exercises</h1>
<p class="say">Shares and cash swap. You keep the premium either way.</p>
<div class="swap">
<div class="sw-row"><h2>Covered call</h2>
<div class="flow-row big">{shares("100 AAPL", "before")}{icon("swap", 30, "ic mid")}{cash(usd(CALL_K * 100), "after")}</div>
<p class="sw-k">Sold at ${CALL_K:g}. <span class="pos">+{usd(CALL_PREM)} kept.</span></p></div>
<div class="sw-row"><h2>Cash-secured put</h2>
<div class="flow-row big">{cash(usd(PUT_K * 100), "before")}{icon("swap", 30, "ic mid")}{shares("100 AAPL", "after")}</div>
<p class="sw-k">Bought at ${PUT_K:g}. <span class="pos">+{usd(PUT_PREM)} kept.</span></p></div>
</div>
<ol class="when">
<li>{icon("clock", 26)}<b>Jan 15, 4 PM</b><span>Market closes</span></li>
<li>{icon("bolt", 26)}<b>$0.01 past the strike</b><span>Exercised automatically</span></li>
<li>{icon("swap", 26)}<b>Next business day</b><span>Swap shows in your account</span></li>
</ol>
<p class="rule">{icon("alert", 18, "ic warn")}Don't want it? <b>Buy To Close</b> before 4 PM on expiration day.</p>
""", "even"))

# 6 risk
def risk(shape, name, gain, loss, badge, bad):
    from build_guide import mini
    tone = " bad" if bad else ""
    return f"""<div class="rk{tone}"><div class="rk-h">{icon("x" if bad else "check", 20)}<h2>{name}</h2></div>
{mini(shape, "q" + shape)}
<dl><div><dt>Best</dt><dd class="pos">{gain}</dd></div><div><dt>Worst</dt><dd class="neg">{loss}</dd></div></dl>
<p class="badge">{badge}</p></div>"""


P.append(page(6, f"""
<h1>Stay covered</h1>
<p class="say">Same AAPL, same date. Two to start with. Two to skip.</p>
<div class="risk">
{risk("cc", "Covered call", usd(cc(999), sign=True), usd(cc(0)), "Tier 1. IRA ok.", False)}
{risk("csp", "Cash-secured put", usd(PUT_PREM, sign=True), usd(csp(0)), "Tier 1. IRA ok.", False)}
{risk("nc", "Naked call", usd(CALL_PREM, sign=True), "No limit", "Tier 3. Never in an IRA.", True)}
{risk("np", "Naked put", usd(PUT_PREM, sign=True), usd(csp(0)), "Tier 3. Borrowed money.", True)}
</div>
<p class="foot-note">Worst cases assume AAPL goes to $0. A covered call loses the same as owning the shares, minus the premium.</p>
"""))

# 7 fidelity
ASK = row("calls", CALL_K)[2]
MID = round((CALL_BID + ASK) / 2, 2)
STEPS = [
    ("file", "Get options approval", "Account Features, Options, Tier 1"),
    ("list", "Open the option chain", "Trade, Options, AAPL"),
    ("target", "Pick date and strike", f"Jan 15, ${CALL_K:g} call"),
    ("tag", "Sell To Open, quantity 1", "1 contract = 100 shares"),
    ("sliders", "Limit price, mid of bid and ask", f"{CALL_BID:.2f} to {ASK:.2f}: enter {MID:.2f}"),
    ("eye", "Preview, then Place", "$0.65 fee per contract"),
]
steps = "".join(f'<li><span class="st-n">{i}</span>{icon(ic, 26)}<b>{t}</b><span>{s}</span></li>' for i, (ic, t, s) in enumerate(STEPS, 1))
P.append(page(7, f"""
<h1>On Fidelity, in 6 steps</h1>
<p class="say">Web or app, same order.</p>
<ol class="steps6">{steps}</ol>
<div class="order-back"><h2>Read it back before you tap Place</h2>
<p class="order"><span>Sell To Open</span><span>1</span><span>AAPL</span><span>Jan 15 2027</span><span>${CALL_K:g} call</span><span>{MID:.2f} limit</span></p>
<p class="order-k"><span>starts the trade</span><span>100 shares</span><span>the stock</span><span>the date</span><span>your promise</span><span>{usd(MID * 100)} or better</span></p></div>
<div class="thumbs">
<div><b>~25%</b><span>chance of assignment</span></div>
<div><b>30-45</b><span>days out</span></div>
<div><b>50%</b><span>buy back when half earned</span></div>
<div class="no"><b>Never</b><span>a market order</span></div>
</div>
<div class="cta">{rosette(48)}<div><p>Practice on real prices, free</p><p class="url">{SITE}</p></div></div>
""", "even"))

if __name__ == "__main__":
    css = (HERE / "quick.css").read_text()
    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Selling options in pictures</title>
<style>{css}</style></head><body>{DEFS}{''.join(P)}</body></html>"""
    (HERE / "quick.html").write_text(html)
    print("wrote", HERE / "quick.html", len(html))
