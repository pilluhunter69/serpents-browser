#!/usr/bin/env python3
"""Creates every icon Chromium needs from the Serpents artwork and puts them in
overlay/, and the pictures of the installer. Run it after replacing the artwork.

  assets/logos/icon.png          the app icon (square, 1024 px)
  assets/logos/head.svg          the cobra head as one shape
  assets/logos/wordmark-plain.svg the word "Serpents"

Needs Pillow and rsvg-convert (package librsvg2-bin).
"""
import io
import re
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
LOGOS = ROOT / 'assets' / 'logos'
THEME = ROOT / 'overlay' / 'chrome' / 'app' / 'theme'
ICON = Image.open(LOGOS / 'icon.png').convert('RGBA')
SIZES = [16, 32, 48, 256]


def save(image, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)


def square(size):
    if size > 32:
        return ICON.resize((size, size), Image.LANCZOS)
    # Small icons get a larger cobra, or it would be hard to make out.
    big = 1024
    image = Image.new('RGBA', (big, big))
    ImageDraw.Draw(image).rounded_rectangle([0, 0, big - 1, big - 1], 200, fill=(11, 11, 11, 255))
    head = svg('head.svg', 740, '#FFFFFF')
    image.alpha_composite(head, ((big - head.width) // 2, (big - head.height) // 2 + 10))
    return image.resize((size, size), Image.LANCZOS)


def svg(name, height, color):
    text = (LOGOS / name).read_text().replace('#FFFFFF', color)
    png = subprocess.run(['rsvg-convert', '-h', str(height)], input=text.encode(),
                         capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(png)).convert('RGBA')


def ico(images, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    largest = max(images, key=lambda i: i.width)
    largest.save(path, format='ICO', sizes=[i.size for i in images],
                 append_images=[i for i in images if i is not largest])


def document(size, label=None):
    """A sheet of paper with the cobra on it, for web pages and PDF files."""
    big = 1024
    page = Image.new('RGBA', (big, big))
    draw = ImageDraw.Draw(page)
    left, top, right, bottom, fold = 160, 40, 864, 984, 210
    draw.polygon([(left, top), (right - fold, top), (right, top + fold), (right, bottom), (left, bottom)],
                 fill=(27, 27, 27, 255), outline=(90, 90, 90, 255), width=14)
    draw.polygon([(right - fold, top), (right - fold, top + fold), (right, top + fold)], fill=(90, 90, 90, 255))
    head = svg('head.svg', 360, '#FFFFFF')
    page.alpha_composite(head, ((big - head.width) // 2, 330))
    if label:
        font = ImageFont.truetype('DejaVuSans-Bold.ttf', 170)
        width = draw.textlength(label, font=font)
        draw.text(((big - width) / 2, 740), label, font=font, fill=(200, 200, 200, 255))
    return page.resize((size, size), Image.LANCZOS)


def wordmark(height, color):
    """Cobra and name side by side, padded to the size Chromium expects."""
    canvas = Image.new('RGBA', (round(height * 97 / 22), height))
    head = svg('head.svg', round(height * 0.72), color)
    word = svg('wordmark-plain.svg', round(height * 0.86), color)
    scale = min(1, (canvas.width - head.width - height * 0.2) / word.width)
    word = word.resize((round(word.width * scale), round(word.height * scale)), Image.LANCZOS)
    canvas.alpha_composite(head, (0, (height - head.height) // 2))
    canvas.alpha_composite(word, (round(head.width + height * 0.2), (height - word.height) // 2))
    return canvas


def installer_picture():
    """Upper part of the installer window, twice as large as it is shown."""
    canvas = Image.new('RGBA', (1040, 420))
    head = svg('head.svg', 170, '#FFFFFF')
    word = svg('wordmark-plain.svg', 120, '#FFFFFF')
    canvas.alpha_composite(head, ((canvas.width - head.width) // 2, 76))
    canvas.alpha_composite(word, ((canvas.width - word.width) // 2, 276))
    return canvas


def head_shape(canvas):
    """The cobra head in the middle of a square: a list of (command, numbers)."""
    text = (LOGOS / 'head.svg').read_text()
    width, height = map(float, re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', text).groups())
    margin = canvas / 16
    scale = (canvas - 2 * margin) / max(width, height)
    dx, dy = (canvas - width * scale) / 2, (canvas - height * scale) / 2
    shape = []
    for command, rest in re.findall(r'([MLCZz])([^MLCZz]*)', re.search(r' d="([^"]+)"', text).group(1)):
        values = [float(v) for v in re.findall(r'-?[\d.]+', rest)]
        step = {'M': 2, 'L': 2, 'C': 6}.get(command.upper())
        if step is None:
            shape.append(('Z', []))
            continue
        for i in range(0, len(values), step):
            shape.append((command.upper(), [f'{v * scale + (dx if k % 2 == 0 else dy):.2f}'.rstrip('0').rstrip('.') or '0'
                                            for k, v in enumerate(values[i:i + step])]))
    return shape


def vector_icon(canvas, path):
    """Chromium's own drawing format, used for small icons in the toolbar."""
    names = {'M': 'MOVE_TO', 'L': 'LINE_TO', 'C': 'CUBIC_TO', 'Z': 'CLOSE'}
    lines = ['// Serpents Browser', '// The cobra head, made by build/make_icons.py.', '',
             f'CANVAS_DIMENSIONS, {canvas},']
    for command, numbers in head_shape(canvas):
        lines.append(', '.join([names[command]] + [n + 'f' if '.' in n else n for n in numbers]) + ',')
    lines[-1] = lines[-1].rstrip(',')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text('\n'.join(lines) + '\n')


def head_path(canvas):
    """The same as the text of an SVG path."""
    return ''.join(command + ' '.join(numbers) for command, numbers in head_shape(canvas))


def grey(path):
    """Chromium's own small page icons are blue: keeps the shape, in light grey."""
    shape = Image.open(path).convert('RGBA').getchannel('A')
    image = Image.new('RGBA', shape.size, (200, 200, 200, 0))
    image.putalpha(shape)
    save(image, path)


def banner(size, color):
    """Cobra and name next to each other, as on chrome://version."""
    canvas = Image.new('RGBA', size)
    head = svg('head.svg', round(size[1] * 0.8), color)
    word = svg('wordmark-plain.svg', round(size[1] * 0.62), color)
    canvas.alpha_composite(head, (0, (size[1] - head.height) // 2))
    canvas.alpha_composite(word, (round(head.width + size[1] * 0.25), (size[1] - word.height) // 2))
    return canvas


def main():
    for size in (16, 24, 48, 64, 128, 256):
        save(square(size), THEME / 'chromium' / f'product_logo_{size}.png')
        if size != 16:
            save(square(size), THEME / 'chromium' / 'linux' / f'product_logo_{size}.png')
    save(svg('head.svg', 18, '#FFFFFF').resize((22, 18)), THEME / 'chromium' / 'product_logo_22_mono.png')
    for percent, factor in ((100, 1), (200, 2)):
        folder = THEME / f'default_{percent}_percent' / 'chromium'
        for size in (16, 32):
            save(square(size * factor), folder / f'product_logo_{size}.png')
        save(wordmark(22 * factor, '#1B1B1B'), folder / 'product_logo_name_22.png')
        save(wordmark(22 * factor, '#FFFFFF'), folder / 'product_logo_name_22_white.png')
    for size in (16, 32):
        save(square(size), THEME / 'default_100_percent' / 'chromium' / 'linux' / f'product_logo_{size}.png')

    win = THEME / 'chromium' / 'win'
    for name in ('chromium', 'app_list', 'omnibox_everywhere'):
        ico([square(s) for s in SIZES], win / f'{name}.ico')
    ico([document(s) for s in SIZES], win / 'chromium_doc.ico')
    ico([document(s, 'PDF') for s in SIZES], win / 'chromium_pdf.ico')
    save(square(600), win / 'tiles' / 'Logo.png')
    save(square(176), win / 'tiles' / 'SmallLogo.png')

    head = re.search(r' d="([^"]+)"', (LOGOS / 'head.svg').read_text()).group(1)
    width, height = map(float, re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', (LOGOS / 'head.svg').read_text()).groups())
    scale = 256 * 0.72 / width
    logo = (f'<svg viewBox="0 0 256 256" fill="none" xmlns="http://www.w3.org/2000/svg">'
            f'<rect width="256" height="256" rx="56" fill="#0B0B0B"/>'
            f'<path transform="translate({128 - width * scale / 2:.2f} {133 - height * scale / 2:.2f}) scale({scale:.5f})" d="{head}" fill="#fff"/></svg>\n')
    (THEME / 'chromium' / 'product_logo.svg').write_text(logo)

    for size, name in (
            (24, 'components/vector_icons/chromium/product.icon'),
            (16, 'components/vector_icons/chromium/product_refresh.icon'),
            (16, 'chrome/app/vector_icons/chrome_product.icon'),
            (24, 'components/omnibox/browser/vector_icons/chrome_product.icon'),
            (15, 'components/omnibox/browser/vector_icons/product_chrome_refresh_old.icon'),
            (32, 'components/omnibox/browser/vector_icons/product_old.icon'),
            (24, 'ui/message_center/vector_icons/chrome_product.icon'),
            (96, 'ui/message_center/vector_icons/product_old.icon')):
        vector_icon(size, ROOT / 'overlay' / name)

    # Chromium's own pages: logo in the header, in the menu and on chrome://version.
    drawing = '<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="{}" d="{}"/></svg>\n'
    images = ROOT / 'overlay' / 'ui' / 'webui' / 'resources' / 'images'
    images.mkdir(parents=True, exist_ok=True)
    (images / 'chrome_logo_dark.svg').write_text(drawing.format('#fff', head_path(24)))
    for percent, factor in ((100, 1), (200, 2)):
        folder = ROOT / 'overlay' / 'components' / 'resources' / f'default_{percent}_percent' / 'chromium'
        save(banner((171 * factor, 32 * factor), '#1B1B1B'), folder / 'product_logo.png')
        save(banner((171 * factor, 32 * factor), '#FFFFFF'), folder / 'product_logo_white.png')
        save(square(16 * factor), folder / 'favicon_product.png')
        mark = Image.new('RGBA', (16 * factor, 16 * factor))
        head = svg('head.svg', 12 * factor, '#FFFFFF')
        mark.alpha_composite(head, ((mark.width - head.width) // 2, (mark.height - head.height) // 2))
        save(mark, THEME / f'default_{percent}_percent' / 'common' / 'favicon_ntp.png')
    for path in sorted((ROOT / 'overlay').rglob('favicon_*.png')):
        if path.name != 'favicon_product.png':
            grey(path)

    ico([square(s) for s in SIZES], ROOT / 'installer' / 'installer.ico')
    save(installer_picture(), ROOT / 'installer' / 'installer.png')
    print('icons written to', ROOT / 'overlay', 'and', ROOT / 'installer')


if __name__ == '__main__':
    main()
