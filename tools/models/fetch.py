"""Downloads the openly licensed sources that the model tools read: python3 tools/models/fetch.py [people] [props] [petals] [skins] [skies]."""
import io
import json
import os
import subprocess
import sys
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.environ.get("MODEL_SOURCE", os.path.join(HERE, "source"))
BLENDER = os.environ.get("BLENDER", "/Applications/Blender.app/Contents/MacOS/Blender")
AGENT = {"User-Agent": "game-asset-build"}
PACKS = "https://files2.makehumancommunity.org/asset_packs/{0}/{0}_cc0.zip"
MPFB = "https://codeload.github.com/makehumancommunity/mpfb2/zip/{0}"
MPFB_VERSION = "30c159e4632ce72a6c0c6ec9650987cf432608cc"
ROCKETBOX_VERSION = "0943055db6ec570bcef9f2c8b41c9e5467c808f9"
ROCKETBOX_LIST = f"https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/{ROCKETBOX_VERSION}?recursive=1"
ROCKETBOX_FILE = f"https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/{ROCKETBOX_VERSION}/"
HAVEN = "https://api.polyhaven.com/files/{0}"
PART = 1 << 21

PROPS = """exterior_aircon_unit rollershutter_door plastic_monobloc_chair_01 plastic_crate_01 plastic_crate_02 plastic_crate_03 potted_plant_01 potted_plant_02 potted_plant_04
pachira_aquatica_01 anthurium_botany_01 calathea_orbifolia_01 fern_02 periwinkle_plant tree_small_02 wicker_basket_01 wicker_basket_02 utility_box_01 utility_box_02 trashbag
cardboard_box_01 wooden_crate_01 steel_frame_shelves_01 ceiling_fan mounted_fluorescent_lights small_lpg_tank old_tyre covered_car bananas food_apple_01 food_lime_01
food_pears_asian_01 food_lychee_01 food_pomegranate_01 food_avocado_01 plastic_jerrycan metal_tool_chest metal_stool_02 brass_pot_01 croissant planter_pot_clay plastic_thermos
rusted_wheel_rim_01 plastic_broom Television_01 wall_clock security_camera_01""".split()

PETALS = "dandelion_01 flower_gazania leipoldtia_schultzei shrub_sorrel_01".split()

CLOTHES = """male_casualsuit01 male_casualsuit03 male_casualsuit05 male_casualsuit06 male_elegantsuit01 female_casualsuit01 female_casualsuit02 female_elegantsuit01 shoes03 shoes04 shoes05""".split()
HEADS = """Business_Female_01 Business_Female_03 Business_Male_02 Business_Male_07 Female_Adult_01 Female_Adult_03 Female_Adult_11 Male_Adult_09 Male_Adult_10 Male_Adult_14
Male_Adult_17 Sports_Female_02""".split()
HEAD_FILES = ("_facial.fbx", "_head_color.tga", "_head_normal.tga", "_opacity_color.tga")
WANTED = {
    "makehuman_system_assets": ("packs", [
        *(f"clothes/{n}/" for n in CLOTHES), *(f"skins/{age}_asian_{sex}/" for age in ("young", "middleage", "old") for sex in ("male", "female")),
    ]),
    "glasses01": ("packs/more", ["clothes/spamrakuen_tbm_glasses_frames_01/", "clothes/toigo_round_glasses_leopard/"]),
    "shoes01": ("packs/more", ["clothes/toigo_ballet_flats/"]),
}

SKIES = """table_mountain_2_puresky kloofendal_48d_partly_cloudy_puresky overcast_soil_puresky qwantani_dusk_2_puresky industrial_sunset_puresky qwantani_moonrise_puresky
belfast_sunset_puresky sunflowers_puresky kloofendal_overcast_puresky kloppenheim_07_puresky qwantani_night_puresky""".split()

SKINS = """interior_tiles floor_tiles_06 brown_floor_tiles terrazzo_tiles long_white_tiles painted_plaster_wall painted_metal_shutter rusted_shutter corrugated_iron_02 rusty_corrugated_iron
wood_table_worn plywood wood_cabinet_worn_long floral_jacquard fabric_pattern_05 fabric_pattern_07 quatrefoil_jacquard_fabric book_pattern concrete_wall_008 bamboo_wall
decrepit_wallpaper""".split()


def read(url, first=None, last=None):
    """The bytes of a file, or of one part of it, with a few tries."""
    span = {} if first is None else {"Range": f"bytes={first}-{last}"}
    for turn in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={**AGENT, **span}), timeout=60) as reply:
                return reply.read()
        except OSError:
            if turn == 4:
                raise


