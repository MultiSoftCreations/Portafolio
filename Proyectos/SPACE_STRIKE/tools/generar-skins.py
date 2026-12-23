#!/usr/bin/env python3
"""
SPACE STRIKE — Generador de skins de evento (Halloween/Día de Muertos/Navidad).

Contexto: las texturas originales de las skins horror_* y muertos_* se
perdieron; en el repo solo quedaban copias exactas de las naves base, así que
esas skins se veían igual que la nave sin skin. Este script diseña cada skin
sobre la silueta real de su nave (pintura temática + patrón + emblema), en el
mismo formato cuadrado con transparencia que usa el set de Navidad (768x768
en el set original; aquí 512x512, suficiente para hangar y juego).

Salida: archivos .svg con el PNG incrustado en base64. ¿Por qué SVG y no PNG?
El conector de GitHub que usa Jarvis solo sube archivos de texto UTF-8, no
binarios; el SVG con imagen incrustada se carga igual en <img> y en canvas.
Si algún día se suben los PNG directos, basta apuntar skins.js a los .png:
este script también puede exportarlos con --png-dir.

Uso:
    python3 tools/generar-skins.py [--png-dir /tmp/skins-png]

Requiere Pillow. No toca ninguna imagen existente: solo crea archivos nuevos
y las versiones corregidas (rotación/fondo) como .svg junto a su .png.
"""
import argparse
import base64
import io
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE = 512
SS = 2  # supersampling para emblemas/patrones


def p(*parts):
    return os.path.join(ROOT, *parts)


# ---------------------------------------------------------------- utilidades
def load_ship(rel):
    """Carga una nave, recorta el transparente y la centra en SIZE x SIZE."""
    im = Image.open(p(rel)).convert("RGBA")
    bbox = im.getchannel("A").getbbox()
    if bbox:
        im = im.crop(bbox)
    im.thumbnail((SIZE - 36, SIZE - 36), Image.LANCZOS)
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    return canvas


def gradient_map(im, dark, mid, light, strength=0.82):
    """Repinta la nave con una paleta de 3 tonos según su luminancia."""
    alpha = im.getchannel("A")
    lum = im.convert("L")
    # estirar contraste: naves muy oscuras (tanque) no deben quedar negras
    hist = lum.histogram()
    total = sum(hist[1:]) or 1
    lo = hi = 0
    acc = 0
    for i in range(1, 256):
        acc += hist[i]
        if acc >= total * 0.02 and not lo:
            lo = i
        if acc >= total * 0.98:
            hi = i
            break
    if hi > lo:
        lum = lum.point(lambda v: max(0, min(255, int((v - lo) * 255 / (hi - lo)))))
    lut = []
    for i in range(256):
        t = (i / 255.0) ** 0.72  # gamma: levanta los tonos medios
        if t < 0.5:
            a, b, k = dark, mid, t * 2
        else:
            a, b, k = mid, light, (t - 0.5) * 2
        lut.append(tuple(int(a[c] + (b[c] - a[c]) * k) for c in range(3)))
    painted = Image.new("RGB", im.size)
    px = painted.load()
    lp = lum.load()
    for y in range(im.height):
        for x in range(im.width):
            px[x, y] = lut[lp[x, y]]
    base = im.convert("RGB")
    out = Image.blend(base, painted, strength).convert("RGBA")
    out.putalpha(alpha)
    return out


def clip_to_ship(overlay, ship):
    """Recorta una capa con la silueta (alfa) de la nave."""
    mask = ship.getchannel("A")
    a = overlay.getchannel("A")
    from PIL import ImageChops

    overlay.putalpha(ImageChops.multiply(a, mask))
    return overlay


