#!/usr/bin/env python3
"""Import Amir's approved logo-3 concept picture as PNG assets.

Source: the generated concept image (N monogram, garden path, koi, leaf,
gold N + white Nestwork on near-black emerald). We matte the dark
background out to transparency (un-multiplying so no dark fringe),
then derive mark / lockups / icons / OG / README banner PNGs.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SRC = os.path.expanduser(
    "~/workspace/imagine_media/"
    "media-generation-premium-logo-design-presentati-0-"
    "b81624ed-cfec-4295-b022-605c42c645f2.webp")
ROOT = os.path.join(os.path.dirname(__file__), "..")
ASSETS = os.path.join(ROOT, "web", "assets")
os.makedirs(ASSETS, exist_ok=True)

src = Image.open(SRC).convert("RGB")
W, H = src.size  # 1600x1600
a = np.asarray(src).astype(np.float32)

# --- alpha matte: background is near-black emerald ~(3,13,15); the logo's
# darkest real paint (emerald N interior) has G>=55, gold/white/koi far
# brighter. Score by green channel + luminance.
lum = a.sum(2) / 3.0
# emerald paint has G far above R; the background glow does not
score = np.maximum(np.maximum(lum * 1.7, (a[:, :, 1] - a[:, :, 0]) * 3.2),
                   a[:, :, 1] * 1.35)
alpha = np.clip((score - 62.0) / 48.0, 0.0, 1.0) ** 1.25
# clean speckle, keep edges
alpha_img = Image.fromarray((alpha * 255).astype(np.uint8))
alpha_img = alpha_img.filter(ImageFilter.MedianFilter(3))
alpha = np.asarray(alpha_img).astype(np.float32) / 255.0

# un-multiply against bg colour so semi-transparent edge pixels keep
# their true colour (no dark halo on light/loading backgrounds)
bg = np.array([3.0, 13.0, 15.0], dtype=np.float32)
al = np.maximum(alpha, 1e-3)[:, :, None]
rgb = np.clip((a - bg * (1.0 - al)) / al, 0, 255)
rgba = np.dstack([rgb, alpha * 255]).astype(np.uint8)
full = Image.fromarray(rgba, "RGBA")

# measured content bounds in the 1600px concept
MARK = (588, 456, 1058, 958)      # N + koi + leaf
WORD = (430, 980, 1170, 1115)     # Nestwork wordmark
STACK = (420, 446, 1180, 1125)    # mark + wordmark

def crop(box, pad=0):
    x0, y0, x1, y1 = box
    return full.crop((x0 - pad, y0 - pad, x1 + pad, y1 + pad))

def trim(img, pad=6):
    bbox = img.getchannel("A").point(lambda v: 255 if v > 12 else 0).getbbox()
    if not bbox:
        return img
    x0, y0, x1, y1 = bbox
    return img.crop((max(0, x0 - pad), max(0, y0 - pad),
                     min(img.width, x1 + pad), min(img.height, y1 + pad)))

def save(img, name):
    path = os.path.join(ASSETS, name)
    # 256-colour quantize: ~5x smaller, visually identical at logo sizes
    img.quantize(colors=256, method=Image.FASTOCTREE).save(path, optimize=True)
    print(name, img.size, os.path.getsize(path))
    return path

mark = trim(crop(MARK, 10))
stack_dark = trim(crop(STACK, 10))

# light lockup: recolour near-white wordmark paint to deep emerald,
# keep gold N / koi / leaf / emerald interior untouched
def light_version(img):
    arr = np.asarray(img).astype(np.float32)
    r, g, b, al_ = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    whiteness = np.clip((np.minimum(np.minimum(r, g), b) - 120) / 110, 0, 1)
    target = np.array([23.0, 63.0, 53.0])  # #173f35
    for i in range(3):
        arr[:, :, i] = arr[:, :, i] * (1 - whiteness) + target[i] * whiteness
    return Image.fromarray(arr.astype(np.uint8), "RGBA")

stack_light = light_version(stack_dark)

# horizontal lockup: mark left, wordmark right (dark + light)
word = trim(crop(WORD, 6))
def horizontal(word_img):
    mh = 420
    m = mark.resize((round(mark.width * mh / mark.height), mh), Image.LANCZOS)
    ww = 760
    w = word_img.resize((ww, round(word_img.height * ww / word_img.width)),
                        Image.LANCZOS)
    canvas = Image.new("RGBA", (m.width + 56 + ww, mh), (0, 0, 0, 0))
    canvas.alpha_composite(m, (0, 0))
    canvas.alpha_composite(w, (m.width + 56, (mh - w.height) // 2))
    return trim(canvas, 4)

save(mark, "logo-mark.png")
save(stack_dark, "logo.png")                 # primary stacked lockup (dark bg)
save(stack_dark, "logo-lockup-dark.png")
save(stack_light, "logo-lockup-light.png")
save(horizontal(word), "logo-horizontal-dark.png")
save(horizontal(light_version(word)), "logo-horizontal-light.png")

# --- icons: mark centred on deep emerald, generous safe padding
def icon(size, rounded=True, pad_frac=0.13):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bgc = Image.new("RGBA", (size, size), (10, 46, 38, 255))
    if rounded:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle(
            [0, 0, size - 1, size - 1], radius=round(size * 0.22), fill=255)
        img.paste(bgc, (0, 0), mask)
    else:
        img.paste(bgc, (0, 0))
    inner = round(size * (1 - 2 * pad_frac))
    m = mark.copy()
    m.thumbnail((inner, inner), Image.LANCZOS)
    # slight sharpening helps tiny sizes stay readable
    if size <= 64:
        m = m.filter(ImageFilter.UnsharpMask(radius=1, percent=140, threshold=0))
    img.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return img

for s in (16, 32, 48, 180, 192, 512):
    save(icon(s, rounded=(s != 180)), f"icon-{s}.png")

# --- OG image + README banner: dark emerald gradient + stacked/horizontal
def gradient(w, h):
    top = np.array([13, 51, 42], dtype=np.float32)
    bot = np.array([6, 28, 23], dtype=np.float32)
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    arr = (top * (1 - t) + bot * t).repeat(w, axis=1)
    # soft radial glow behind centre
    yy, xx = np.mgrid[0:h, 0:w]
    d = ((xx - w / 2) / (w * 0.55)) ** 2 + ((yy - h / 2) / (h * 0.75)) ** 2
    glow = np.clip(1 - d, 0, 1) ** 2 * 26
    arr += glow[:, :, None] * np.array([1.0, 0.92, 0.62])
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

def font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

og = gradient(1200, 630)
lk = stack_dark.copy(); lk.thumbnail((760, 470), Image.LANCZOS)
og.alpha_composite(lk, ((1200 - lk.width) // 2, (630 - lk.height) // 2 - 18))
d = ImageDraw.Draw(og)
txt = "V I R T U A L   O F F I C E"
f = font(30)
tw = d.textlength(txt, font=f)
d.text(((1200 - tw) / 2, 630 - 74), txt, font=f, fill=(240, 205, 140, 255))
save(og.convert("RGB"), "og-image.png")

banner = gradient(1600, 520)
hz = horizontal(word)
hz.thumbnail((1180, 400), Image.LANCZOS)
banner.alpha_composite(hz, ((1600 - hz.width) // 2, (520 - hz.height) // 2 - 26))
d = ImageDraw.Draw(banner)
txt = "V I R T U A L   O F F I C E"
f = font(34)
tw = d.textlength(txt, font=f)
d.text(((1600 - tw) / 2, 520 - 84), txt, font=f, fill=(240, 205, 140, 255))
save(banner.convert("RGB"), "readme-banner.png")
print("done")
