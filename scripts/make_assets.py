#!/usr/bin/env python3
"""Draws every Coffee pixel-art asset from scratch.  Run: npm run assets  (needs Pillow)."""
import random
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
DISCORD = ROOT / "assets" / "discord"
EMOJI = ROOT / "assets" / "emojis"
BRAND = ROOT / "assets" / "brand"
WEB = ROOT / "dashboard" / "public" / "assets"
for d in (DISCORD, EMOJI, BRAND, WEB):
    d.mkdir(parents=True, exist_ok=True)

P = {
    ".": None,
    "k": "#2b1a12",  # outline
    "d": "#3b2418",  # espresso
    "c": "#7a4a2e",  # coffee
    "m": "#a8683c",  # mocha
    "l": "#d9a874",  # latte
    "y": "#f6e7cb",  # cream
    "w": "#fffaf0",  # milk
    "h": "#eab54d",  # honey
    "o": "#d9773f",  # caramel orange
    "r": "#c4544e",  # berry
    "p": "#e8938c",  # blush
    "g": "#8fa86e",  # sage
    "G": "#5f7a4a",  # leaf
    "b": "#8fb8c9",  # sky
    "n": "#4a5a7a",  # dusk
    "s": "#b9aa97",  # stone
}

def rgb(c, a=255):
    c = P.get(c, c)
    return (int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16), a)

def canvas(w, h, fill=None):
    return Image.new("RGBA", (w, h), rgb(fill) if fill else (0, 0, 0, 0))

def rect(im, x, y, w, h, c):
    if w > 0 and h > 0:
        ImageDraw.Draw(im).rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(c))

def px(im, x, y, c):
    if 0 <= x < im.width and 0 <= y < im.height:
        im.putpixel((x, y), rgb(c))

def outline(im, c="k"):
    out = im.copy()
    for y in range(im.height):
        for x in range(im.width):
            if im.getpixel((x, y))[3]:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < im.width and 0 <= ny < im.height and im.getpixel((nx, ny))[3]:
                    out.putpixel((x, y), rgb(c))
                    break
    return out

def up(im, s):
    return im.resize((im.width * s, im.height * s), Image.NEAREST)

def art(rows):
    h, w = len(rows), max(len(r) for r in rows)
    im = canvas(w + 2, h + 2)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if P.get(ch):
                px(im, x + 1, y + 1, ch)
    return outline(im)

