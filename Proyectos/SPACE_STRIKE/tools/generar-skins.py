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

OUT_DIRS = {
    "navidad_cempasuchil": "img/texturas-especiales/evento-navidad/cempasuchil.svg",
}


def out_path(skin_id):
    return p(OUT_DIRS.get(skin_id, "img/texturas-especiales/skins/%s.svg" % skin_id))


def make_skin(spec):
    skin_id, base, dark, mid, light, pat, pat_color, emb, accent, text = spec
    ship = load_ship(base)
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--png-dir", help="también exportar PNG sueltos a esta carpeta")
    args = ap.parse_args()
    if args.png_dir:
        os.makedirs(args.png_dir, exist_ok=True)
    total = 0
    for spec in SKINS:
        im = make_skin(spec)
        path = out_path(spec[0])
        n = save_svg(im, path, spec[0])
        total += n
        print("%-24s %6d KB  %s" % (spec[0], n // 1024, os.path.relpath(path, ROOT)))
        if args.png_dir:
            im.save(os.path.join(args.png_dir, spec[0] + ".png"))
    for im, path, title in fixed_images():
        n = save_svg(im, path, title)
        total += n
        print("%-24s %6d KB  %s" % (title[:24], n // 1024, os.path.relpath(path, ROOT)))
        if args.png_dir:
            im.save(os.path.join(args.png_dir, os.path.basename(path).replace(".svg", ".png")))
    print("TOTAL %.1f MB en %d archivos" % (total / 1048576, len(SKINS) + 3))
    return 0


if __name__ == "__main__":
    sys.exit(main())
