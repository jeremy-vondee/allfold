#!/usr/bin/env python3
"""Ten vector mockups of the Badges & streaks page, 390 x 844 each.

The PNGs beside them are screenshots of `badges-variants.html`; these are the
same layouts as plain SVG, so a design can be handed to anyone as one file with
no fonts to install beyond a system stack and no raster steps.

Run from `app/`:  python3 mockups/make-badges-svg.py
Writes `mockups/svg/v01.svg` … `v10.svg`.
"""

import os

W, H = 390, 844
BG = '#0b0e14'
SURF = '#141922'
S2 = '#1a212c'
S3 = '#222b38'
TEXT = '#e9eef7'
T2 = '#a7b1c2'
T3 = '#7b8698'
ACCENT = '#5b8cff'
SOFT = '#1b2942'
POS = '#3ddc97'
BORDER = '#232c3a'
FONT = "font-family='-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif'"

out = []


def add(s):
    out.append(s)


def rect(x, y, w, h, fill, rx=0, stroke=None, sw=1, dash=None, op=None):
    extra = ''
    if stroke:
        extra += f" stroke='{stroke}' stroke-width='{sw}'"
    if dash:
        extra += f" stroke-dasharray='{dash}'"
    if op is not None:
        extra += f" opacity='{op}'"
    add(f"<rect x='{x}' y='{y}' width='{w}' height='{h}' rx='{rx}' fill='{fill}'{extra}/>")


def text(x, y, s, size=12, fill=TEXT, weight='400', anchor='start', spacing=None, op=None):
    extra = f" letter-spacing='{spacing}'" if spacing else ''
    if op is not None:
        extra += f" opacity='{op}'"
    s = s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    add(f"<text x='{x}' y='{y}' font-size='{size}' fill='{fill}' font-weight='{weight}' "
        f"text-anchor='{anchor}'{extra} {FONT}>{s}</text>")


def card(x, y, w, h, fill=SURF, rx=18, stroke=BORDER, dash=None):
    rect(x, y, w, h, fill, rx, stroke, 1, dash)


def bar(x, y, w, h=5, pct=0, color=ACCENT):
    rect(x, y, w, h, S3, h / 2)
    if pct > 0:
        rect(x, y, max(2, w * pct), h, color, h / 2)


def label(x, y, s, fill=T3):
    text(x, y, s.upper(), 9, fill, '700', spacing='1.1')


def chrome(title):
    """App bar and tab bar, identical in all ten."""
    rect(0, 0, W, H, BG)
    rect(18, 16, 36, 36, SURF, 18)
    text(36, 40, '‹', 15, T2, anchor='middle')
    text(64, 41, title, 20, TEXT, '700')
    rect(336, 16, 36, 36, SURF, 18)
    text(354, 40, '◉', 12, T2, anchor='middle')


def tabs():
    rect(0, 782, W, 62, SURF)
    rect(0, 782, W, 1, BORDER)
    items = [('▭', 'Wallets'), ('↗', 'Invest'), ('◎', 'Budgets'), ('☀', 'Insight'), ('⊞', 'More')]
    for i, (glyph, name) in enumerate(items):
        x = 39 + i * 78
        on = name == 'More'
        text(x, 810, glyph, 14, ACCENT if on else T2, anchor='middle')
        text(x, 828, name, 8, ACCENT if on else T3, anchor='middle')


def fab():
    add("<circle cx='348' cy='744' r='26' fill='#2f6bff'/>")
    text(348, 753, '+', 24, '#ffffff', '400', 'middle')


def page(title, body):
    chrome(title)
    body()
    tabs()
    fab()