# ── 14x14 icons ───────────────────────────────────────────────────────────────
ICONS = {
    "mug": ["....w..w......", "...w..w.......", "....w..w......", "..............",
            ".yyyyyyyyy....", ".yccccccc y...", ".rrrrrrrrrrrr.", ".rrrrrrrrr..r.",
            ".rrryrryrr..r.", ".rrrrrrrrrrrr.", ".rrrrrrrrr....", "..rrrrrrr.....", "yyyyyyyyyyy...", "..............."],
    "bean": [".....mmmm.....", "...mmmmmmmm...", "..mmmmmmddmm..", ".mmmmmmddmmmm.", ".mmmmmddmmmmm.", ".mmmmddmmmmmm.",
             ".mmmmddmmmmmm.", ".mmmmmddmmmmm.", ".mmmmmddmmmmm.", ".mmmmddmmmmmm.", "..mmddmmmmmm..", "...ddmmmmmm...", ".....mmmm....."],
    "cart": ["..............", "yy............", "..y...........", "..yhhhhhhhhhh.", "..yhhhhhhhhhh.", "...yhhhhhhhh..",
             "...yhhhhhhhh..", "....yyyyyyy...", "....y.........", "....yyyyyyyy..", "..............", "....cc...cc...", "....cc...cc..."],
    "star": ["......hh......", "......hh......", ".....hhhh.....", ".....hwhh.....", "hhhhhwhhhhhhhh", ".hhhwhhhhhhhh.",
             "..hhhhhhhhhh..", "...hhhhhhhh...", "...hhhhhhhh...", "..hhhhhhhhhh..", "..hhhh..hhhh..", ".hhh......hhh.", ".hh........hh."],
    "lock": [".....ssss.....", "....ss..ss....", "...ss....ss...", "...ss....ss...", "...ss....ss...", "..hhhhhhhhhh..",
             "..hhhhhhhhhh..", "..hhhhddhhhh..", "..hhhhddhhhh..", "..hhhhhdhhhh..", "..hhhhhdhhhh..", "..hhhhhhhhhh.."],
    "note": ["..yyyyyyyy....", "..yyyyyyyyy...", "..ymmmmmyyyy..", "..yyyyyyyyyy..", "..ymmmmmmmmy..", "..yyyyyyyyyy..",
             "..ymmmmmmmmy..", "..yyyyyyyyyy..", "..ymmmmmyyyy..", "..yyyyyyyyyy..", "..yyyyyyyyyy..", "..yyyyyyyyyy.."],
    "check": ["..............", "............gg", "...........ggg", "..........ggg.", ".........ggg..", "gg......ggg...",
              "ggg....ggg....", ".ggg..ggg.....", "..gggggg......", "...gggg.......", "....gg........"],
    "cross": ["rr........rr", "rrr......rrr", ".rrr....rrr.", "..rrr..rrr..", "...rrrrrr...", "....rrrr....",
              "....rrrr....", "...rrrrrr...", "..rrr..rrr..", ".rrr....rrr.", "rrr......rrr", "rr........rr"],
    "bell": ["......hh......", "....hhhhhh....", "...hwhhhhhh...", "...hwhhhhhh...", "..hhwhhhhhhh..", "..hhhhhhhhhh..",
             "..hhhhhhhhhh..", "..hhhhhhhhhh..", ".hhhhhhhhhhhh.", "hhhhhhhhhhhhhh", "..............", ".....oooo.....", "......oo......"],
    "help": ["...bbbbbbbb...", "..bbbbbbbbbb..", ".bbbwwwwwwbbb.", ".bbwwbbbbwwbb.", ".bbbbbbbbwwbb.", ".bbbbbbbwwbbb.",
             ".bbbbbwwbbbbb.", ".bbbbbwwbbbbb.", ".bbbbbbbbbbbb.", ".bbbbbwwbbbbb.", "..bbbbwwbbbb..", "...bbbbbbbb..."],
    "shop": ["..cccccccccc..", ".cccccccccccc.", "rryyrryyrryyrr", "rryyrryyrryyrr", ".ry.yr.ry.yr..", ".llllllllllll.",
             ".lbbblllccccl.", ".lbbblllccccl.", ".lbbblllcchcl.", ".llllllllcccl.", ".llllllllcccl.", "ccccccccccccc."],
    "receipt": ["..y.yy.yy.y...", "..yyyyyyyyyy..", "..ymmmmmmyyy..", "..yyyyyyyyyy..", "..ymmmyyymmy..", "..ymmmmyymmy..",
                "..yyyyyyyyyy..", "..yddddddddy..", "..yyyyyyyyyy..", "..yyyyymmmmy..", "..yyyyyyyyyy..", "..y.yy.yy.y..."],
    "gear": [".....ss.......", "..ss.ssss.ss..", "..ssssssssss..", "...ssssssss...", ".ssss....ssss.", "ssss......ssss",
             "ssss......ssss", ".ssss....ssss.", "...ssssssss...", "..ssssssssss..", "..ss.ssss.ss..", ".......ss....."],
    "heart": ["..............", "..rrr....rrr..", ".rpprr..rrrrr.", "rpprrrrrrrrrrr", "rprrrrrrrrrrrr", "rrrrrrrrrrrrrr",
              ".rrrrrrrrrrrr.", "..rrrrrrrrrr..", "...rrrrrrrr...", "....rrrrrr....", ".....rrrr.....", "......rr......"],
    "leaf": ["..........GGG.", "......gggggGG.", "....ggggggGgg.", "...ggggggGggg.", "..ggggggGgggg.", "..gggggGggggg.",
             "..ggggGgggggg.", "..gggGggggg...", "...gGgggg.....", "...G..........", "..G...........", ".G............"],
}

