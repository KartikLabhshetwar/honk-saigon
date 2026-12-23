"""Generates the named art jobs into tools/art/raw in parallel: generate.py [name ...]. Skips images that exist."""
import json, os, re, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw")
INK = "Style: bold hand-painted Vietnamese silkscreen street poster meets modern cartoon character design, chunky exaggerated shapes, big expressive head and hands, flat colour with one hard-edged shadow tone, dry-brush gouache texture, deep aubergine ink shadows. Palette: lacquer red, turmeric gold, jade green, enamel blue, warm cream, aubergine."
KEY = " Background: perfectly flat solid magenta #ff00ff, no gradient, no ground shadow. No pink or magenta on the subject. Whole subject inside frame with margin. No text, no logos."
C = dict(
 tuan="Tuan, cheeky lean Vietnamese motorbike-taxi driver, 32, small moustache, turmeric-gold open-face helmet over messy black hair, jade-green work jacket, cream tank top",
 aunty="Aunty Lan, round joyful Vietnamese street-food vendor, 52, woven conical palm-leaf hat with red chin ribbon, coral floral blouse, small gold earrings, rosy cheeks",
 student="Minh, skinny Vietnamese university student, 20, messy tall black hair, big square black glasses, white short-sleeve shirt, lacquer-red backpack straps",
 business="Mr. Hoang, stern Vietnamese office manager, 45, neat side-parted black hair, thin gold glasses, sharp jaw, sky-blue dress shirt, lacquer-red tie",
 grandma="Grandma Tu, tiny 75-year-old Vietnamese retired teacher, silver hair in a high bun, big round glasses, kind wrinkles, lavender silk blouse",
 tourist="Priya, cheerful Indian backpacker woman, 27, warm brown skin, lacquer-red cap, long thick black braid, turmeric-yellow t-shirt, jade-green backpack straps",
 chef="Chef Bao, big burly Vietnamese pho cook, 50, tall puffy white chef hat, thick black moustache, round cheeks, cream chef jacket, lacquer-red neckerchief",
)
POSE = dict(
 aunty="sitting sideways on an invisible seat, laughing, holding a bamboo basket of spring rolls up high with one hand, legs dangling",
 student="sprinting toward the left in panic, toast in his mouth, rolled architecture drawings flying out of his backpack",
 business="striding angrily toward the left, tapping his wristwatch, tie flying over his shoulder, brown briefcase tucked under his arm",
 grandma="standing, holding a net bag of oranges in one hand and waving a folded paper fan with the other, small slippers, sweet but suspicious smile",
 tourist="jumping with joy, one fist in the air, small video camera in the other hand, sneakers off the ground",
 chef="standing wide, proudly hugging a huge steaming steel pot of pho broth with both arms, belly laugh",
)
jobs = {"cast_tuan": "Original video game character key art: Tuan, a cheeky lean Vietnamese motorbike-taxi driver, 32, wide confident grin, small moustache, turmeric-gold open-face helmet pushed up over messy black hair, jade-green work jacket with rolled sleeves over cream tank top, riding a vintage jade and cream step-through motorbike with round headlight, low heroic three-quarter front view, one thumb on the horn. Style: bold hand-painted Vietnamese silkscreen street poster meets modern cartoon character design, chunky exaggerated shapes, big expressive head and hands, flat colour with one hard-edged shadow tone, dry-brush gouache texture, deep aubergine ink shadows. Palette: lacquer red, turmeric gold, jade green, enamel blue, warm cream, aubergine. Full figure and bike fully inside frame with margin. Background: perfectly flat solid magenta #ff00ff, no gradient, no ground. No text, no logos."}
for k, p in POSE.items():
    jobs[f"cast_{k}"] = f"Original video game character key art, full body: {C[k]}. Pose: {p}. Low heroic three-quarter view. {INK}{KEY}"
for k, c in C.items():
    jobs[f"mood_{k}"] = f"Expression sheet, exact 2x2 grid of four equal square panels, the same character in every panel, identical size and position, head and shoulders centred, three-quarter view facing left. Character: {c}. Top left: calm neutral. Top right: overjoyed laughing. Bottom left: terrified, eyes wide, mouth open. Bottom right: furious scowl. Each panel has the same plain flat warm cream background, no borders, no gaps, no text. {INK}"
