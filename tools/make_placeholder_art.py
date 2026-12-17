"""
Draw the PLACEHOLDER sprites (simple shapes, code-made) into game/assets/sprites/.

They only stand in until the owner's art arrives. Sizes are 2x world units (a 50-unit cell is 100 px):
  piece_ramp.png     128 x 18   plank, centred (the game stretches it to fit the cell)
  piece_pad.png      100 x 100  pad, centred on the cell; the top of its plate is 20 px below the centre
  piece_bumper.png    60 x 60   round bumper, radius 26
  piece_booster.png   72 x 72   ring with an arrow pointing UP
  piece_fan.png      100 x 100  fan housing blowing UP
  piece_cannon.png   100 x 100  cannon, barrel pointing UP
  ball.png            40 x 40   the ball (radius 18)
  star.png            52 x 52   a star to collect, centred
  launcher_base.png   84 x 30   origin bottom centre (on the ground)
  launcher_barrel.png 30 x 56   pivot at (15, 46), pointing UP
Pieces that turn are drawn pointing up; the game rotates them.

A file whose entry in art/asset_sources.json is not "placeholder" is never overwritten.
Run: python3 tools/make_placeholder_art.py
"""
import fnmatch
import json
import os

from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "game", "assets", "sprites")
SS = 4  # supersampling


def protected(rel):
    reg = json.load(open(os.path.join(ROOT, "art", "asset_sources.json")))
    for e in reg["entries"]:
        if any(fnmatch.fnmatch(rel, p) for p in e["patterns"]):
            return e["source"] != "placeholder"
    return False


def canvas(w, h):
    im = Image.new("RGBA", (w * SS, h * SS), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def save(im, name, w, h):
    rel = "sprites/" + name
    if protected(rel):
        print("kept (not a placeholder):", rel)
        return
    im.resize((w, h), Image.LANCZOS).save(os.path.join(OUT, name))
    print("wrote", rel)


def s(*v):
    return [x * SS for x in v]


def ramp():
    im, d = canvas(128, 18)
    d.rounded_rectangle(s(1, 2, 127, 16), radius=6 * SS, fill=(176, 137, 104), outline=(110, 78, 52), width=2 * SS)
    for x in range(24, 128, 26):
        d.line(s(x, 4, x, 14), fill=(140, 104, 74), width=2 * SS)
    save(im, "piece_ramp.png", 128, 18)


def pad():
    im, d = canvas(100, 100)
    d.rectangle(s(24, 90, 76, 98), fill=(57, 64, 95))
    pts = []
    for i in range(7):
        pts += [50 + (12 if i % 2 else -12), 76 + i * 2.3]
    d.line(s(*pts), fill=(190, 195, 210), width=3 * SS)
    d.rounded_rectangle(s(10, 64, 90, 76), radius=4 * SS, fill=(67, 196, 90), outline=(30, 110, 50), width=2 * SS)
    save(im, "piece_pad.png", 100, 100)


def bumper():
    im, d = canvas(60, 60)
    d.ellipse(s(4, 4, 56, 56), fill=(255, 77, 77), outline=(150, 30, 30), width=2 * SS)
    d.ellipse(s(14, 14, 46, 46), outline=(255, 210, 210), width=3 * SS)
    d.ellipse(s(16, 12, 26, 20), fill=(255, 190, 190))
    save(im, "piece_bumper.png", 60, 60)


def booster():
    im, d = canvas(72, 72)
    for a in range(0, 360, 30):
        d.arc(s(4, 4, 68, 68), a, a + 18, fill=(255, 157, 46), width=4 * SS)
    d.polygon(s(36, 8, 54, 34, 43, 34, 43, 58, 29, 58, 29, 34, 18, 34), fill=(255, 157, 46), outline=(150, 80, 10))
    save(im, "piece_booster.png", 72, 72)


def fan():
    im, d = canvas(100, 100)
    d.rounded_rectangle(s(20, 44, 80, 68), radius=5 * SS, fill=(60, 195, 255), outline=(20, 100, 150), width=2 * SS)
    for x in range(28, 76, 8):
        d.line(s(x, 46, x, 52), fill=(230, 250, 255), width=2 * SS)
    d.line(s(26, 40, 74, 40), fill=(255, 255, 255), width=3 * SS)
    d.line(s(50, 40, 50, 30), fill=(255, 255, 255), width=3 * SS)
    save(im, "piece_fan.png", 100, 100)


def cannon():
    im, d = canvas(100, 100)
    d.rounded_rectangle(s(38, 4, 62, 50), radius=4 * SS, fill=(120, 80, 220), outline=(60, 30, 130), width=2 * SS)
    d.ellipse(s(22, 22, 78, 78), fill=(155, 107, 255), outline=(70, 40, 150), width=2 * SS)
    d.ellipse(s(40, 40, 60, 60), fill=(40, 25, 80))
    save(im, "piece_cannon.png", 100, 100)


def ball():
    im, d = canvas(40, 40)
    d.ellipse(s(2, 2, 38, 38), fill=(255, 210, 63), outline=(122, 74, 0), width=3 * SS)
    d.ellipse(s(10, 8, 18, 15), fill=(255, 245, 200))
    save(im, "ball.png", 40, 40)


def star():
    import math
    im, d = canvas(52, 52)
    pts = []
    for i in range(10):
        a = math.pi / 5 * i - math.pi / 2
        r = 24 if i % 2 == 0 else 11
        pts += [26 + math.cos(a) * r, 27 + math.sin(a) * r]
    d.polygon(s(*pts), fill=(255, 214, 64), outline=(170, 110, 10))
    d.line(s(*(pts + pts[:2])), fill=(170, 110, 10), width=2 * SS)
    d.ellipse(s(20, 16, 27, 22), fill=(255, 248, 200))
    save(im, "star.png", 52, 52)


def launcher():
    im, d = canvas(84, 30)
    d.rounded_rectangle(s(2, 2, 82, 30), radius=6 * SS, fill=(90, 96, 126), outline=(50, 54, 76), width=2 * SS)
    save(im, "launcher_base.png", 84, 30)
    im, d = canvas(30, 56)
    d.rounded_rectangle(s(3, 2, 27, 54), radius=5 * SS, fill=(255, 90, 54), outline=(140, 40, 20), width=2 * SS)
    d.ellipse(s(8, 40, 22, 54), fill=(60, 60, 80))
    save(im, "launcher_barrel.png", 30, 56)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for f in (ramp, pad, bumper, booster, fan, cannon, ball, star, launcher):
        f()