class Far(io.RawIOBase):
    """A file on a server that can be read in places without downloading all of it."""

    def __init__(self, url):
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD", headers=AGENT), timeout=60) as reply:
            self.url, self.size, self.at = reply.geturl(), int(reply.headers["Content-Length"]), 0

    def readable(self):
        return True

    seekable = readable

    def seek(self, to, whence=0):
        self.at = to + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, out):
        data = read(self.url, self.at, min(self.at + len(out), self.size) - 1) if self.at < self.size else b""
        out[:len(data)] = data
        self.at += len(data)
        return len(data)


def unpack(archive, folder, wanted, inside=""):
    """Saves the files of an archive whose names start with one of the wanted ones, unless they are here already."""
    for item in archive.infolist():
        name = item.filename.removeprefix(inside)
        path = os.path.join(SOURCE, folder, name)
        if item.is_dir() or not name.startswith(tuple(wanted)) or name.endswith((".thumb", ".mhw")) or (os.path.exists(path) and os.path.getsize(path) == item.file_size):
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + ".part", "wb") as f:
            f.write(archive.read(item))
        os.replace(path + ".part", path)


def people():
    """MakeHuman's body, its shapes and its public-domain clothes and skins."""
    unpack(zipfile.ZipFile(io.BytesIO(read(MPFB.format(MPFB_VERSION)))), "mpfb", ("3dobjs/", "targets/", "rigs/"), f"mpfb2-{MPFB_VERSION}/src/mpfb/data/")
    for pack, (folder, wanted) in WANTED.items():
        unpack(zipfile.ZipFile(io.BufferedReader(Far(PACKS.format(pack)), PART)), folder, wanted)
        print("saved", pack, flush=True)


def save(url, path, size, pool):
    """Downloads a file in parts, unless it is already here in full."""
    if os.path.exists(path) and os.path.getsize(path) == size:
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    spans = [(a, min(a + PART, size) - 1) for a in range(0, size, PART)]
    parts = list(pool.map(lambda s: read(url, *s), spans))
    with open(path + ".part", "wb") as f:
        f.write(b"".join(parts))
    os.replace(path + ".part", path)


def heads():
    """Microsoft's Rocketbox people, whose photographed heads Blender takes apart."""
    with ThreadPoolExecutor(12) as parts:
        for item in json.loads(read(ROCKETBOX_LIST))["tree"]:
            folder, file = os.path.split(item["path"])
            name = os.path.basename(os.path.dirname(folder))
            if folder.startswith("Assets/") and name in HEADS and file.endswith(HEAD_FILES):
                save(ROCKETBOX_FILE + item["path"], os.path.join(SOURCE, "rocketbox", name, file), item["size"], parts)
    folders = [os.path.join(SOURCE, "rocketbox", name) for name in HEADS]
    subprocess.run([BLENDER, "-b", "--factory-startup", "-P", os.path.join(HERE, "avatars.py"), "--", *folders], check=True)


def haven(names, folder, pick):
    """Saves the files that `pick` chooses for each Poly Haven asset."""
    with ThreadPoolExecutor(12) as parts, ThreadPoolExecutor(4) as jobs:
        def one(name):
            for path, file in pick(name, json.loads(read(HAVEN.format(name)))):
                save(file["url"], os.path.join(SOURCE, folder, path), file["size"], parts)
            print("saved", name, flush=True)

        list(jobs.map(one, names))


def model_files(name, files):
    main = files["gltf"]["1k"]["gltf"]
    return [(f"{name}/{name}.gltf", main)] + [(f"{name}/{path}", file) for path, file in main["include"].items()]


def petal_files(name, files):
    return [(f"{name}_{short}.png", files[key]["1k"]["png"]) for key, short in (("Diffuse", "colour"), ("Alpha", "cut")) if key in files]


def skin_files(name, files):
    colour = next(k for k in ("Diffuse", "col_1", "col_01", "col1") if k in files)
    return [(f"{name}_{short}.jpg", files[key]["1k"]["jpg"]) for key, short in ((colour, "colour"), ("nor_gl", "bend"), ("arm", "arm"))]


def main(kinds):
    if "people" in kinds:
        people()
        heads()
    if "props" in kinds:
        haven(PROPS, "props", model_files)
    if "petals" in kinds:
        haven(PETALS, "petals", petal_files)
    if "skins" in kinds:
        haven(SKINS, "skins", skin_files)
    if "skies" in kinds:
        haven(SKIES, "skies", lambda name, files: [(f"{name}.hdr", files["hdri"]["4k"]["hdr"])])


if __name__ == "__main__":
    main(sys.argv[1:] or ["people", "props", "petals", "skins", "skies"])