# ---------------------------------------------------------------- 01 ring grid
def v01():
    card(18, 66, 354, 200, SOFT, 20, '#22375c')
    label(32, 90, 'Current streak', ACCENT)
    text(32, 132, '0', 50, TEXT, '700')
    text(94, 130, 'day tracking streak', 13, TEXT, '700')
    text(32, 150, 'Longest run: 15 days', 11, T2)
    for i in range(10):
        on = i == 1
        rect(32 + i * 32.4, 166, 27, 7, ACCENT if on else S3, 3)
    text(32, 190, '10 days', 9, T3)
    text(342, 190, 'Today', 9, T3, anchor='end')
    rect(32, 202, 326, 42, '#2f6bff', 12)
    text(195, 228, 'Log today to make it 1', 13, '#ffffff', '700', 'middle')

    for i, (big, unit, name, sub) in enumerate([
        ('0', 'days', 'Streak', 'Days in a row'),
        ('14', 'days', 'No-spend', 'Nothing spent'),
        ('0', 'mo', 'Saving', 'Add to a goal'),
    ]):
        x = 18 + i * 121
        card(x, 278, 112, 84)
        text(x + 12, 306, big, 23, TEXT, '700')
        text(x + 12 + 15 * len(big), 306, unit, 10, T3)
        text(x + 12, 326, name, 12, TEXT, '700')
        text(x + 12, 342, sub, 9, T3)

    card(18, 374, 354, 74)
    text(32, 398, 'Next up · Category Captain', 14, TEXT, '700')
    text(342, 398, '4/5', 10, T3, anchor='end')
    text(32, 414, 'Five categories with a cap', 11, T2)
    bar(32, 428, 326, 5, 0.8)

    text(18, 476, 'Tracking', 14, TEXT, '700')
    text(372, 476, '2/5', 10, T3, anchor='end')

    card(18, 490, 172, 132, SURF, 18, POS)
    rect(30, 502, 42, 42, SOFT, 21)
    text(51, 529, '1', 17, ACCENT, '700', 'middle')
    text(30, 562, 'First Step', 14, TEXT, '700')
    text(30, 578, 'Log your first entry', 11, T2)
    bar(30, 590, 148, 5, 1, POS)
    text(30, 610, '1/1', 10, POS, '700')

    card(200, 490, 172, 132)
    rect(212, 502, 42, 42, S2, 21)
    text(233, 529, '7', 17, T3, '700', 'middle')
    text(212, 562, '7-Day Tracker', 14, T2, '700')
    text(212, 578, 'Log seven days straight', 11, T2)
    bar(212, 590, 148, 5, 0)
    text(212, 610, '0/7', 10, T3, '700')


# --------------------------------------------------------- 02 full-width rows
def v02():
    card(18, 66, 354, 96)
    add("<circle cx='66' cy='114' r='38' fill='none' stroke='" + S3 + "' stroke-width='6'/>")
    add(f"<circle cx='66' cy='114' r='38' fill='none' stroke='{ACCENT}' stroke-width='6' "
        "stroke-dasharray='21 238' stroke-linecap='round' transform='rotate(-90 66 114)'/>")
    text(66, 122, '0', 18, TEXT, '700', 'middle')
    label(118, 100, 'Streak')
    text(118, 120, 'Log today to start', 14, TEXT, '700')
    text(118, 138, '2 of 22 earned · best 15 days', 11, T2)

    text(18, 190, 'Tracking', 14, TEXT, '700')
    text(372, 190, '2/5', 10, T3, anchor='end')

    card(18, 204, 354, 300, SURF, 18)
    rows = [('1', 'First Step', 'Log your first entry', None, 'done', POS),
            ('7', '7-Day Tracker', 'Log seven days straight', 0, '0/7', T3),
            ('30', 'Month of Rigour', 'Thirty days without a gap', 0, '0/30', T3),
            ('∞', 'Hundred Days', 'A hundred-day logging run', None, '0/100', T3)]
    y = 232
    for i, (num, name, sub, pct, right, col) in enumerate(rows):
        text(30, y + 6, num, 19, col, '700', 'middle')
        text(64, y, name, 14, TEXT, '700')
        text(64, y + 16, sub, 11, T2)
        if pct is not None:
            bar(64, y + 26, 210, 5, pct)
        text(360, y + 4, right, 10, col, anchor='end')
        if i < len(rows) - 1:
            rect(30, y + 44, 330, 1, BORDER)
        y += 68


