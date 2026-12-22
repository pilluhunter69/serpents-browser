#!/usr/bin/env python3
"""Draws assets/backgrounds/scales.svg, a snake skin for the new tab page."""
import math
from pathlib import Path

WIDTH, HEIGHT = 1920, 1080
STEP_X, STEP_Y = 92, 58


def scale(x, y, size):
    """One scale: round at the top, pointed at the bottom, with a ridge."""
    w, h = 46 * size, 74 * size
    shape = (f'M{x:.1f} {y + h:.1f}C{x - w * .45:.1f} {y + h * .72:.1f} {x - w:.1f} {y + h * .42:.1f} {x - w:.1f} {y:.1f}'
             f'L{x + w:.1f} {y:.1f}C{x + w:.1f} {y + h * .42:.1f} {x + w * .45:.1f} {y + h * .72:.1f} {x:.1f} {y + h:.1f}Z')
    ridge = f'M{x:.1f} {y + h * .2:.1f}L{x:.1f} {y + h * .82:.1f}'
    return shape, ridge


def main():
    parts = []
    rows = HEIGHT // STEP_Y + 3
    # From the bottom up, so each row covers the start of the one below.
    for row in range(rows, -2, -1):
        y = row * STEP_Y
        for column in range(-1, WIDTH // STEP_X + 2):
            x = column * STEP_X + (STEP_X / 2 if row % 2 else 0)
            # A band of light that winds across the skin like a snake.
            middle = HEIGHT / 2 + math.sin(x / 260) * 190
            light = math.exp(-((y + 30 - middle) / 210) ** 2)
            grey = round(13 + 25 * light)
            shape, ridge = scale(x, y, 1)
            edge = min(255, grey + 14)
            parts.append(f'<path d="{shape}" fill="#{grey:02x}{grey:02x}{grey:02x}" stroke="#060606" stroke-width="3"/>'
                         f'<path d="{ridge}" stroke="#{edge:02x}{edge:02x}{edge:02x}" stroke-width="1.5" stroke-linecap="round"/>')
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}" preserveAspectRatio="xMidYMid slice" fill="none">'
           f'<rect width="{WIDTH}" height="{HEIGHT}" fill="#0b0b0b"/>{"".join(parts)}</svg>\n')
    target = Path(__file__).resolve().parent.parent / 'assets' / 'backgrounds' / 'scales.svg'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(svg, encoding='utf-8')
    print(target, len(svg) // 1024, 'KB')


if __name__ == '__main__':
    main()