def save_icons():
    for name, rows in ICONS.items():
        im = art([r.replace(" ", ".") for r in rows])
        sq = canvas(18, 18)
        sq.alpha_composite(im.crop((0, 0, min(18, im.width), min(18, im.height))),
                           (max(0, (18 - im.width) // 2), max(0, (18 - im.height) // 2)))
        up(sq, 7).save(EMOJI / f"coffee_{name}.png")      # 126px application emoji
        up(sq, 2).save(WEB / f"icon-{name}.png")

# ── mascot ────────────────────────────────────────────────────────────────────
def mascot(frame=0, mood="happy", steam=True):
    im = canvas(40, 40)
    # saucer
    rect(im, 5, 34, 28, 2, "y"); rect(im, 8, 36, 22, 1, "l")
    # handle
    rect(im, 29, 19, 6, 2, "r"); rect(im, 33, 21, 3, 6, "r"); rect(im, 29, 27, 6, 2, "r")
    # cup
    rect(im, 8, 15, 22, 16, "r"); rect(im, 9, 31, 20, 2, "r"); rect(im, 11, 33, 16, 1, "r")
    rect(im, 10, 18, 2, 10, "p")
    # rim + coffee
    rect(im, 8, 13, 22, 3, "y"); rect(im, 10, 14, 18, 1, "c")
    im = outline(im)
    # face
    if mood == "sleep":
        rect(im, 13, 23, 3, 1, "k"); rect(im, 23, 23, 3, 1, "k"); rect(im, 18, 26, 3, 1, "k")
    else:
        rect(im, 14, 21, 2, 3, "k"); rect(im, 23, 21, 2, 3, "k")
        px(im, 14, 21, "w"); px(im, 23, 21, "w")
        for x, y in ((17, 25), (18, 26), (19, 26), (20, 26), (21, 25)):
            px(im, x, y, "k")
    rect(im, 11, 25, 2, 1, "p"); rect(im, 26, 25, 2, 1, "p")
    if steam:
        wave = [0, 1, 1, 0, -1, -1]
        for base, off in ((14, 0), (19, 3), (24, 1)):
            for y in range(2, 11):
                if (y + frame + off) % 8 < 6:
                    x = base + wave[(y + frame + off) % 6]
                    px(im, x, y, "y"); px(im, x + 1, y, "y")
    return im

def save_gif(frames, path, scale):
    big = [up(f, scale) for f in frames]
    pal = []
    for f in big:
        alpha = f.getchannel("A")
        q = f.convert("RGB").quantize(colors=255, dither=Image.Dither.NONE)
        q.paste(255, mask=alpha.point(lambda a: 255 if a < 128 else 0))
        pal.append(q)
    pal[0].save(path, save_all=True, append_images=pal[1:], duration=170, loop=0, transparency=255, disposal=2)

# ── 5x7 bitmap font ───────────────────────────────────────────────────────────
F = {
 "A": "01110 10001 10001 11111 10001 10001 10001", "B": "11110 10001 11110 10001 10001 10001 11110",
 "C": "01110 10001 10000 10000 10000 10001 01110", "D": "11110 10001 10001 10001 10001 10001 11110",
 "E": "11111 10000 11110 10000 10000 10000 11111", "F": "11111 10000 11110 10000 10000 10000 10000",
 "G": "01110 10001 10000 10111 10001 10001 01111", "H": "10001 10001 11111 10001 10001 10001 10001",
 "I": "11111 00100 00100 00100 00100 00100 11111", "J": "00111 00010 00010 00010 10010 10010 01100",
 "K": "10001 10010 11100 10010 10001 10001 10001", "L": "10000 10000 10000 10000 10000 10000 11111",
 "M": "10001 11011 10101 10101 10001 10001 10001", "N": "10001 11001 10101 10011 10001 10001 10001",
 "O": "01110 10001 10001 10001 10001 10001 01110", "P": "11110 10001 10001 11110 10000 10000 10000",
 "Q": "01110 10001 10001 10001 10101 10010 01101", "R": "11110 10001 10001 11110 10100 10010 10001",
 "S": "01111 10000 10000 01110 00001 00001 11110", "T": "11111 00100 00100 00100 00100 00100 00100",
 "U": "10001 10001 10001 10001 10001 10001 01110", "V": "10001 10001 10001 10001 10001 01010 00100",
 "W": "10001 10001 10001 10101 10101 11011 10001", "X": "10001 01010 00100 00100 01010 10001 10001",
 "Y": "10001 01010 00100 00100 00100 00100 00100", "Z": "11111 00010 00100 01000 10000 10000 11111",
 "!": "00100 00100 00100 00100 00100 00000 00100", "?": "01110 10001 00010 00100 00100 00000 00100",
 " ": "00000 00000 00000 00000 00000 00000 00000",
}

def text_width(s, scale):
    return (len(s) * 6 - 1) * scale

def text(im, s, x, y, c="y", scale=2, shadow="k"):
    for layer, off in ((shadow, scale), (c, 0)):
        cx = x + off
        for ch in s:
            for row, bits in enumerate(F[ch].split()):
                for col, bit in enumerate(bits):
                    if bit == "1":
                        rect(im, cx + col * scale, y + off + row * scale, scale, scale, layer)
            cx += 6 * scale

# ── scenery ───────────────────────────────────────────────────────────────────
def wall(w, h, base="#5a3826", line="#4b2e1f", hi="#66412c", seed=7):
    rnd = random.Random(seed)
    im = canvas(w, h, base)
    for x in range(0, w, 16):
        rect(im, x, 0, 1, h, line); rect(im, x + 1, 0, 1, h, hi)
        for _ in range(h // 12):
            rect(im, x + rnd.randint(3, 13), rnd.randrange(h), 1, rnd.randint(2, 5), line)
    return im

def plant(im, x, y):
    rect(im, x, y, 10, 2, "o"); rect(im, x + 1, y + 2, 8, 6, "o"); rect(im, x + 2, y + 3, 1, 4, "h")
    for dx, dy, c in ((4, -9, "g"), (1, -7, "G"), (7, -6, "g"), (3, -5, "g"), (6, -3, "G"), (0, -3, "g")):
        rect(im, x + dx, y + dy, 3, 3, c)
    rect(im, x + 4, y - 5, 1, 5, "G")

def jar(im, x, y, c):
    rect(im, x + 1, y, 6, 2, "l"); rect(im, x, y + 2, 8, 9, "y"); rect(im, x + 1, y + 5, 6, 5, c)
    rect(im, x + 1, y + 3, 1, 3, "w")

def window(im, x, y, w=34, h=26, night=True):
    rect(im, x - 2, y - 2, w + 4, h + 4, "d"); rect(im, x, y, w, h, "n" if night else "b")
    if night:
        for dx, dy in ((5, 4), (12, 9), (27, 5), (22, 14), (8, 17)):
            px(im, x + dx, y + dy, "w")
        rect(im, x + w - 12, y + 3, 5, 5, "y"); rect(im, x + w - 10, y + 2, 5, 5, "n")
    rect(im, x + w // 2, y, 2, h, "d"); rect(im, x, y + h // 2, w, 2, "d")
    rect(im, x - 4, y + h + 2, w + 8, 3, "m")

def lamp(im, x, h=8):
    rect(im, x + 4, 0, 1, h, "k"); rect(im, x + 2, h, 5, 2, "h"); rect(im, x, h + 2, 9, 3, "h"); rect(im, x + 3, h + 5, 3, 2, "w")

# ── Discord banners (200x60 @3x = 600x180) ────────────────────────────────────
def banner(title, sub, icon, accent="h", seed=1):
    im = wall(200, 60, seed=seed)
    rect(im, 0, 50, 200, 10, "m"); rect(im, 0, 50, 200, 2, "l"); rect(im, 0, 58, 200, 2, "c")
    lamp(im, 6, 5)
    # hanging chalkboard sign
    tw = max(text_width(title, 2), text_width(sub, 1))
    bw = max(tw + 10, 104)
    bx = 105 - bw // 2
    rect(im, bx + 10, 0, 1, 8, "k"); rect(im, bx + bw - 11, 0, 1, 8, "k")
    rect(im, bx - 2, 8, bw + 4, 34, "l"); rect(im, bx - 1, 9, bw + 2, 32, "m"); rect(im, bx + 1, 11, bw - 2, 28, "d")
    text(im, title, bx + (bw - text_width(title, 2)) // 2, 15, accent, 2)
    text(im, sub, bx + (bw - text_width(sub, 1)) // 2, 31, "y", 1)
    m = mascot(0)
    im.alpha_composite(m, (3, 14))
    ic = art([r.replace(" ", ".") for r in ICONS[icon]])
    im.alpha_composite(ic.crop((0, 0, 16, min(ic.height, 16))), (183, 34))
    plant(im, 172, 42)
    return up(im, 3)

def save_banners():
    specs = {
        "welcome": ("COFFEE", "COZY SHOP HELPER", "heart", "h"),
        "shop": ("THE MENU", "FRESHLY STOCKED", "shop", "h"),
        "tickets": ("ORDER HERE", "PRIVATE TICKETS", "cart", "y"),
        "ticket": ("YOUR TABLE", "PULL UP A CHAIR", "mug", "y"),
        "order": ("ORDER SLIP", "CHECK AND CONFIRM", "note", "h"),
        "vouch": ("NEW VOUCH!", "HAPPY CUSTOMER!", "star", "h"),
        "receipt": ("RECEIPT", "SALE LOGGED", "receipt", "y"),
        "restock": ("FRESH BREW!", "BACK IN STOCK", "bell", "g"),
        "stock": ("STOCK NEWS", "SHELVES CHANGED", "leaf", "p"),
    }
    for i, (name, (t, s, ic, accent)) in enumerate(specs.items()):
        banner(t, s, ic, accent, seed=i + 3).save(DISCORD / f"{name}.png", optimize=True)

# ── brand + dashboard art ─────────────────────────────────────────────────────
def avatar():
    im = wall(48, 48, seed=11)
    rect(im, 0, 40, 48, 8, "m"); rect(im, 0, 40, 48, 1, "l")
    im.alpha_composite(mascot(1), (4, 5))
    return im

def scene(w=240, h=56):
    im = wall(w, h, seed=21)
    window(im, 18, 8, 34, 26, night=True)
    window(im, w - 56, 8, 34, 26, night=True)
    for x in (70, 140):
        rect(im, x, 24, 34, 3, "m"); rect(im, x, 27, 34, 1, "d")
    jar(im, 73, 13, "c"); jar(im, 83, 13, "m"); plant(im, 93, 16)
    plant(im, 142, 16); jar(im, 154, 13, "h"); jar(im, 164, 13, "r")
    lamp(im, 60, 4); lamp(im, w - 70, 4)
    rect(im, 0, 45, w, 11, "m"); rect(im, 0, 45, w, 2, "l"); rect(im, 0, 54, w, 2, "c")
    im.alpha_composite(mascot(0), (100, 9))
    return im

def profile_banner():
    im = wall(170, 60, seed=31)
    window(im, 12, 9, 30, 24)
    window(im, 128, 9, 30, 24)
    lamp(im, 50, 4); lamp(im, 111, 4)
    rect(im, 0, 49, 170, 11, "m"); rect(im, 0, 49, 170, 2, "l"); rect(im, 0, 58, 170, 2, "c")
    im.alpha_composite(mascot(0), (66, 13))
    plant(im, 49, 41); jar(im, 108, 38, "h"); jar(im, 118, 38, "r")
    return im

def tile():
    im = canvas(48, 48, "#2c1b13")
    for ox, oy in ((6, 8), (30, 32)):
        rect(im, ox + 1, oy, 4, 7, "#35221a"); rect(im, ox, oy + 1, 6, 5, "#35221a")
        for i, dx in enumerate((3, 3, 2, 2, 2, 3, 3)):
            px(im, ox + dx, oy + i, "#2c1b13")
    return up(im, 3)

def save_brand():
    up(avatar(), 22).crop((16, 16, 1040, 1040)).save(BRAND / "avatar.png", optimize=True)  # 1024x1024
    up(profile_banner(), 4).save(BRAND / "banner.png", optimize=True)                      # 680x240
    save_gif([mascot(f) for f in range(8)], WEB / "mascot.gif", 5)
    up(mascot(0, "sleep", steam=False), 4).save(WEB / "mascot-sleep.png")
    up(scene(), 4).save(WEB / "scene.png", optimize=True)
    banner("THE MENU", "FRESHLY STOCKED", "shop", "h", seed=4).save(WEB / "preview-shop.png", optimize=True)
    tile().save(WEB / "tile.png", optimize=True)
    fav = up(mascot(0, steam=False).crop((4, 6, 37, 39)), 8)
    fav.save(WEB / "favicon.png")
    fav.resize((256, 256), Image.NEAREST).save(ROOT / "assets" / "icon.ico",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

if __name__ == "__main__":
    save_icons(); save_banners(); save_brand()
    print("assets written")