# ------------------------------------------------------------ 03 3-up tiles
def v03():
    card(18, 66, 354, 92, S2, 18, S3)
    label(32, 90, 'Earned')
    text(358, 90, '2 / 22', 10, T3, anchor='end')
    rect(32, 104, 96, 5, POS, 3)
    rect(134, 104, 96, 5, POS, 3)
    rect(236, 104, 122, 5, S3, 3)
    text(32, 132, 'Best streak 15 days · next: Category Captain 4/5', 11, T2)

    text(18, 186, 'Tracking', 14, TEXT, '700')
    text(372, 186, '2/5', 10, T3, anchor='end')

    tiles = [('1', 'First Step', '1/1', True, POS), ('7', '7-Day', '0/7', False, T3),
             ('30', 'Rigour', '0/30', False, T3), ('∞', 'Hundred', '0/100', False, T3),
             ('C', 'Century', '100/100', True, POS), ('★', 'Fund', '0/500', False, T3)]
    for i, (glyph, name, pc, earned, col) in enumerate(tiles):
        x = 18 + (i % 3) * 120
        y = 200 + (i // 3) * 112
        card(x, y, 114, 102, SURF, 16, POS if earned else BORDER, None if earned else '3 3')
        text(x + 57, y + 40, glyph, 21, col, '700', 'middle')
        text(x + 57, y + 62, name, 10, TEXT if earned else T2, '700', 'middle')
        text(x + 57, y + 78, pc, 9, col, anchor='middle')

    text(18, 448, 'Saving', 14, TEXT, '700')
    text(372, 448, '3/6', 10, T3, anchor='end')
    for i, (glyph, name, pc) in enumerate([('N', 'Nest', '0/5k'), ('G', 'Crusher', '1/1'), ('W', 'Crown', '0/2')]):
        x = 18 + i * 120
        card(x, 462, 114, 102, SURF, 16)
        text(x + 57, 502, glyph, 21, T3, '700', 'middle')
        text(x + 57, 524, name, 10, T2, '700', 'middle')
        text(x + 57, 540, pc, 9, T3, anchor='middle')


# --------------------------------------------------------- 04 hero + closest
def v04():
    add("<defs><linearGradient id='g4' x1='0' y1='0' x2='0.4' y2='1'>"
        "<stop offset='0' stop-color='#14472f'/><stop offset='1' stop-color='#0f2e21'/></linearGradient></defs>")
    rect(18, 66, 354, 168, 'url(#g4)', 20, '#1d4b36')
    label(34, 92, 'Tracking streak', '#6ee7a8')
    text(34, 146, '0', 62, TEXT, '700')
    text(86, 144, 'days', 14, '#c7f5dd', '700')
    for i in range(10):
        on = i in (1, 9)
        rect(34 + i * 32.4, 160, 27, 7, POS if on else '#1f3a2c', 3)
    text(34, 194, 'Best 15', 9, '#7fae95')
    text(356, 194, 'Today', 9, '#7fae95', anchor='end')
    rect(18, 246, 354, 42, '#2f6bff', 12)
    text(195, 272, 'Log today to make it 1', 13, '#ffffff', '700', 'middle')

    text(18, 320, 'Closest', 14, TEXT, '700')
    text(372, 320, '4 near the line', 10, T3, anchor='end')
    for i, (glyph, name, pc) in enumerate([('K', 'Captain', '4/5'), ('7', 'Tracker', '0/7'), ('H', 'Habit', '1/3')]):
        x = 18 + i * 114
        card(x, 334, 104, 96, SURF, 16)
        text(x + 52, 372, glyph, 20, T3, '700', 'middle')
        text(x + 52, 394, name, 10, T2, '700', 'middle')
        text(x + 52, 410, pc, 9, T3, anchor='middle')

    card(18, 446, 354, 82)
    text(32, 472, 'Saving', 14, TEXT, '700')
    text(358, 472, '3/6', 10, T3, anchor='end')
    text(32, 490, 'Earned by money that stayed put.', 11, T2)
    bar(32, 504, 326, 5, 0.5)


# ------------------------------------------------------------ 05 heatmap
def v05():
    card(18, 66, 354, 246)
    label(32, 90, 'November 2026')
    text(358, 90, '18 days logged', 10, POS, anchor='end')
    levels = [0, 0, 0, 0, 0, 0, 2, 2, 3, 1, 3, 1, 2, 0,
              3, 3, 1, 2, 3, 1, 2, 3, 2, 1, 3, 3, 0, 0,
              0, 1, 2, 3, 0, 0, 0]
    colours = {0: S2, 1: '#1d3557', 2: '#2b5fa8', 3: ACCENT}
    for i, lv in enumerate(levels):
        x = 32 + (i % 7) * 47
        y = 104 + (i // 7) * 47
        rect(x, y, 41, 41, colours[lv], 6)
    text(32, 300, 'Less', 9, T3)
    text(358, 300, 'More', 9, T3, anchor='end')

    for i, (big, name) in enumerate([('0', 'current'), ('15', 'best'), ('18', 'this month')]):
        x = 18 + i * 121
        card(x, 324, 112, 66)
        text(x + 12, 352, big, 20, TEXT, '700')
        text(x + 12, 372, name, 9, T3)

    card(18, 402, 354, 140)
    text(32, 426, 'Tracking', 14, TEXT, '700')
    text(358, 426, '2/5', 10, T3, anchor='end')
    for i, (num, name, right, col) in enumerate([('1', 'First Step', 'done', POS), ('7', '7-Day Tracker', '0/7', T3)]):
        y = 456 + i * 40
        text(40, y, num, 17, col, '700', 'middle')
        text(64, y + 5, name, 13, TEXT, '700')
        text(358, y + 4, right, 10, col, anchor='end')
        if i == 0:
            rect(32, y + 20, 326, 1, BORDER)


# -------------------------------------------------------- 06 next-up ring
def v06():
    card(18, 66, 354, 214)
    label(195, 92, 'Next up', T3)
    add("<circle cx='195' cy='160' r='48' fill='none' stroke='" + S3 + "' stroke-width='9'/>")
    add(f"<circle cx='195' cy='160' r='48' fill='none' stroke='{ACCENT}' stroke-width='9' "
        "stroke-dasharray='223 302' stroke-linecap='round' transform='rotate(-90 195 160)'/>")
    text(195, 168, '4/5', 20, TEXT, '700', 'middle')
    text(195, 232, 'Category Captain', 16, TEXT, '700', 'middle')
    text(195, 252, 'Five categories with a cap — one to go', 11, T2, anchor='middle')

    text(18, 306, 'All badges', 14, TEXT, '700')
    text(372, 306, '2 of 22', 10, T3, anchor='end')
    card(18, 320, 354, 232)
    rows = [('✓', 'First Step', '100%', POS), ('7', '7-Day Tracker', '0%', T3),
            ('30', 'Month of Rigour', '0%', T3), ('∞', 'Hundred Days', '0%', T3),
            ('C', 'Century Club', '100%', POS)]
    for i, (num, name, right, col) in enumerate(rows):
        y = 352 + i * 42
        text(40, y, num, 15, col, '700', 'middle')
        text(64, y + 5, name, 13, TEXT, '700')
        text(358, y + 4, right, 10, col, anchor='end')
        if i < len(rows) - 1:
            rect(32, y + 20, 326, 1, BORDER)


# ------------------------------------------------------- 07 one per card
def v07():
    text(18, 92, '2 of 22 earned', 10, T3)
    text(372, 92, 'Swipe →', 10, T3, anchor='end')
    card(18, 104, 354, 356, SURF, 20)
    rect(163, 168, 64, 64, SOFT, 32)
    text(195, 208, '1', 26, ACCENT, '700', 'middle')
    text(195, 274, 'First Step', 18, TEXT, '700', 'middle')
    text(195, 296, 'Log your first entry', 11, T2, anchor='middle')
    bar(95, 330, 200, 5, 1, POS)
    text(195, 356, 'Earned · 4 Dec 2026', 10, POS, anchor='middle')
    for i in range(5):
        rect(175 + i * 10, 476, 14 if i == 0 else 5, 5, ACCENT if i == 0 else S3, 3)
    card(18, 496, 354, 76)
    text(32, 522, 'Up next', 14, TEXT, '700')
    text(358, 522, '4/5', 10, T3, anchor='end')
    text(32, 542, 'Category Captain — five categories with a cap', 11, T2)


# --------------------------------------------------------- 08 trophy shelf
def v08():
    label(18, 92, 'Earned · 2 of 22')
    rect(18, 104, 354, 66, S2, 14)
    for i, glyph in enumerate(['1', 'C']):
        add(f"<circle cx='{47 + i * 54}' cy='137' r='23' fill='{SOFT}'/>")
        text(47 + i * 54, 144, glyph, 16, ACCENT, '700', 'middle')
    for i in range(3):
        add(f"<circle cx='{155 + i * 54}' cy='137' r='23' fill='none' stroke='{S3}' stroke-dasharray='3 3'/>")
        text(155 + i * 54, 143, '+', 14, S3, '700', 'middle')

    card(18, 186, 354, 72)
    text(32, 210, 'Tracking', 14, TEXT, '700')
    text(358, 210, '2/5', 10, T3, anchor='end')
    text(32, 230, 'Earned by showing up and logging it.', 11, T2)

    items = [('7', '7-Day Tracker', '0/7'), ('30', 'Month of Rigour', '0/30'),
             ('∞', 'Hundred Days', '0/100'), ('★', 'Fund Starter', '0/500')]
    for i, (glyph, name, pc) in enumerate(items):
        x = 18 + (i % 2) * 182
        y = 272 + (i // 2) * 132
        card(x, y, 172, 120, SURF, 18)
        rect(x + 12, y + 12, 42, 42, S2, 21, op=0.5)
        text(x + 33, y + 39, glyph, 17, T3, '700', 'middle', op=0.5)
        text(x + 12, y + 76, name, 13, T2, '700', op=0.6)
        text(x + 12, y + 94, pc, 10, T3, op=0.6)


# ---------------------------------------------------------- 09 dense index
def v09():
    card(18, 66, 354, 76)
    text(32, 94, '2 of 22 earned', 14, TEXT, '700')
    text(32, 114, 'Best streak 15 · 14 no-spend days', 10, T3)
    text(358, 100, 'Log today ›', 11, ACCENT, '700', anchor='end')

    label(18, 170, 'Tracking · 2/5')
    card(18, 180, 354, 200)
    rows = [('✓', 'First Step', '1/1', POS), ('7', '7-Day Tracker', '0/7', T3),
            ('30', 'Month of Rigour', '0/30', T3), ('∞', 'Hundred Days', '0/100', T3),
            ('✓', 'Century Club', '100/100', POS)]
    for i, (num, name, right, col) in enumerate(rows):
        y = 206 + i * 38
        text(40, y, num, 12, col, '700', 'middle')
        text(64, y + 4, name, 12, TEXT)
        text(358, y + 4, right, 10, col, anchor='end')
        if i < len(rows) - 1:
            rect(32, y + 16, 326, 1, BORDER)

    label(18, 408, 'Saving · 3/6')
    card(18, 418, 354, 130)
    rows = [('✓', 'Fund Starter', '£642', POS), ('N', 'Nest Builder', '£642/5k', T3),
            ('✓', 'Goal Crusher', '1/1', POS)]
    for i, (num, name, right, col) in enumerate(rows):
        y = 444 + i * 38
        text(40, y, num, 12, col, '700', 'middle')
        text(64, y + 4, name, 12, TEXT)
        text(358, y + 4, right, 10, col, anchor='end')
        if i < len(rows) - 1:
            rect(32, y + 16, 326, 1, BORDER)


# ------------------------------------------------------------ 10 dashboard
def v10():
    quads = [('Streak', '0', ' days'), ('Best', '15', ' days'), ('Earned', '2', '/22'), ('No-spend', '14', ' days')]
    for i, (name, big, unit) in enumerate(quads):
        x = 18 + (i % 2) * 182
        y = 66 + (i // 2) * 84
        card(x, y, 172, 74)
        text(x + 14, y + 24, name, 9, T3)
        text(x + 14, y + 54, big, 27, TEXT, '700')
        text(x + 16 + 15 * len(big), y + 54, unit, 10, T3)

    text(18, 252, 'Closest three', 14, TEXT, '700')
    text(372, 252, 'Saving 3/6', 10, T3, anchor='end')

    items = [('K', 'Captain', '4/5', 0.8, '5'), ('H', 'Saving Habit', '1/3', 0.33, '3'),
             ('7', '7-Day', '0/7', 0, '7'), ('30', 'Rigour', '0/30', 0, '30')]
    for i, (glyph, name, pc, pct, ghost) in enumerate(items):
        x = 18 + (i % 2) * 182
        y = 266 + (i // 2) * 150
        card(x, y, 172, 138)
        text(x + 118, y + 122, ghost, 74, S2, '700', 'middle')
        rect(x + 12, y + 12, 42, 42, S2, 21)
        text(x + 33, y + 39, glyph, 17, T3, '700', 'middle')
        text(x + 12, y + 76, name, 13, TEXT, '700')
        bar(x + 12, y + 90, 148, 5, pct)
        text(x + 12, y + 110, pc, 10, T3, '700')


VARIANTS = [
    ('v01', 'Badges & streaks', v01),
    ('v02', 'Badges', v02),
    ('v03', 'Badges', v03),
    ('v04', 'Streaks', v04),
    ('v05', 'Your year', v05),
    ('v06', 'Badges', v06),
    ('v07', 'Badges', v07),
    ('v08', 'Trophy shelf', v08),
    ('v09', 'Badges', v09),
    ('v10', 'Your record', v10),
]

NAMES = {
    'v01': 'Ring grid',
    'v02': 'Full-width rows',
    'v03': '3-up tiles',
    'v04': 'Hero + closest rail',
    'v05': 'Calendar heatmap',
    'v06': 'Next-up ring',
    'v07': 'One badge per card',
    'v08': 'Trophy shelf',
    'v09': 'Dense index',
    'v10': 'Dashboard',
}

os.makedirs('mockups/svg', exist_ok=True)
ts = []
for name, title, fn in VARIANTS:
    out.clear()
    page(title, fn)
    safe = title.replace('&', '&amp;')
    doc = (f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' "
           f"viewBox='0 0 {W} {H}' role='img' aria-label='Allfold — {safe}'>\n"
           + '\n'.join(out) + '\n</svg>\n')
    with open(f'mockups/svg/{name}.svg', 'w') as f:
        f.write(doc)
    print(f'mockups/svg/{name}.svg  {len(doc)} bytes')
    # `SvgXml` does not decode XML entities, so the in-app copy carries a bare
    # `&` where the file (which must be valid XML) carries `&amp;`.
    ts.append((name, NAMES[name], doc.replace('&amp;', '&')))

# The app reads the same drawings, so the gallery cannot drift from the files.
with open('src/data/badgeDesigns.ts', 'w') as f:
    f.write('/* GENERATED by mockups/make-badges-svg.py — do not edit by hand.\n'
            '\n'
            '   Ten layouts of the Badges screen as inline SVG, so the design gallery\n'
            '   ships them without a single image asset: `SvgXml` draws the string and\n'
            '   the whole set is ~90 KB of text. Re-run the generator to change one. */\n'
            '\n'
            'export type BadgeDesign = {\n'
            '  /** The number in the file name — the label the owner uses. */\n'
            '  id: string;\n'
            '  name: string;\n'
            '  svg: string;\n'
            '};\n'
            '\n'
            'export const BADGE_DESIGNS: readonly BadgeDesign[] = [\n')
    for name, label, doc in ts:
        f.write(f"  {{ id: '{name}', name: '{label}', svg: `{doc}` }},\n")
    f.write('];\n')
print('src/data/badgeDesigns.ts written')
