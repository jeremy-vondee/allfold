#!/usr/bin/env python3
"""Allfold mark — a folded banknote that reads as an "A".

Hand-built vector geometry: no AI, no dice-roll. Each facet is a plane of the
same folded note, so the mark reads as paper rather than as three flat bars.

Run:  python3 make_logo.py   -> writes ../out/*.svg
"""

import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "out"))

# ---- brand (mirrors app/src/ui/theme.ts) -----------------------------------
LIT = "#6a97ff"      # a face catching the light
MID = "#2f6bff"      # the brand accent
SHADOW = "#1e4fd6"   # a face turning away
DEEP = "#163a9e"     # the deepest crease
CREASE = "#a9c2ff"   # the fold line itself
INK = "#0b0e14"


def seg_poly(p0, p1, half_w, flat_y=None):
    """A butt-capped band around segment p0->p1, half_w wide either side."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    L = math.hypot(dx, dy)
    nx, ny = -dy / L * half_w, dx / L * half_w
    pts = [
        (p0[0] + nx, p0[1] + ny),
        (p1[0] + nx, p1[1] + ny),
        (p1[0] - nx, p1[1] - ny),
        (p0[0] - nx, p0[1] - ny),
    ]
    if flat_y is not None:
        pts = [(x, min(y, flat_y)) for x, y in pts]
    return pts


def pts_str(pts):
    return " ".join(f"{x:.2f},{y:.2f}" for x, y in pts)


def poly(pts, fill, opacity=None, extra=""):
    o = f' fill-opacity="{opacity}"' if opacity is not None else ""
    return f'  <polygon points="{pts_str(pts)}" fill="{fill}"{o}{extra}/>'


def line(p0, p1, stroke, width, opacity=None, cap="round"):
    o = f' stroke-opacity="{opacity}"' if opacity is not None else ""
    return (
        f'  <line x1="{p0[0]:.2f}" y1="{p0[1]:.2f}" x2="{p1[0]:.2f}" y2="{p1[1]:.2f}" '
        f'stroke="{stroke}" stroke-width="{width}" stroke-linecap="{cap}"{o}/>'
    )


def svg_open(size=512, bg=None):
    head = f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 512 512">\n'
    if bg:
        head += f'  <rect width="512" height="512" fill="{bg}"/>\n'
    return head


def build_mark(shades=(LIT, MID, SHADOW, DEEP), crease=CREASE, crease_op=0.55):
    """The chevron: two legs meeting at a folded apex, plus a folded flap."""
    apex = (256.0, 88.0)
    lf = (112.0, 420.0)     # left foot, centre line
    rf = (400.0, 420.0)     # right foot, centre line
    hw = 44.0

    left = seg_poly(apex, lf, hw, flat_y=420.0)
    right = seg_poly(apex, rf, hw, flat_y=420.0)

    # apex fold: the quad the two legs' top edges sweep out
    apex_pts = [
        (apex[0] - hw * 0.92, apex[1] - hw * 0.40),
        (apex[0] + hw * 0.92, apex[1] - hw * 0.40),
        (apex[0] + hw * 0.92, apex[1] + hw * 0.40),
        (apex[0] - hw * 0.92, apex[1] + hw * 0.40),
    ]

    # crossbar: a flap folded across the legs
    bar_y0, bar_y1 = 292.0, 348.0
    bar = [(103.0, bar_y0), (409.0, bar_y0), (409.0, bar_y1), (103.0, bar_y1)]

    out = []
    out.append(poly(left, shades[1]))
    out.append(poly(right, shades[2]))
    out.append(poly(apex_pts, shades[0]))
    out.append(poly(bar, shades[3] if len(shades) > 3 else shades[2]))
    # the fold lines — what makes it read as paper
    out.append(line((apex[0] - hw * 0.92, apex[1]), (apex[0] + hw * 0.92, apex[1]), crease, 3, crease_op))
    out.append(line((103.0, bar_y0), (409.0, bar_y0), crease, 3, crease_op))
    out.append(line((256.0, bar_y0), (256.0, bar_y1), crease, 2.5, crease_op * 0.7))
    return "\n".join(out)


def make_mark_plain():
    return svg_open() + build_mark() + "\n</svg>\n"


# --- Variant 2: "Origami" ----------------------------------------------------
# A solid A whose counter is a real hole (evenodd), so it sits on any
# background, with the two halves shaded as if the paper is folded down
# the spine. The fold line down the middle is the brand's whole idea.

def make_origami(bg=None, body=MID, lit=LIT, shade=SHADOW, crease=CREASE,
                 crease_op=0.5, outline=None):
    apex = (256.0, 96.0)
    lf, rf = (120.0, 424.0), (392.0, 424.0)
    # counter (the triangular hole)
    ca, cl, cr = (256.0, 196.0), (186.0, 300.0), (326.0, 300.0)
    # crossbar sits just under the counter, following the outer edges
    bar_y0, bar_y1 = 300.0, 344.0

    def edge_x(y, left):
        t = (y - apex[1]) / (lf[1] - apex[1])
        return apex[0] + ((lf[0] if left else rf[0]) - apex[0]) * t

    s = svg_open(bg=bg)
    stroke = f' stroke="{outline}" stroke-width="4"' if outline else ""
    # whole A as one evenodd path so the counter is transparent
    d = (
        f'M {apex[0]:.1f} {apex[1]:.1f} L {rf[0]:.1f} {rf[1]:.1f} '
        f'L {lf[0]:.1f} {lf[1]:.1f} Z '
        f'M {ca[0]:.1f} {ca[1]:.1f} L {cr[0]:.1f} {cr[1]:.1f} '
        f'L {cl[0]:.1f} {cl[1]:.1f} Z'
    )
    s += f'  <path d="{d}" fill-rule="evenodd" fill="{body}"{stroke}/>\n'
    # the two halves, to read as folded paper
    s += poly([apex, (256.0, 424.0), lf], lit, 0.34)
    s += poly([apex, (256.0, 424.0), rf], shade, 0.34)
    # crossbar
    bar = [
        (edge_x(bar_y0, True), bar_y0), (edge_x(bar_y0, False), bar_y0),
        (edge_x(bar_y1, False), bar_y1), (edge_x(bar_y1, True), bar_y1),
    ]
    s += poly(bar, body, 0.0)
    s += line((edge_x(bar_y0, True), bar_y0), (edge_x(bar_y0, False), bar_y0), crease, 3, crease_op)
    # the spine crease
    s += line((apex[0], apex[1] + 8), (apex[0], 416.0), crease, 3, crease_op)
    s += "</svg>\n"
    return s


# --- Variant 3: "Note" ------------------------------------------------------
# A banknote folded into a peak — the fold line is the A's crossbar.

def make_note(bg=None, left_fill=MID, right_fill=SHADOW, corner_fill=LIT,
              crease=CREASE, crease_op=0.6):
    s = svg_open(bg=bg)
    left = [(88.0, 392.0), (256.0, 128.0), (256.0, 392.0)]
    right = [(256.0, 128.0), (424.0, 392.0), (256.0, 392.0)]
    s += poly(left, left_fill)
    s += poly(right, right_fill)
    # folded-over top corner: the note's corner turned down over the peak
    corner = [(256.0, 128.0), (200.0, 216.0), (312.0, 216.0)]
    s += poly(corner, corner_fill, 0.85)
    s += line((200.0, 216.0), (312.0, 216.0), crease, 3, crease_op)
    # the crease that reads as the A's crossbar
    s += line((130.0, 300.0), (382.0, 300.0), crease, 3.5, crease_op + 0.05)
    s += line((256.0, 128.0), (256.0, 392.0), crease, 3, max(0.0, crease_op - 0.15))
    s += "</svg>\n"
    return s


def make_mark_icon():
    """Rounded-square app icon: white mark on the brand gradient."""
    s = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">\n'
        f'  <defs>\n'
        f'    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">\n'
        f'      <stop offset="0" stop-color="#2f6bff"/>\n'
        f'      <stop offset="1" stop-color="#7b5cff"/>\n'
        f'    </linearGradient>\n'
        f'  </defs>\n'
        f'  <rect width="512" height="512" rx="112" fill="url(#g)"/>\n'
    )
    inner = build_mark(
        shades=("#ffffff", "#eaf0ff", "#c9d9ff", "#dbe6ff"),
        crease="#7b9cff",
        crease_op=0.9,
    )
    # shrink the mark into the icon's safe area
    s += f'  <g transform="translate(256,256) scale(0.72) translate(-256,-256)">\n'
    s += "\n".join("  " + ln for ln in inner.splitlines()) + "\n"
    s += "  </g>\n</svg>\n"
    return s


def make_mark_coin():
    """Variant: the same folded note, with a coin set into the crossbar."""
    s = svg_open() + build_mark() + "\n"
    s += f'  <circle cx="256" cy="320" r="30" fill="{LIT}" stroke="{DEEP}" stroke-width="3"/>\n'
    s += f'  <circle cx="256" cy="320" r="18" fill="none" stroke="{DEEP}" stroke-width="3" stroke-opacity="0.55"/>\n'
    s += "</svg>\n"
    return s


def ribbon_group(shades=(LIT, MID, SHADOW, DEEP), crease=CREASE, crease_op=0.55,
                 scale=1.0, dx=0.0, dy=0.0):
    inner = build_mark(shades=shades, crease=crease, crease_op=crease_op)
    return (
        f'<g transform="translate({256 + dx},{256 + dy}) scale({scale}) translate(-256,-256)">\n'
        + "\n".join("  " + ln for ln in inner.splitlines())
        + "\n</g>\n"
    )


def make_app_icon(size=1024, mark_scale=0.60):
    """Full-bleed square icon. The OS applies the rounded mask, so do not
    round the corners here — a pre-rounded icon gets double-masked on iOS."""
    s = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 512 512">\n'
        f'  <defs>\n'
        f'    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">\n'
        f'      <stop offset="0" stop-color="#3a76ff"/>\n'
        f'      <stop offset="1" stop-color="#16309c"/>\n'
        f'    </linearGradient>\n'
        f'  </defs>\n'
        f'  <rect width="512" height="512" fill="url(#bg)"/>\n'
    )
    s += ribbon_group(shades=("#ffffff", "#eef3ff", "#c2d4ff", "#d6e2ff"),
                      crease="#8fb0ff", crease_op=0.85, scale=mark_scale)
    s += "</svg>\n"
    return s


def make_adaptive_foreground(size=1024, mark_scale=0.44):
    """Android adaptive-icon foreground: transparent, mark inside the safe
    circle. Android crops the outer third, so the mark must be smaller."""
    s = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 512 512">\n'
    )
    s += ribbon_group(shades=("#ffffff", "#eef3ff", "#c2d4ff", "#d6e2ff"),
                      crease="#8fb0ff", crease_op=0.85, scale=mark_scale)
    s += "</svg>\n"
    return s


def make_adaptive_background(size=1024):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 512 512">\n'
        f'  <defs>\n'
        f'    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">\n'
        f'      <stop offset="0" stop-color="#3a76ff"/>\n'
        f'      <stop offset="1" stop-color="#16309c"/>\n'
        f'    </linearGradient>\n'
        f'  </defs>\n'
        f'  <rect width="512" height="512" fill="url(#bg)"/>\n</svg>\n'
    )


def main():
    os.makedirs(OUT, exist_ok=True)
    files = {
        # concept 1 — ribbon (the chosen mark)
        "mark.svg": make_mark_plain(),
        "coin.svg": make_mark_coin(),
        "icon.svg": make_mark_icon(),
        # concept 2 — origami
        "origami.svg": make_origami(),
        "origami-icon.svg": make_origami(bg="#2f6bff", body="#ffffff",
                                         lit="#ffffff", shade="#c9d9ff",
                                         crease="#7b9cff", crease_op=0.9),
        # concept 3 — note
        "note.svg": make_note(),
        "note-icon.svg": make_note(bg="#2f6bff", left_fill="#ffffff",
                                   right_fill="#c9d9ff", corner_fill="#eaf0ff",
                                   crease="#7b9cff", crease_op=0.9),
        # production assets (ribbon)
        "app-icon.svg": make_app_icon(),
        "adaptive-foreground.svg": make_adaptive_foreground(),
        "adaptive-background.svg": make_adaptive_background(),
    }
    for name, content in files.items():
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
            f.write(content)
        print("wrote", os.path.join(OUT, name))


if __name__ == "__main__":
    main()