LV = dict(
 morning="Saigon at sunrise: narrow street of tall thin pastel shophouses, cafe with tiny red plastic stools, first motorbikes, golden haze, tangled power lines",
 lunch="Saigon at noon: busy street-food lane, noodle stall steaming under striped awnings, crowd of scooters squeezing past, strong overhead sun, turquoise sky",
 monsoon="Saigon in a monsoon downpour: flooded street, motorbike riders in colourful flapping ponchos splashing, slanted rain, jade and blue-grey light, lit shop signs reflecting",
 neon="Saigon at night: wet boulevard, glowing blank neon signs in red, gold and blue, streams of scooter headlights, deep aubergine sky",
 festival="Tet lunar new year eve in Saigon: lion dance in the street, strings of red silk lanterns, yellow apricot blossoms, fireworks, cheering crowd",
 night="empty Saigon street at 3 am: one motorbike-taxi headlight beam far away, huge moon, sleeping shophouses, a street cat, long aubergine shadows",
 daily="a Saigon wall calendar page and alarm clock on a street cafe table with iced milk coffee, motorbike keys and a red lantern, morning light",
)
for k, s in LV.items():
    jobs[f"level_{k}"] = f"Wide vintage travel-poster illustration, no text anywhere, all signs blank. Scene: {s}. Dynamic low angle, strong foreground, middle and far depth, no main character. {INK.replace('character design, ', '').replace(', big expressive head and hands', '')}"
SH = dict(
 banhmi="banh mi sandwich shop: glass counter with baguettes, herbs, sauce bottles, bread piled in baskets",
 fruit="fruit shop: slanted crates full of mangoes, dragon fruit, oranges, watermelons, hanging bananas",
 cafe="coffee shop: dark interior with warm hanging bulbs, small red plastic stools, counter with coffee drippers and glasses",
 pho="noodle soup kitchen: big steaming steel pots, bowls stacked, hanging herbs, tiled wall, low steel tables",
 repair="motorbike repair shop: hanging tyres, tools on pegboard, a scooter on a stand, oil cans",
 tailor="fabric tailor shop: shelves of bright folded silk rolls, mannequin with an ao dai dress, sewing machine",
 lantern="lantern shop: dozens of silk lanterns in red, gold, blue and green hanging in rows, some glowing",
 grocery="corner grocery: shelves packed with colourful tins, jars, hanging snack strips, a cold drinks fridge, big rice sacks",
)
for k, s in SH.items():
    jobs[f"shop_{k}"] = f"Flat game texture: ground floor of an open Vietnamese shophouse, perfectly frontal orthographic elevation, zero perspective, fills the whole square edge to edge. {s}. Thin painted wall pillars at far left and right edges, open shutter box along the top, shop floor at the bottom edge. No people, no text, no awning, no sky, no pavement. Evenly lit. {INK.replace('character design, ', '').replace(', big expressive head and hands', '')}"
UP = dict(
 a="cream wall, double jade wooden shutters half open, iron balcony railing with potted plants",
 b="turmeric yellow wall, tall french doors with white stucco frame, balcony with laundry on a line",
 c="faded turquoise wall, two square windows with iron grilles, an air-conditioner unit, small plants",
 d="coral wall, arched window with white moulding, balcony with bougainvillea flowers spilling over",
 e="pale mint wall, wide modern sliding window, patterned breeze-block panel, water pipe",
 f="faded enamel-blue wall, three narrow louvred windows, a birdcage and a red lantern on a small balcony",
)
for k, s in UP.items():
    jobs[f"floor_{k}"] = f"Flat game texture: one upper floor of a narrow Vietnamese shophouse, perfectly frontal orthographic elevation, zero perspective, wall fills the whole square edge to edge, plain flat wall at all four borders so floors can stack vertically. {s}. No people, no text, no sky, no roof. Evenly lit. {INK.replace('character design, ', '').replace(', big expressive head and hands', '')}"
jobs["skyline"] = f"Wide poster illustration of the Saigon skyline seen across rooftops: a slim lotus-bud shaped glass skyscraper, a colonial clock-tower market hall, twin brick cathedral spires, tall thin pastel shophouses, palm trees, tangled power lines, all standing on one straight horizontal base line in the lower third. {INK.replace('character design, ', '').replace(', big expressive head and hands', '')} Background sky: perfectly flat solid magenta #ff00ff, no clouds. No text, no people."
jobs["side"] = f"Video game art, exact flat side profile facing right, zero perspective: Tuan, cheeky Vietnamese driver, moustache, gold open-face helmet, jade work jacket, on a vintage jade and cream step-through motorbike, two identical perfectly circular spoked wheels fully visible; tiny silver-bun grandma in lavender blouse and round glasses hugs him from the back seat, bag of oranges flying behind. {INK}{KEY}"

