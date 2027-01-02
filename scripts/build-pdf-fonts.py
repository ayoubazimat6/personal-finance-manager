"""Fabrique les deux polices du relevé PDF à partir de la police de l'application (Hanken Grotesk, licence OFL).
Usage : pip install fonttools brotli && python3 scripts/build-pdf-fonts.py
"""
from pathlib import Path
from fontTools.merge import Merger
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FILES = ROOT / 'node_modules/@fontsource-variable/hanken-grotesk/files'
OUT = ROOT / 'src/assets/fonts'
CHARS = [*range(0x20, 0x7F), *range(0xA0, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20AC, 0x2212]

for name, weight in {'releve-regular': 420, 'releve-bold': 680}.items():
    parts = []
    for subset in ('latin', 'latin-ext'):
        font = instantiateVariableFont(TTFont(FILES / f'hanken-grotesk-{subset}-wght-normal.woff2'), {'wght': weight})
        font.flavor = None
        for tag in ('STAT', 'GDEF', 'GPOS', 'GSUB', 'avar', 'MVAR', 'HVAR'):
            if tag in font: del font[tag]
        path = Path(f'/tmp/{name}-{subset}.ttf'); font.save(path); parts.append(str(path))
    merged = Merger().merge(parts)
    options = Options(); options.hinting = False; options.notdef_outline = True; options.name_IDs = [0, 1, 2, 4, 6, 13, 14]
    subsetter = Subsetter(options); subsetter.populate(unicodes=CHARS); subsetter.subset(merged)
    merged.save(OUT / f'{name}.ttf')
    cmap = merged.getBestCmap()
    print(name, (OUT / f'{name}.ttf').stat().st_size, 'absents:', [hex(c) for c in CHARS if c not in cmap][:12])
    # Chiffres de largeur fixe : les colonnes de montants s'alignent.
    assert len({merged['hmtx'][cmap[c]][0] for c in range(0x30, 0x3A)}) == 1
