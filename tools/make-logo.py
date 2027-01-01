#!/usr/bin/env python3
"""Generate Nestwork logo 3 (N monogram + garden path + koi + leaf) assets.
Single source of truth: MARK svg fragment reused for every variant."""
import os
ROOT = os.path.join(os.path.dirname(__file__), '..', 'web')
ASSETS = os.path.join(ROOT, 'assets')
os.makedirs(ASSETS, exist_ok=True)

DEFS = '''<defs>
<linearGradient id="nw-em" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#14604a"/><stop offset="1" stop-color="#0a3527"/></linearGradient>
<linearGradient id="nw-path" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#1d7a58"/><stop offset="1" stop-color="#0e4a36"/></linearGradient>
<linearGradient id="nw-gold" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#f0cd8c"/><stop offset=".55" stop-color="#d9ae5f"/><stop offset="1" stop-color="#b98a3e"/></linearGradient>
<linearGradient id="nw-leaf" x1="0" y1="1" x2="1" y2="0">
<stop offset="0" stop-color="#1e8a54"/><stop offset="1" stop-color="#43c473"/></linearGradient>
<linearGradient id="nw-koi" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#f2762e"/><stop offset="1" stop-color="#d94f1e"/></linearGradient>
</defs>'''

# Mark drawn in a 240x240 box.
MARK = DEFS + '''
<g stroke-linejoin="round" stroke-linecap="round">
  <!-- left arched pillar -->
  <path d="M36 208 V92 Q36 36 90 36 V208 Z" fill="url(#nw-em)" stroke="url(#nw-gold)" stroke-width="6"/>
  <!-- right arched pillar -->
  <path d="M150 208 V92 Q150 36 204 36 V208 Z" fill="url(#nw-em)" stroke="url(#nw-gold)" stroke-width="6"/>
  <!-- garden path diagonal -->
  <path d="M52 66 L92 50 L196 182 L156 198 Z" fill="url(#nw-path)" stroke="url(#nw-gold)" stroke-width="6"/>
  <!-- stepping stones -->
  <g fill="#e8cf96" stroke="none">
    <ellipse cx="104" cy="112" rx="11" ry="5" transform="rotate(52 104 112)"/>
    <ellipse cx="126" cy="140" rx="12" ry="5.5" transform="rotate(52 126 140)"/>
    <ellipse cx="148" cy="168" rx="12" ry="5.5" transform="rotate(52 148 168)"/>
  </g>
  <!-- plants at pillar bases -->
  <g fill="none" stroke="#2f9e63" stroke-width="5">
    <path d="M52 200 q-4-26 6-40 M63 202 q2-24 14-34 M46 202 q-8-18-2-32"/>
    <path d="M166 200 q-4-26 6-40 M177 202 q2-24 14-34 M160 202 q-8-18-2-32"/>
  </g>
  <!-- koi swimming down the path -->
  <g>
    <path d="M96 62 q-16-14-30-12 q10 10 12 22 q-12 0-20 8 q16 6 32-2 Z" fill="#e85d24"/>
    <path d="M92 66 Q128 66 150 96 Q158 108 146 116 Q118 128 92 92 Q82 76 92 66 Z" fill="url(#nw-koi)"/>
    <path d="M104 78 q14 16 30 24 M98 88 q12 14 26 20" fill="none" stroke="#ffb27a" stroke-width="4"/>
    <path d="M118 108 q-4 14-16 20 q14 4 26-6 Z" fill="#f2762e"/>
    <circle cx="140" cy="104" r="4.5" fill="#fff8ec"/>
    <circle cx="141" cy="104" r="2.2" fill="#173f35"/>
  </g>
  <!-- leaf on top right -->
  <path d="M168 54 Q182 8 230 6 Q228 52 190 66 Q172 70 168 54 Z" fill="url(#nw-leaf)"/>
  <path d="M176 58 Q200 34 224 14" fill="none" stroke="#d9f2c8" stroke-width="4"/>
</g>'''

def svg(viewbox, body, extra=''):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}" {extra}>{body}</svg>\n'

def write(name, content):
    p = os.path.join(ASSETS, name)
    with open(p, 'w') as f: f.write(content)
    print(name, len(content))

# Mark only, transparent
write('logo-mark.svg', svg('0 0 240 240', MARK, 'role="img" aria-label="Nestwork logo"'))
# Favicon: mark on deep emerald rounded square
write('favicon.svg', svg('0 0 240 240',
    '<rect width="240" height="240" rx="52" fill="#0d2b23"/>' +
    f'<g transform="translate(24 24) scale(0.8)">{MARK}</g>'))
# Horizontal lockup, dark text (for light backgrounds)
def lockup(text_fill, sub_fill):
    return svg('0 0 660 240',
        f'<g>{MARK}</g>'
        f'<text x="272" y="138" font-family="Georgia, \'Times New Roman\', serif" font-size="92" font-weight="500" letter-spacing="1">'
        f'<tspan fill="#c99b4a">N</tspan><tspan fill="{text_fill}">estwork</tspan></text>'
        f'<text x="276" y="182" font-family="system-ui, sans-serif" font-size="25" letter-spacing="9" fill="{sub_fill}">VIRTUAL OFFICE</text>')
write('logo-lockup-light.svg', lockup('#173f35', '#7a6a45'))   # dark text
write('logo-lockup-dark.svg', lockup('#fff8ec', '#d9c491'))    # light text
# Stacked lockup for loading/entry (light text)
write('logo-stacked-dark.svg', svg('0 0 520 430',
    f'<g transform="translate(140 0)">{MARK}</g>'
    '<text x="260" y="342" text-anchor="middle" font-family="Georgia, \'Times New Roman\', serif" font-size="84" font-weight="500">'
    '<tspan fill="#f0cd8c">N</tspan><tspan fill="#fff8ec">estwork</tspan></text>'))
print('done')