SCENE = INK.replace('character design, ', '').replace(', big expressive head and hands', '')
F = dict(
 tuan="young Vietnamese man, tan skin, cheeky, thick black brows, small thin moustache",
 aunty="round 52-year-old Vietnamese woman, warm tan skin, rosy cheeks, red lips, thin arched black brows",
 student="skinny 20-year-old Vietnamese man, light tan skin, big square black glasses, bushy black brows",
 business="stern 45-year-old Vietnamese man, tan skin, thin gold glasses, sharp straight black brows, light stubble",
 grandma="75-year-old Vietnamese grandmother, tan skin, kind wrinkles, big round brown glasses, thin silver brows",
 tourist="27-year-old Indian woman, warm brown skin, long lashes, full black brows, tiny nose stud",
 chef="burly 50-year-old Vietnamese man, ruddy tan skin, round red cheeks, thick black handlebar moustache, heavy black brows",
)
for k, s in F.items():
    jobs[f"face_{k}"] = f"Flat face texture map for a 3D game character. Exact 2x2 grid of four equal square panels with no borders or gaps. Each panel is completely filled edge to edge with one flat solid skin colour, and in the centre only the facial features painted perfectly front-facing and symmetrical: large eyes, brows, small nose, mouth. NO head outline, NO hair, NO ears, NO neck, NO hat, no background. Features same size and position in all panels. Person: {s}. Top left: calm smile. Top right: overjoyed laughing. Bottom left: terrified wide eyes, open mouth. Bottom right: furious scowl. Bold modern cartoon, thick clean aubergine ink lines, flat colour, minimal shading."
jobs["word_a"] = "Hand-painted game logo lettering, exactly two words on two lines: HONK on the first line, SAIGON on the second line. Chunky, bouncy, slightly slanted uphill, fat Vietnamese shop-sign brush letters with uneven baseline, warm cream faces with a few dry-brush strokes, thick lacquer-red 3D extrusion going down-left, dark aubergine outline. Letters overlap a little and fill the frame width. Nothing else in the image. Background perfectly flat solid magenta #ff00ff. No pink in the letters."
jobs["word_b"] = jobs["word_a"].replace("Nothing else in the image.", "The O of HONK is a round chrome motorbike headlight glowing turmeric gold with three short gold horn-blast strokes beside it. Nothing else.")
jobs["row_left"] = f"Poster illustration: a row of tall thin colourful Vietnamese shophouses with balconies, plants, striped awnings, blank signs and tangled power lines, seen in strong one-point perspective along the LEFT side of a street, tallest at the left edge of the image and receding smaller toward the right. Buildings and pavement only, no road, no people. {SCENE} Everything else: perfectly flat solid magenta #ff00ff sky and ground. No text."
jobs["row_right"] = jobs["row_left"].replace("LEFT side", "RIGHT side").replace("tallest at the left edge of the image and receding smaller toward the right", "tallest at the right edge of the image and receding smaller toward the left")
jobs["branch"] = f"Poster illustration: a leafy flame tree branch with bright orange-red blossoms and small green leaves, hanging into the picture from the top right corner toward the left, with one glowing lacquer-red silk lantern hanging from it by a string. {SCENE} Background perfectly flat solid magenta #ff00ff. No pink. No text."
jobs["cloud"] = f"Poster illustration: three separate big puffy stylised summer clouds, warm cream with one hard-edged soft peach shadow tone, flat bases, spread out with space between them, whole clouds inside frame. {SCENE.split('Palette')[0]} Background perfectly flat solid magenta #ff00ff. No text."
jobs["road"] = f"Poster illustration: empty asphalt Saigon street surface in one-point perspective seen from a very low angle, dashed cream lane line, a few orange petals, small puddle, warm late afternoon light, red and white painted kerb on both sides. The horizon is at the very top edge of the image, road fills the whole square. No buildings, no sky, no vehicles, no people, no text. {SCENE}"

def run(name):
    out = os.path.join(RAW, f"{name}.png")
    if os.path.exists(out): return f"{name} skip"
    p = jobs[name]
    if len(p) > 1000: return f"{name} TOO LONG {len(p)}"
    for attempt in range(3):
        r = subprocess.run(["composio", "execute", "GEMINI_GENERATE_IMAGE", "-d", json.dumps(dict(prompt=p))], capture_output=True, text=True)
        m = re.search(r'"s3url": "([^"]+)"', r.stdout)
        if m:
            urllib.request.urlretrieve(m.group(1), out)
            return f"{name} ok"
        err = (r.stdout + r.stderr)[-400:]
    return f"{name} FAIL {err}"
if __name__ == "__main__":
    os.makedirs(RAW, exist_ok=True)
    names = sys.argv[1:] or list(jobs)
    with ThreadPoolExecutor(18) as ex:
        for r in ex.map(run, names): print(r, flush=True)
