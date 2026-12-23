"""Builds what the street events need: the lions and their band, and the police checkpoint: python3 tools/models/events.py."""
import os

import numpy as np
from PIL import Image

import fair
import lion
from kit import assemble
from lion import merged
from scan import Sheet, flat
from vehicles import write

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PLAIN = {"main": (255, 0, 0), "trim": (0, 255, 0), "pale": (0, 0, 255), "ink": (12, 12, 12), "one": (255, 255, 255)}


class Fair(Sheet):
    """The pictures of the events; those of the lions hold shares of three dyes instead of colours."""

    WIDE, TALL = 2048, 1024

    def save(self, folder):
        Image.fromarray(self.colour, "RGBA").save(os.path.join(folder, "events.webp"), quality=88, method=6, alpha_quality=85)
        Image.fromarray(self.shape).resize((self.WIDE // 2, self.TALL // 2), Image.LANCZOS).save(os.path.join(folder, "events_n.webp"), quality=85, method=6)


def main():
    sheet = Fair()
    face = lion.pictures(sheet)
    fair.pictures(sheet)
    for name, colour in PLAIN.items():
        sheet.want(name, 16, lambda size, colour=colour: flat(size, colour))
    print(f"the sheet is {sheet.pack():.0%} full")
    sheet.save(os.path.join(ROOT, "public", "art"))
    beast = lion.parts(sheet, face)
    meshes = assemble({name: (pieces, at) for name, (pieces, _, at) in beast.items()})
    meshes = {name: {**merged(m, *beast[name][1]), "at": m["at"]} for name, m in meshes.items()}
    for name, pieces in fair.parts(sheet).items():
        meshes |= assemble({name: (pieces, np.zeros(3))})
    loose = {"Silk": lion.silk(sheet), "Cuff": lion.cuff(sheet, np.random.default_rng(7))}
    meshes |= {name: {**m, "at": np.zeros(3)} for name, m in loose.items()}
    size = write(os.path.join(ROOT, "public", "models", "events.glb.gz"), meshes)
    print(", ".join(f"{k} {len(m['triangles'])}" for k, m in meshes.items()) + f" triangles, {size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