def pattern_layer(kind, color, alpha=90):
    """Patrones de pintura: rayas, puntos, chevrones, llamas, nieve."""
    big = Image.new("RGBA", (SIZE * SS, SIZE * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    c = color + (alpha,)
    W = SIZE * SS
    if kind == "stripes":
        for x in range(-W, W * 2, 64 * SS):
            d.polygon([(x, W), (x + 30 * SS, W), (x + 30 * SS + W // 2, 0), (x + W // 2, 0)], fill=c)
    elif kind == "sweater":  # rayas horizontales tipo suéter
        for y in range(0, W, 72 * SS):
            d.rectangle([0, y, W, y + 34 * SS], fill=c)
    elif kind == "dots":
        for yy in range(40 * SS, W, 84 * SS):
            for xx in range(40 * SS, W, 84 * SS):
                r = 13 * SS
                d.ellipse([xx - r, yy - r, xx + r, yy + r], fill=c)
    elif kind == "chevron":
        for y in range(-40 * SS, W, 92 * SS):
            pts = []
            for x in range(0, W + 1, 64 * SS):
                pts.append((x, y + (30 * SS if (x // (64 * SS)) % 2 else 0)))
            d.line(pts, fill=c, width=16 * SS)
    elif kind == "flames":
        for i in range(14):
            x = int((i + 0.5) * W / 14)
            h = (120 + (i % 4) * 55) * SS
            d.polygon([(x - 26 * SS, W), (x, W - h), (x + 26 * SS, W)], fill=c)
    elif kind == "snow":
        import random

        rnd = random.Random(7)
        for _ in range(90):
            x, y = rnd.randrange(W), rnd.randrange(W)
            r = rnd.choice([3, 4, 6]) * SS
            d.ellipse([x - r, y - r, x + r, y + r], fill=color + (170,))
    elif kind == "petals":
        import random

        rnd = random.Random(11)
        for _ in range(46):
            x, y = rnd.randrange(W), rnd.randrange(W)
            r = rnd.choice([10, 14, 18]) * SS
            for k in range(6):
                ang = k * math.pi / 3
                px_, py_ = x + math.cos(ang) * r, y + math.sin(ang) * r
                d.ellipse([px_ - r // 2, py_ - r // 2, px_ + r // 2, py_ + r // 2], fill=c)
    elif kind == "stars":  # estrellitas doradas de Reyes
        import random
        rnd = random.Random(6)
        for _ in range(42):
            x, y = rnd.randrange(W), rnd.randrange(W)
            r = rnd.choice([9, 13, 18]) * SS
            pts = []
            for k in range(8):
                ang = k * math.pi / 4
                rr = r if k % 2 == 0 else r * 0.34
                pts.append((x + math.cos(ang) * rr, y + math.sin(ang) * rr))
            d.polygon(pts, fill=color + (200,))
    elif kind == "gems":  # gemas de corona (rombos)
        import random
        rnd = random.Random(3)
        for _ in range(34):
            x, y = rnd.randrange(W), rnd.randrange(W)
            r = rnd.choice([10, 14, 19]) * SS
            d.polygon([(x, y - r), (x + r * 0.7, y), (x, y + r), (x - r * 0.7, y)], fill=color + (190,))
            d.polygon([(x, y - r), (x + r * 0.7, y), (x, y)], fill=(255, 255, 255, 90))
    return big.resize((SIZE, SIZE), Image.LANCZOS)


def garland(ship, colors, y_frac=0.34, sag=46):
    """Guirnalda de luces/focos cruzando la nave."""
    big = Image.new("RGBA", (SIZE * SS, SIZE * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    bbox = ship.getchannel("A").getbbox()
    x0, x1 = bbox[0] + 26, bbox[2] - 26
    y0 = int(SIZE * y_frac)
    pts = []
    for i in range(41):
        t = i / 40
        x = x0 + (x1 - x0) * t
        y = y0 + math.sin(t * math.pi) * sag
        pts.append((x * SS, y * SS))
    d.line(pts, fill=(30, 60, 35, 220), width=4 * SS)
    for i in range(13):
        t = i / 12
        x = (x0 + (x1 - x0) * t) * SS
        y = (y0 + math.sin(t * math.pi) * sag + 8) * SS
        col = colors[i % len(colors)]
        r = 8 * SS
        d.ellipse([x - r * 2, y - r * 2, x + r * 2, y + r * 2], fill=col + (70,))
        d.ellipse([x - r, y - r, x + r, y + r], fill=col + (255,))
    return big.resize((SIZE, SIZE), Image.LANCZOS)


# ------------------------------------------------------------------- emblemas
def emblem(kind, accent, text=None, ship=None):
    """Emblema central dibujado a 4x y reducido. Devuelve capa SIZE x SIZE."""
    S = SIZE * 4
    big = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    cx, cy = S // 2, int(S * 0.40)
    u = S / 512.0  # unidad
    if ship is not None:
        bb = ship.getchannel("A").getbbox()
        if bb:
            cx = int((bb[0] + bb[2]) / 2) * 4
            cy = int(bb[1] + (bb[3] - bb[1]) * 0.42) * 4
            # naves anchas y bajas (tanque): emblema más chico para que monte en el casco
            u *= max(0.55, min(1.0, (bb[3] - bb[1]) / 340.0))

    def ell(box, **kw):
        d.ellipse([v * u for v in box], **kw)

    if kind == "mask":  # máscara de hockey
        ell([cx / u - 52, cy / u - 66, cx / u + 52, cy / u + 66], fill=(238, 232, 220, 255), outline=(120, 20, 20, 255), width=int(5 * u))
        for dx in (-24, 24):
            ell([cx / u + dx - 13, cy / u - 26, cx / u + dx + 13, cy / u + 2], fill=(15, 12, 12, 255))
        for i, dx in enumerate(range(-30, 31, 15)):
            ell([cx / u + dx - 5, cy / u + 26 + (8 if i % 2 else 0), cx / u + dx + 5, cy / u + 40 + (8 if i % 2 else 0)], fill=(15, 12, 12, 255))
        for dx, dy in ((-38, -52), (38, -52), (0, -60)):
            ell([cx / u + dx - 6, cy / u + dy - 6, cx / u + dx + 6, cy / u + dy + 6], fill=(165, 25, 25, 255))
    elif kind == "claw":  # garrazos
        for i, dx in enumerate((-44, -15, 15, 44)):
            x = cx + dx * u
            d.line([(x + 30 * u, cy - 74 * u), (x - 16 * u, cy + 82 * u)], fill=(30, 8, 8, 200), width=int(15 * u))
            d.line([(x + 26 * u, cy - 78 * u), (x - 20 * u, cy + 78 * u)], fill=(240, 235, 225, 255), width=int(9 * u))
    elif kind == "ghost":
        ell([cx / u - 48, cy / u - 62, cx / u + 48, cy / u + 30], fill=(235, 245, 240, 245))
        d.rectangle([(cx / u - 48) * u, cy, (cx / u + 48) * u, (cy / u + 52) * u], fill=(235, 245, 240, 245))
        for i in range(4):
            x = cx / u - 48 + i * 24
            d.polygon([(x * u, (cy / u + 52) * u), ((x + 12) * u, (cy / u + 78) * u), ((x + 24) * u, (cy / u + 52) * u)], fill=(235, 245, 240, 245))
        for dx in (-20, 20):
            ell([cx / u + dx - 8, cy / u - 24, cx / u + dx + 8, cy / u + 2], fill=(10, 30, 25, 255))
        ell([cx / u - 9, cy / u + 12, cx / u + 9, cy / u + 36], fill=(10, 30, 25, 255))
    elif kind == "doll":  # ojos de botón + costura
        for dx in (-30, 30):
            ell([cx / u + dx - 17, cy / u - 30, cx / u + dx + 17, cy / u + 4], fill=(20, 16, 16, 255), outline=(245, 200, 90, 255), width=int(4 * u))
            for ox, oy in ((-6, -6), (6, -6), (-6, 6), (6, 6)):
                ell([cx / u + dx + ox - 3, cy / u - 13 + oy - 3, cx / u + dx + ox + 3, cy / u - 13 + oy + 3], fill=(245, 200, 90, 255))
        pts = [(cx / u - 44 + i * 11, cy / u + 34 + (10 if i % 2 else 0)) for i in range(9)]
        d.line([(x * u, y * u) for x, y in pts], fill=(20, 16, 16, 255), width=int(5 * u))
        for x, y in pts[::2]:
            d.line([((x - 6) * u, (y - 10) * u), ((x + 6) * u, (y + 10) * u)], fill=(200, 40, 40, 255), width=int(4 * u))
    elif kind == "hat":  # sombrero de pesadilla
        ell([cx / u - 74, cy / u + 6, cx / u + 74, cy / u + 34], fill=(96, 66, 44, 255), outline=(40, 26, 18, 255), width=int(4 * u))
        d.rectangle([(cx / u - 44) * u, (cy / u - 58) * u, (cx / u + 44) * u, (cy / u + 16) * u], fill=(122, 86, 56, 255))
        d.rectangle([(cx / u - 44) * u, (cy / u - 8) * u, (cx / u + 44) * u, (cy / u + 14) * u], fill=(150, 30, 30, 255))
    elif kind == "skull":  # calavera de ofrenda
        ell([cx / u - 50, cy / u - 64, cx / u + 50, cy / u + 34], fill=(245, 238, 222, 255))
        d.rectangle([(cx / u - 30) * u, (cy / u + 18) * u, (cx / u + 30) * u, (cy / u + 58) * u], fill=(245, 238, 222, 255))
        for dx in (-24, 24):
            ell([cx / u + dx - 15, cy / u - 30, cx / u + dx + 15, cy / u + 2], fill=(40, 16, 60, 255))
            ell([cx / u + dx - 7, cy / u - 22, cx / u + dx + 7, cy / u - 6], fill=accent + (255,))
        d.polygon([(cx, cy - 2 * u), (cx - 10 * u, cy + 22 * u), (cx + 10 * u, cy + 22 * u)], fill=(40, 16, 60, 255))
        for dx in range(-24, 25, 12):
            d.line([((cx / u + dx) * u, (cy / u + 34) * u), ((cx / u + dx) * u, (cy / u + 56) * u)], fill=(40, 16, 60, 255), width=int(4 * u))
        for dx, dy, col in ((-34, -52, (251, 146, 60)), (0, -62, (236, 72, 153)), (34, -52, (45, 212, 191))):
            ell([cx / u + dx - 8, cy / u + dy - 8, cx / u + dx + 8, cy / u + dy + 8], fill=col + (255,))
    elif kind == "marigold":
        for ring, (r, col) in enumerate([(58, (234, 88, 12)), (42, (249, 115, 22)), (26, (251, 191, 36))]):
            n = 12 - ring * 2
            for k in range(n):
                ang = k * 2 * math.pi / n + ring * 0.3
                x, y = cx / u + math.cos(ang) * r, cy / u + math.sin(ang) * r
                ell([x - 17, y - 17, x + 17, y + 17], fill=col + (255,))
        ell([cx / u - 15, cy / u - 15, cx / u + 15, cy / u + 15], fill=(146, 64, 14, 255))
    elif kind == "candle":
        for dx, h in ((-40, 54), (0, 78), (40, 54)):
            d.rectangle([(cx / u + dx - 13) * u, (cy / u + 58 - h) * u, (cx / u + dx + 13) * u, (cy / u + 58) * u], fill=(245, 238, 222, 255))
            ell([cx / u + dx - 9, cy / u + 34 - h, cx / u + dx + 9, cy / u + 62 - h], fill=(251, 191, 36, 255))
            ell([cx / u + dx - 4, cy / u + 44 - h, cx / u + dx + 4, cy / u + 60 - h], fill=(249, 115, 22, 255))
    elif kind == "santa_hat":
        d.polygon([(cx - 58 * u, cy - 6 * u), (cx + 30 * u, cy - 78 * u), (cx + 62 * u, cy - 2 * u)], fill=(196, 30, 58, 255))
        ell([cx / u - 66, cy / u - 14, cx / u + 70, cy / u + 16], fill=(250, 250, 250, 255))
        ell([cx / u + 38, cy / u - 92, cx / u + 74, cy / u - 56], fill=(250, 250, 250, 255))
    elif kind == "snowflake":
        for k in range(6):
            ang = k * math.pi / 3
            x2, y2 = cx + math.cos(ang) * 62 * u, cy + math.sin(ang) * 62 * u
            d.line([(cx, cy), (x2, y2)], fill=(235, 248, 255, 255), width=int(7 * u))
            for t in (0.55, 0.8):
                bx, by = cx + math.cos(ang) * 62 * u * t, cy + math.sin(ang) * 62 * u * t
                for s in (-1, 1):
                    a2 = ang + s * 0.7
                    d.line([(bx, by), (bx + math.cos(a2) * 20 * u, by + math.sin(a2) * 20 * u)], fill=(235, 248, 255, 255), width=int(5 * u))
    elif kind == "crown":  # corona de Rey Mago
        pts = [(cx - 66*u, cy + 34*u), (cx - 66*u, cy - 30*u), (cx - 34*u, cy + 2*u),
               (cx, cy - 58*u), (cx + 34*u, cy + 2*u), (cx + 66*u, cy - 30*u), (cx + 66*u, cy + 34*u)]
        d.polygon(pts, fill=(245, 197, 66, 255), outline=(120, 70, 10, 255), width=int(5*u))
        d.rectangle([cx - 66*u, cy + 34*u, cx + 66*u, cy + 54*u], fill=(217, 164, 32, 255), outline=(120, 70, 10, 255), width=int(4*u))
        for dx, col in ((-66, (220, 50, 70)), (0, (60, 200, 220)), (66, (150, 90, 230))):
            ell([cx/u + dx - 11, cy/u - 62 - (28 if dx == 0 else 0), cx/u + dx + 11, cy/u - 40 - (28 if dx == 0 else 0)], fill=col + (255,))
        for dx, col in ((-36, (220, 50, 70)), (0, (60, 200, 220)), (36, (150, 90, 230))):
            d.polygon([(cx + dx*u, cy + 8*u), (cx + (dx+11)*u, cy + 22*u), (cx + dx*u, cy + 36*u), (cx + (dx-11)*u, cy + 22*u)], fill=col + (255,))
    elif kind == "star4":  # Estrella de Belén (4 puntas + cola)
        pts = []
        for k in range(8):
            ang = -math.pi/2 + k * math.pi/4
            rr = 74 if k % 2 == 0 else 20
            if k == 4: rr = 96  # punta inferior larga
            pts.append((cx + math.cos(ang)*rr*u, cy + math.sin(ang)*rr*u))
        d.polygon(pts, fill=(255, 226, 130, 255), outline=(180, 120, 20, 255), width=int(4*u))
        ell([cx/u - 17, cy/u - 17, cx/u + 17, cy/u + 17], fill=(255, 248, 220, 255))
    elif kind == "gift":  # regalo de Reyes
        d.rectangle([cx - 52*u, cy - 16*u, cx + 52*u, cy + 62*u], fill=accent + (255,), outline=(40, 20, 60, 255), width=int(4*u))
        d.rectangle([cx - 60*u, cy - 36*u, cx + 60*u, cy - 12*u], fill=(245, 197, 66, 255), outline=(120, 70, 10, 255), width=int(4*u))
        d.rectangle([cx - 9*u, cy - 36*u, cx + 9*u, cy + 62*u], fill=(245, 197, 66, 255))
        for sgn in (-1, 1):
            d.polygon([(cx, cy - 38*u), (cx + sgn*46*u, cy - 66*u), (cx + sgn*50*u, cy - 34*u)], fill=(245, 197, 66, 255), outline=(120, 70, 10, 255), width=int(3*u))
        ell([cx/u - 10, cy/u - 48, cx/u + 10, cy/u - 28], fill=(245, 197, 66, 255))
    elif kind == "rosca":  # rosca de Reyes con frutas
        ell([cx/u - 72, cy/u - 46, cx/u + 72, cy/u + 46], fill=(214, 150, 78, 255), outline=(120, 70, 26, 255), width=int(5*u))
        ell([cx/u - 34, cy/u - 20, cx/u + 34, cy/u + 20], fill=(30, 18, 44, 255))
        for k in range(10):
            ang = k * 2 * math.pi / 10
            x, y = cx/u + math.cos(ang)*53, cy/u + math.sin(ang)*33
            col = [(220, 50, 70), (60, 200, 140), (245, 197, 66), (240, 240, 240)][k % 4]
            ell([x - 10, y - 8, x + 10, y + 8], fill=col + (255,))
    elif kind == "gem":  # gema grande (incienso/mirra)
        d.polygon([(cx - 44*u, cy - 30*u), (cx + 44*u, cy - 30*u), (cx, cy + 66*u)], fill=accent + (255,), outline=(255,255,255,255), width=int(4*u))
        d.polygon([(cx - 44*u, cy - 30*u), (cx, cy - 30*u), (cx, cy + 66*u)], fill=(255, 255, 255, 70))
        d.polygon([(cx - 44*u, cy - 30*u), (cx - 20*u, cy - 58*u), (cx + 20*u, cy - 58*u), (cx + 44*u, cy - 30*u)], fill=accent + (255,), outline=(255,255,255,255), width=int(4*u))
    elif kind == "badge":
        pts = []
        for k in range(10):
            ang = -math.pi / 2 + k * math.pi / 5
            r = 58 if k % 2 == 0 else 26
            pts.append((cx + math.cos(ang) * r * u, cy + math.sin(ang) * r * u))
        d.polygon(pts, fill=(251, 191, 36, 255), outline=(120, 70, 10, 255), width=int(4 * u))
    if text:
        try:
            font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", int(54 * u))
        except Exception:
            font = ImageFont.load_default()
        d.text((cx, cy + 96 * u), text, font=font, fill=(245, 240, 230, 255), anchor="mm",
               stroke_width=int(4 * u), stroke_fill=(20, 10, 10, 255))
    return big.resize((SIZE, SIZE), Image.LANCZOS)


def glow_behind(ship, color):
    a = ship.getchannel("A").filter(ImageFilter.GaussianBlur(14))
    layer = Image.new("RGBA", ship.size, color + (0,))
    layer.putalpha(a.point(lambda v: int(v * 0.55)))
    return layer


# ------------------------------------------------------------------- catálogo
# id, nave base, paleta (oscuro, medio, claro), patrón, color patrón, emblema, acento, texto
SKINS = [
    # Halloween / horror_pack
    ("horror_jason", "img/ships/assault.png", (18, 22, 18), (74, 92, 62), (214, 220, 200), "stripes", (150, 25, 25), "mask", (165, 25, 25), None),
    ("horror_chucky", "img/ships/interceptor.png", (30, 16, 40), (150, 34, 40), (245, 180, 90), "dots", (45, 90, 160), "doll", (245, 200, 90), None),
    ("horror_freddy", "img/ships/spectre.png", (26, 20, 16), (140, 32, 30), (96, 140, 84), "sweater", (52, 96, 52), "claw", (200, 40, 40), None),
    ("horror_rpd_drone", "img/ships/rpd-drone.png", (8, 26, 22), (34, 110, 88), (190, 245, 220), "dots", (140, 255, 210), "ghost", (140, 255, 210), None),
    ("horror_rpd", "img/ships/rpd.png", (10, 16, 34), (38, 64, 120), (200, 210, 225), "stripes", (150, 25, 25), "badge", (251, 191, 36), None),
    ("horror_jason_mil", "img/ships/tank.png", (34, 44, 26), (128, 148, 88), (228, 232, 205), "chevron", (30, 36, 22), "mask", (165, 25, 25), None),
    ("horror_jason_02", "img/ships/assault.png", (14, 14, 20), (96, 26, 32), (220, 215, 205), "chevron", (220, 215, 205), "mask", (200, 40, 40), "02/20"),
    ("horror_freddy_hat", "img/ships/tank.png", (44, 28, 20), (168, 74, 54), (232, 204, 172), "sweater", (52, 96, 52), "hat", (150, 30, 30), None),
    ("horror_freddy_claw", "img/ships/phoenix.png", (34, 14, 10), (150, 60, 26), (251, 191, 36), "flames", (120, 26, 20), "claw", (251, 191, 36), None),
    ("horror_delta", "img/ships/voidrunner.png", (16, 12, 34), (84, 52, 140), (225, 220, 240), "stripes", (165, 25, 25), "mask", (165, 25, 25), None),
    ("horror_freddy_heavy", "img/ships/tank.png", (36, 20, 24), (156, 52, 60), (222, 208, 196), "sweater", (40, 80, 44), "claw", (200, 40, 40), None),
    ("horror_freddy_delta", "img/ships/spectre.png", (14, 24, 18), (52, 110, 64), (230, 220, 200), "sweater", (140, 32, 30), "hat", (150, 30, 30), None),
    # Día de Muertos
    ("muertos_assault", "img/ships/assault.png", (34, 12, 52), (124, 58, 170), (251, 146, 60), "petals", (251, 146, 60), "marigold", (251, 146, 60), None),
    ("muertos_interceptor", "img/ships/interceptor.png", (10, 34, 44), (20, 140, 150), (236, 72, 153), "dots", (251, 191, 36), "skull", (236, 72, 153), None),
    ("muertos_tank", "img/ships/tank.png", (52, 26, 76), (198, 84, 158), (252, 230, 196), "petals", (236, 72, 153), "skull", (251, 146, 60), None),
    ("muertos_spectre", "img/ships/spectre.png", (30, 10, 54), (110, 60, 190), (251, 170, 60), "dots", (45, 212, 191), "candle", (251, 191, 36), None),
    ("muertos_destroyer", "img/ships/t-wind.png", (40, 16, 10), (170, 70, 26), (251, 210, 120), "petals", (124, 58, 170), "marigold", (251, 146, 60), None),
    ("muertos_vt03", "img/ships/vt03/phase1.png", (24, 18, 40), (96, 76, 150), (251, 191, 36), "chevron", (236, 72, 153), "skull", (45, 212, 191), None),
    ("muertos_phoenix", "img/ships/phoenix.png", (44, 12, 30), (190, 60, 90), (251, 180, 80), "flames", (251, 146, 60), "marigold", (236, 72, 153), None),
    ("muertos_voidrunner", "img/ships/voidrunner.png", (12, 20, 48), (60, 90, 190), (190, 240, 255), "dots", (251, 146, 60), "candle", (251, 191, 36), None),
    # Navidad: la única nave sin skin navideña era la Cempasúchil
    ("navidad_cempasuchil", "img/ships/cempasuchil.png", (26, 74, 48), (196, 44, 62), (252, 238, 204), "snow", (255, 255, 255), "santa_hat", (196, 30, 58), None),
]

# Día de Reyes Magos (2-9 ene): una skin por nave existente (12), desbloqueable
# con código skin_reyes_<nave>; la nave exclusiva ESTRELLA DE BELÉN se dibuja
# aparte en make_belen_ship(). Paleta real: noche índigo + oro + gema por rey
# (Melchor oro/rojo, Gaspar incienso verde-azul, Baltazar mirra púrpura).
REYES_SKINS = [
    ("reyes_interceptor", "img/ships/interceptor.png", (52, 14, 20), (168, 36, 48), (250, 214, 120), "stars", (245, 197, 66), "crown", (220, 50, 70), None),
    ("reyes_assault", "img/ships/assault.png", (8, 44, 40), (22, 140, 120), (190, 245, 220), "gems", (245, 197, 66), "gift", (22, 140, 120), None),
    ("reyes_tank", "img/ships/tank.png", (34, 14, 62), (110, 58, 180), (250, 220, 150), "stars", (245, 197, 66), "crown", (150, 90, 230), None),
    ("reyes_spectre", "img/ships/spectre.png", (10, 16, 52), (44, 70, 170), (220, 235, 255), "stars", (255, 226, 130), "star4", (255, 226, 130), None),
    ("reyes_destroyer", "img/ships/t-wind.png", (58, 30, 10), (196, 110, 40), (252, 230, 180), "dots", (220, 50, 70), "rosca", (214, 150, 78), None),
    ("reyes_phoenix", "img/ships/phoenix.png", (66, 34, 6), (220, 150, 30), (255, 240, 190), "flames", (245, 197, 66), "star4", (255, 226, 130), None),
    ("reyes_voidrunner", "img/ships/voidrunner.png", (6, 40, 48), (20, 150, 160), (200, 250, 240), "gems", (120, 240, 220), "gem", (30, 190, 180), None),
    ("reyes_vt03", "img/ships/vt03/phase1.png", (40, 16, 66), (140, 80, 200), (245, 220, 255), "chevron", (245, 197, 66), "gem", (170, 100, 240), None),
    ("reyes_nebula", "img/ships/nebula.png", (16, 12, 58), (84, 64, 200), (230, 225, 255), "stars", (255, 226, 130), "star4", (255, 226, 130), None),
    ("reyes_rpd", "img/ships/rpd.png", (12, 26, 66), (40, 90, 190), (245, 220, 150), "stripes", (245, 197, 66), "crown", (60, 140, 240), None),
    ("reyes_cempasuchil", "img/ships/cempasuchil.png", (62, 14, 44), (200, 60, 110), (255, 226, 150), "stars", (245, 197, 66), "rosca", (214, 150, 78), None),
    ("reyes_noel", "img/texturas-especiales/evento-navidad/especial-navidad.png", (48, 16, 66), (150, 44, 90), (255, 230, 170), "stars", (245, 197, 66), "crown", (220, 50, 70), None),
]

OUT_DIRS = {
    "navidad_cempasuchil": "img/texturas-especiales/evento-navidad/cempasuchil.svg",
}
for _spec in REYES_SKINS:
    OUT_DIRS[_spec[0]] = "img/texturas-especiales/evento-reyes/%s.svg" % _spec[0].replace("reyes_", "")


def out_path(skin_id):
    return p(OUT_DIRS.get(skin_id, "img/texturas-especiales/skins/%s.svg" % skin_id))


def make_skin(spec):
    skin_id, base, dark, mid, light, pat, pat_color, emb, accent, text = spec
    ship = load_ship(base)
    if skin_id == "reyes_noel":
        ship = ship.transpose(Image.ROTATE_270)  # la NOEL base viene de lado
    # voidrunner base trae fondo de damero quemado: se limpia antes de pintar
    if "voidrunner" in base:
        ship = clean_checkerboard(ship)
    painted = gradient_map(ship, dark, mid, light)
    painted.alpha_composite(clip_to_ship(pattern_layer(pat, pat_color), ship))
    if skin_id == "navidad_cempasuchil":
        painted.alpha_composite(garland(ship, [(255, 90, 90), (255, 210, 90), (110, 230, 150), (120, 200, 255)]))
    painted.alpha_composite(emblem(emb, accent, text, ship))
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    canvas.alpha_composite(glow_behind(ship, mid))
    canvas.alpha_composite(painted)
    return canvas


def clean_checkerboard(im):
    """Quita el fondo blanco/gris de damero quemado en voidrunner.png."""
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and min(r, g, b) > 165 and max(r, g, b) - min(r, g, b) < 28:
                px[x, y] = (0, 0, 0, 0)
    return im


def save_svg(im, path, title):
    buf = io.BytesIO()
    im.quantize(160, method=Image.FASTOCTREE).save(buf, "PNG", optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">'
        "<title>%s</title>"
        '<image width="%d" height="%d" href="data:image/png;base64,%s"/></svg>\n'
        % (im.width, im.height, im.width, im.height, title, im.width, im.height, b64)
    )
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(svg)
    return len(svg)


def fixed_images():
    """Correcciones de orientación/fondo, como .svg junto al .png original."""
    out = []
    # Asalto Noel venía de cabeza (nariz hacia abajo): girar 180°
    im = Image.open(p("img/texturas-especiales/evento-navidad/assault.png")).convert("RGBA")
    out.append((im.transpose(Image.ROTATE_180),
                p("img/texturas-especiales/evento-navidad/assault.svg"), "ASALTO NOEL (orientación corregida)"))
    # Nave especial NOEL venía de lado (nariz a la izquierda): girar 90° horario
    im = Image.open(p("img/texturas-especiales/evento-navidad/especial-navidad.png")).convert("RGBA")
    out.append((im.transpose(Image.ROTATE_270),
                p("img/texturas-especiales/evento-navidad/especial-navidad.svg"), "NOEL (orientación corregida)"))
    # Void Runner base con damero quemado: versión limpia con transparencia
    im = Image.open(p("img/ships/voidrunner.png")).convert("RGBA")
    bbox = im.getbbox()
    im = clean_checkerboard(im.crop(bbox) if bbox else im)
    im.thumbnail((768, 768), Image.LANCZOS)
    canvas = Image.new("RGBA", (768, 768), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((768 - im.width) // 2, (768 - im.height) // 2))
    out.append((canvas, p("img/ships/voidrunner.svg"), "VOID RUNNER (fondo transparente)"))
    return out



def make_belen_ship():
    """ESTRELLA DE BELÉN ★★: nave exclusiva de Reyes dibujada desde cero en el
    estilo del juego (silueta simétrica nariz arriba, alas barridas, brillo).
    Crucero real índigo/oro con corona en la proa, estrella de 4 puntas en el
    fuselaje y las tres gemas (oro, incienso, mirra) en las alas."""
    S = SIZE * 4
    big = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    u = S / 512.0
    cx = 256 * u
    def P(x, y): return (x * u, y * u)
    def poly(pts, **kw): d.polygon([P(x, y) for x, y in pts], **kw)
    def ell(box, **kw): d.ellipse([v * u for v in box], **kw)
    indigo, indigo_d, gold, gold_l = (58, 48, 140, 255), (30, 24, 84, 255), (245, 197, 66, 255), (255, 232, 160, 255)
    # alas barridas (detrás del fuselaje)
    for sgn in (-1, 1):
        poly([(256, 210), (256 + sgn*196, 372), (256 + sgn*208, 424), (256 + sgn*96, 392), (256 + sgn*44, 330)],
             fill=indigo_d, outline=gold, width=int(5*u))
        poly([(256 + sgn*30, 252), (256 + sgn*168, 378), (256 + sgn*84, 372), (256 + sgn*36, 318)],
             fill=indigo)
        # punta de ala dorada + gema
        poly([(256 + sgn*196, 372), (256 + sgn*208, 424), (256 + sgn*150, 404)], fill=gold)
    # motores
    for dx in (-64, 64):
        ell([256+dx-26, 392, 256+dx+26, 448], fill=(24, 20, 60, 255), outline=gold, width=int(4*u))
        ell([256+dx-14, 404, 256+dx+14, 438], fill=(120, 220, 255, 255))
        ell([256+dx-6, 412, 256+dx+6, 432], fill=(240, 252, 255, 255))
    # fuselaje
    poly([(256, 44), (292, 150), (306, 300), (292, 420), (220, 420), (206, 300), (220, 150)],
         fill=indigo, outline=gold, width=int(5*u))
    poly([(256, 44), (292, 150), (300, 300), (256, 300)], fill=(84, 70, 190, 255))
    # franja dorada central
    poly([(246, 120), (266, 120), (272, 420), (240, 420)], fill=gold)
    # cabina
    ell([228, 150, 284, 226], fill=(140, 225, 255, 255), outline=gold_l, width=int(4*u))
    ell([240, 160, 268, 200], fill=(235, 250, 255, 255))
    # corona en la proa
    poly([(216, 108), (216, 66), (236, 88), (256, 52), (276, 88), (296, 66), (296, 108)],
         fill=gold, outline=(120, 70, 10, 255), width=int(4*u))
    d.rectangle([216*u, 108*u, 296*u, 122*u], fill=(217, 164, 32, 255), outline=(120, 70, 10, 255), width=int(3*u))
    # estrella de Belén en el fuselaje
    pts = []
    for k in range(8):
        ang = -math.pi/2 + k * math.pi/4
        rr = 52 if k % 2 == 0 else 15
        if k == 4: rr = 68
        pts.append((256 + math.cos(ang)*rr, 308 + math.sin(ang)*rr))
    poly(pts, fill=(255, 226, 130, 255), outline=(180, 120, 20, 255), width=int(3*u))
    ell([244, 296, 268, 320], fill=(255, 248, 220, 255))
    # tres gemas: oro (centro alas), incienso y mirra
    for dx, col in ((-118, (30, 190, 180, 255)), (118, (170, 100, 240, 255))):
        poly([(256+dx, 318), (256+dx+20, 344), (256+dx, 376), (256+dx-20, 344)], fill=col, outline=(255,255,255,255), width=int(3*u))
    ell([240, 382, 272, 414], fill=(220, 50, 70, 255), outline=gold_l, width=int(3*u))
    # paneles, remaches y llamas de motor (detalle estilo juego)
    for sgn in (-1, 1):
        d.line([P(256 + sgn*52, 300), P(256 + sgn*168, 392)], fill=gold, width=int(4*u))
        d.line([P(256 + sgn*44, 262), P(256 + sgn*128, 352)], fill=(120, 104, 230, 255), width=int(4*u))
        for t in (0.25, 0.5, 0.75):
            x = 256 + sgn*(60 + 120*t); y = 306 + 76*t
            ell([x-5, y-5, x+5, y+5], fill=gold_l)
        poly([(256 + sgn*64 - 16, 446), (256 + sgn*64, 496), (256 + sgn*64 + 16, 446)], fill=(90, 200, 255, 200))
        poly([(256 + sgn*64 - 8, 446), (256 + sgn*64, 478), (256 + sgn*64 + 8, 446)], fill=(235, 250, 255, 230))
    d.line([P(228, 240), P(224, 400)], fill=(120, 104, 230, 255), width=int(4*u))
    d.line([P(284, 240), P(288, 400)], fill=(24, 18, 70, 255), width=int(4*u))
    ship = big.resize((SIZE, SIZE), Image.LANCZOS)
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    canvas.alpha_composite(glow_behind(ship, (245, 197, 66)))
    canvas.alpha_composite(ship)
    return canvas

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--png-dir", help="también exportar PNG sueltos a esta carpeta")
    ap.add_argument("--solo-reyes", action="store_true", help="solo generar arte de Reyes Magos (no toca lo demás)")
    args = ap.parse_args()
    if args.png_dir:
        os.makedirs(args.png_dir, exist_ok=True)
    total = 0
    specs = REYES_SKINS if args.solo_reyes else SKINS + REYES_SKINS
    for spec in specs:
        im = make_skin(spec)
        path = out_path(spec[0])
        n = save_svg(im, path, spec[0])
        total += n
        print("%-24s %6d KB  %s" % (spec[0], n // 1024, os.path.relpath(path, ROOT)))
        if args.png_dir:
            im.save(os.path.join(args.png_dir, spec[0] + ".png"))
    belen = make_belen_ship()
    bpath = p("img/texturas-especiales/evento-reyes/especial-reyes.svg")
    n = save_svg(belen, bpath, "ESTRELLA DE BELÉN (nave exclusiva Reyes Magos)")
    total += n
    print("%-24s %6d KB  %s" % ("belen (nave)", n // 1024, os.path.relpath(bpath, ROOT)))
    if args.png_dir:
        belen.save(os.path.join(args.png_dir, "belen.png"))
    for im, path, title in ([] if args.solo_reyes else fixed_images()):
        n = save_svg(im, path, title)
        total += n
        print("%-24s %6d KB  %s" % (title[:24], n // 1024, os.path.relpath(path, ROOT)))
        if args.png_dir:
            im.save(os.path.join(args.png_dir, os.path.basename(path).replace(".svg", ".png")))
    print("TOTAL %.1f MB" % (total / 1048576))
    return 0


if __name__ == "__main__":
    sys.exit(main())
