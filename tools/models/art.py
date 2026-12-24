"""Draws the printed things of the street: shop signs, packets, curtains behind glass and menu boards."""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, zoom

FONTS = "/System/Library/Fonts/"
FACES = {
    "wide": ("Avenir.ttc", 2), "bold": ("Supplemental/Arial Bold.ttf", 0), "tight": ("HelveticaNeue.ttc", 9), "round": ("Avenir Next.ttc", 0), "plain": ("HelveticaNeue.ttc", 1),
    "book": ("Supplemental/Baskerville.ttc", 1), "roman": ("Supplemental/Times New Roman Bold.ttf", 0), "marker": ("MarkerFelt.ttc", 1), "type": ("Supplemental/AmericanTypewriter.ttc", 2), "small": ("HelveticaNeue.ttc", 10),
}
SIGNS = [
    ("BÁNH MÌ LAN", "Thịt nguội · Chả cá · Ốp la · Pa-tê", "red"), ("BÁNH MÌ 37", "Nóng giòn cả ngày", "yellow"), ("BÁNH MÌ CÔ BA", "Bánh mì · Xôi mặn · Sữa đậu nành", "sky"),
    ("TRÁI CÂY TƯƠI", "Xoài · Bưởi · Thanh long · Măng cụt", "green"), ("SINH TỐ MÁT", "Nước ép · Trái cây dĩa · Yaourt", "orange"), ("TRÁI CÂY MIỆT VƯỜN", "Sỉ và lẻ · Giao tận nhà", "leaf"),
    ("CÀ PHÊ SÀI GÒN", "Cà phê phin · Trà đá · Nước mía", "coffee"), ("CÀ PHÊ SỮA ĐÁ", "Mở cửa từ 5 giờ sáng", "cream"), ("CÀ PHÊ VỈA HÈ", "Đen đá · Bạc xỉu · Trà tắc", "black"),
    ("PHỞ BẢO", "Phở bò gia truyền · Tái nạm gầu gân", "red"), ("PHỞ GÀ NGON", "Phở gà · Miến gà · Gỏi gà", "white"), ("BÚN BÒ HUẾ", "Bún bò · Bún riêu · Hủ tiếu", "yellow"),
    ("SỬA XE TUẤN", "Vá vỏ · Thay nhớt · Rửa xe", "blue"), ("RỬA XE 24H", "Rửa xe · Thay nhớt · Bơm hơi", "sky"), ("VÁ VỎ XE HÙNG", "Xe số · Xe tay ga · Xe đạp", "white"),
    ("VẢI LỤA HOA", "Lụa · Gấm · Nhung · Vải may sẵn", "rose"), ("MAY ÁO DÀI", "Nhận may gấp · Cho thuê áo cưới", "wine"), ("NHÀ MAY THANH", "Âu phục · Đồng phục · Sửa đồ", "black"),
    ("ĐÈN LỒNG", "Lồng đèn · Hoa giấy · Đồ trang trí", "red"), ("QUÀ TẾT", "Bánh kẹo · Mứt · Bao lì xì", "wine"), ("VĂN PHÒNG PHẨM", "Tập vở · Photo · In màu", "blue"),
    ("TẠP HÓA MAI", "Gạo · Mì gói · Nước ngọt · Bột giặt", "green"), ("TẠP HÓA TÚ", "Bia · Nước đá · Thuốc lá · Card", "orange"), ("TẠP HÓA BÀ SÁU", "Bán sỉ và lẻ", "sky"),
    ("TIỆM HỚT TÓC", "Cắt · Uốn · Nhuộm · Gội đầu", "white"), ("ĐIỆN TỬ HÙNG", "Sửa tivi · Máy lạnh · Quạt", "blue"), ("CƠ KHÍ THÀNH", "Cửa sắt · Mái tôn · Inox", "steel"),
    ("NHÀ THUỐC AN", "Thuốc tây · Dụng cụ y tế", "clinic"), ("NHA KHOA CƯỜI", "Trám răng · Niềng răng · Tẩy trắng", "white"), ("ĐIỆN THOẠI MINH", "Mua bán · Sửa chữa · Phụ kiện", "yellow"),
]
LOOKS = {
    "red": ((176, 24, 26), (140, 12, 18), (255, 236, 96), (255, 255, 255), "tight"), "yellow": ((248, 206, 44), (236, 172, 22), (190, 18, 22), (30, 60, 140), "wide"), "sky": ((52, 140, 200), (24, 92, 164), (255, 255, 255), (255, 232, 90), "bold"),
    "green": ((28, 122, 62), (12, 88, 44), (255, 255, 255), (255, 234, 80), "tight"), "orange": ((240, 118, 26), (216, 70, 18), (255, 255, 255), (255, 244, 170), "round"), "leaf": ((236, 240, 222), (214, 228, 190), (20, 112, 48), (186, 30, 30), "bold"),
    "coffee": ((52, 32, 22), (36, 21, 14), (226, 186, 116), (238, 222, 196), "book"), "cream": ((238, 226, 198), (224, 206, 170), (84, 44, 26), (150, 40, 30), "type"), "black": ((26, 26, 28), (18, 18, 20), (240, 236, 226), (214, 176, 92), "roman"),
    "white": ((240, 240, 236), (224, 226, 226), (196, 22, 28), (24, 62, 140), "tight"), "blue": ((22, 58, 134), (12, 38, 100), (255, 255, 255), (255, 214, 40), "bold"), "rose": ((206, 58, 112), (168, 32, 88), (255, 246, 236), (255, 226, 150), "book"),
    "wine": ((112, 14, 28), (84, 8, 22), (246, 208, 108), (250, 236, 210), "roman"), "steel": ((90, 98, 106), (66, 74, 82), (255, 255, 255), (255, 208, 60), "tight"), "clinic": ((250, 252, 250), (232, 242, 236), (10, 128, 76), (10, 128, 76), "bold"),
}
BLADES = [("PHỞ", "red"), ("CÀ PHÊ", "coffee"), ("KARAOKE", "rose"), ("BIA HƠI", "yellow"), ("LẨU", "red"), ("CHÈ", "green"), ("HỚT TÓC", "white"), ("KHÁCH SẠN", "blue"), ("NHÀ NGHỈ", "wine"), ("CƠM TẤM", "orange"), ("NHA KHOA", "sky"), ("ỐC", "black"), ("SPA", "rose"), ("INTERNET", "blue"), ("THUỐC TÂY", "clinic"), ("VÀNG BẠC", "yellow")]


def face(name, size):
    path, index = FACES[name]
    return ImageFont.truetype(FONTS + path, int(size), index=index)


def fitted(name, text, wide, tall):
    """The largest letters that let a text fill a space, from a font that has every one of them."""
    font = face(name, 40)
    unknown = bytes(font.getmask("\U0010FFFD"))
    missing = [c for c in text if c != " " and bytes(font.getmask(c)) == unknown]
    if missing:
        raise SystemExit(f"{name} cannot write {''.join(missing)}")
    size = tall * 1.5
    x0, y0, x1, y1 = face(name, size).getbbox(text)
    return face(name, size * min(wide / (x1 - x0), tall / (y1 - y0)))


def centred(d, x, y, text, font, **k):
    x0, y0, x1, y1 = font.getbbox(text)
    d.text((x - (x0 + x1) / 2, y - (y0 + y1) / 2), text, font=font, **k)


def noise(rng, tall, wide, coarse):
    """Smooth random numbers around zero."""
    n = zoom(rng.standard_normal((max(2, tall // coarse + 2), max(2, wide // coarse + 2))), coarse, order=1)[:tall, :wide]
    return n


def aged(image, rng, fade=0.16):
    """Lets sun, rain and dust work on a clean print."""
    a = np.asarray(image.convert("RGB")).astype(float) / 255
    tall, wide = a.shape[:2]
    grey = a.mean(-1, keepdims=True)
    a = a + (grey - a) * fade + (1 - a) * fade * 0.22
    runs = gaussian_filter(rng.standard_normal((1, wide)), (0, 2.5)) * 2.2 * np.linspace(1, 0.25, tall)[:, None]
    dirt = np.clip(0.5 + 0.35 * noise(rng, tall, wide, 24) + 0.3 * runs, 0, 1) * 0.2
    edge = np.minimum(np.minimum(*np.meshgrid(np.minimum(np.arange(wide), np.arange(wide)[::-1]), np.minimum(np.arange(tall), np.arange(tall)[::-1]))), 14) / 14
    a = a * (1 - dirt[..., None]) + np.array([0.23, 0.19, 0.15]) * dirt[..., None]
    a *= (0.86 + 0.14 * edge)[..., None]
    return Image.fromarray((np.clip(a + rng.standard_normal(a.shape) * 0.008, 0, 1) * 255).astype(np.uint8))


def shaded_ground(wide, tall, top, low):
    k = np.linspace(0, 1, tall)[:, None, None]
    return Image.fromarray(np.broadcast_to(np.array(top) * (1 - k) + np.array(low) * k, (tall, wide, 3)).astype(np.uint8).copy())


def sign(text, line, look, k, wide, tall, rng):
    """One shop sign, drawn at twice its size."""
    w, h = wide * 2, tall * 2
    top, low, ink, second, font = LOOKS[look]
    im = shaded_ground(w, h, top, low)
    d = ImageDraw.Draw(im)
    dark = sum(top) < 330
    band = k % 3 != 2
    if k % 4 == 1:
        for s in range(-h, w, 34):
            d.line((s, h, s + h, 0), fill=tuple(int(c * 0.94) for c in top), width=10)
    if look == "clinic":
        for x in (h * 0.42, w - h * 0.42):
            d.rectangle((x - 26, h * 0.42 - 80, x + 26, h * 0.42 + 80), fill=ink)
            d.rectangle((x - 80, h * 0.42 - 26, x + 80, h * 0.42 + 26), fill=ink)
    room = w * (0.72 if look == "clinic" else 0.86)
    big = fitted(font, text, room, h * (0.44 if band else 0.5))
    x, y = w / 2, h * (0.355 if band else 0.4)
    if dark or look in ("orange", "sky"):
        centred(d, x + 5, y + 6, text, big, fill=tuple(int(c * 0.45) for c in low))
        centred(d, x, y, text, big, fill=ink)
    else:
        centred(d, x, y, text, big, fill=ink, stroke_width=5 if k % 2 else 0, stroke_fill=(255, 255, 255))
    if band:
        deep = dark or sum(ink) > 600
        strip = tuple(int(c * 0.62) for c in low) if deep else ink
        d.rectangle((0, h * 0.67, w, h * 0.985), fill=strip)
        centred(d, w / 2, h * 0.76, line, fitted("small", line, w * 0.8, h * 0.115), fill=(255, 255, 255) if not deep else second)
        place = f"Hẻm {(k * 37) % 290 + 5} · Phường {k % 12 + 1} · Sài Gòn"
        centred(d, w / 2, h * 0.88, place, fitted("small", place, w * 0.46, h * 0.075), fill=(236, 236, 230))
    else:
        centred(d, w / 2, h * 0.84, line, fitted("round", line, w * 0.74, h * 0.13), fill=second)
    d.rectangle((3, 3, w - 4, h - 4), outline=tuple(int(c * 0.7) for c in low), width=6)
    if k % 3 == 0:
        d.rectangle((16, 16, w - 17, h - 17), outline=second, width=4)
    return aged(im.resize((wide, tall), Image.LANCZOS), rng, 0.08 + 0.2 * rng.random())


def blade(text, look, wide, tall, rng):
    """A tall sign that sticks out over the pavement, its letters one below the other."""
    w, h = wide * 2, tall * 2
    top, low, ink, second, font = LOOKS[look]
    im = shaded_ground(w, h, top, low)
    d = ImageDraw.Draw(im)
    letters = [c for c in text if c != " "]
    step = min((h - 90) / len(letters), w * 1.02)
    fitted(font, "".join(letters), w, h)
    size = face(font, step * 0.8)
    for i, c in enumerate(letters):
        y = h / 2 + (i - (len(letters) - 1) / 2) * step
        d.text((w / 2, y), c, font=size, fill=ink, anchor="mm")
    d.rectangle((10, 10, w - 11, h - 11), outline=second, width=6)
    return aged(im.resize((wide, tall), Image.LANCZOS), rng, 0.1)


def signs(path):
    """The sheet of shop signs, three for each kind of shop, with the tall ones below."""
    rng = np.random.default_rng(12)
    sheet = Image.new("RGB", (2048, 2048), (90, 90, 90))
    for k, (text, line, look) in enumerate(SIGNS):
        sheet.paste(sign(text, line, look, k, 682, 153, rng), (k % 3 * 682 + k % 3, k // 3 * 153))
    for k, (text, look) in enumerate(BLADES):
        sheet.paste(blade(text, look, 128, 512, rng), (k * 128, 1536))
    sheet.save(path, quality=84, method=6)


WORDS = ("MÌ GÓI", "TRÀ", "SỮA", "KẸO DỪA", "BÁNH", "NƯỚC MẮM", "ĐƯỜNG", "MUỐI", "GẠO", "XÀ BÔNG", "CÀ PHÊ", "TƯƠNG ỚT", "DẦU ĂN", "BỘT GIẶT", "HẠT DƯA", "MỨT", "NHANG", "SỮA CHUA", "CHÁO", "SNACK")


def labels(size):
    """Eight rows of eight packets with made-up names."""
    rng = np.random.default_rng(5)
    big = Image.new("RGB", (1024, 1024))
    hues = [(200, 30, 34), (240, 170, 30), (30, 110, 60), (24, 70, 150), (236, 236, 228), (230, 96, 30), (120, 30, 90), (60, 150, 170), (246, 220, 120), (90, 54, 34)]
    for k in range(64):
        a, b, c = (hues[i] for i in rng.choice(len(hues), 3, replace=False))
        im = shaded_ground(128, 128, a, tuple(int(v * 0.8) for v in a))
        d = ImageDraw.Draw(im)
        kind = k % 4
        if kind == 0:
            d.ellipse((14, 44, 114, 144), fill=b)
        elif kind == 1:
            d.polygon([(0, 78), (128, 48), (128, 128), (0, 128)], fill=b)
        elif kind == 2:
            d.rectangle((0, 38, 128, 84), fill=b)
        else:
            d.rounded_rectangle((12, 12, 116, 70), 12, fill=b)
        word = WORDS[k % len(WORDS)]
        y = 60 if kind == 2 else 34 if kind in (1, 3) else 26
        centred(d, 64, y, word, fitted("wide" if k % 2 else "tight", word, 100, 24), fill=(255, 255, 255) if sum(b if kind in (2, 3) else a) < 420 else (150, 16, 20))
        for j in range(3):
            d.line((20, 98 + j * 7, 20 + int(rng.integers(40, 88)), 98 + j * 7), fill=c, width=3)
        big.paste(im, (k % 8 * 128, k // 8 * 128))
    return np.asarray(big.resize((size, size), Image.LANCZOS)), rough(size, 95)


def rough(size, level):
    shape = np.full((size, size, 3), 128, np.uint8)
    shape[..., 2] = level
    return shape


def curtains(size):
    """What is seen through eight windows: folds of cloth, blinds and dim rooms."""
    rng = np.random.default_rng(9)
    out = np.zeros((size, size, 3))
    w, h = size // 4, size // 2
    x, y = np.linspace(0, 1, w)[None], np.linspace(0, 1, h)[:, None]
    tones = [(0.72, 0.66, 0.52), (0.46, 0.16, 0.13), (0.30, 0.42, 0.50), (0.66, 0.62, 0.56), (0.55, 0.42, 0.20), (0.24, 0.34, 0.26), (0.60, 0.60, 0.58), (0.35, 0.28, 0.24)]
    for k in range(8):
        room = 0.045 + 0.035 * (1 - y) + 0.02 * np.abs(noise(rng, h, w, 32))
        image = np.repeat(np.broadcast_to(room, (h, w))[..., None], 3, -1) * [1.0, 0.94, 0.84]
        fold = 0.68 + 0.2 * np.sin(x * (34 + 9 * (k % 3)) + 1.4 * np.sin(x * 9 + k)) + 0.1 * np.sin(x * 77 + k) - 0.06 * y
        cloth = np.broadcast_to(fold, (h, w))[..., None] * np.array(tones[k])
        if k % 4 == 3:
            slat = 0.55 + 0.4 * ((y * 30) % 1)
            drop = 0.45 + 0.4 * (k > 4)
            image = np.where((y < drop)[..., None], np.broadcast_to(slat, (h, w))[..., None] * np.array(tones[k]), image)
        else:
            gap = [0.0, 0.34, 0.2, 0, 0.5, 0.12, 0.28, 0][k]
            image = np.where((np.abs(x - 0.5 - 0.06 * np.sin(y * 5 + k)) > gap / 2)[..., None], cloth, image)
        r, c = divmod(k, 4)
        out[r * h:(r + 1) * h, c * w:(c + 1) * w] = image
    return (np.clip(out, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8), rough(size, 18)


def boards(size):
    """Four things for walls: a price list, a calendar, a drinks poster and a notice sheet."""
    half = size // 2
    big = Image.new("RGB", (size * 2, size * 2), (240, 238, 228))
    d = ImageDraw.Draw(big)
    n = half * 2
    d.rectangle((0, 0, n, n), fill=(244, 242, 232))
    d.rectangle((0, 0, n, n * 0.2), fill=(180, 22, 26))
    centred(d, n / 2, n * 0.1, "THỰC ĐƠN", fitted("tight", "THỰC ĐƠN", n * 0.7, n * 0.12), fill=(255, 240, 120))
    for i, (dish, cost) in enumerate((("Tô nhỏ", "35.000"), ("Tô lớn", "45.000"), ("Đặc biệt", "60.000"), ("Trứng chần", "10.000"), ("Trà đá", "3.000"), ("Nước ngọt", "12.000"))):
        y = n * (0.28 + i * 0.118)
        d.text((n * 0.07, y), dish, font=face("plain", n * 0.072), fill=(24, 40, 96), anchor="lm")
        d.text((n * 0.93, y), cost, font=face("plain", n * 0.072), fill=(176, 22, 24), anchor="rm")
    d.rectangle((n, 0, 2 * n, n), fill=(238, 226, 206))
    d.rectangle((n * 1.12, n * 0.06, n * 1.88, n * 0.5), fill=(196, 60, 52))
    d.polygon([(n * 1.12, n * 0.5), (n * 1.4, n * 0.2), (n * 1.62, n * 0.42), (n * 1.74, n * 0.3), (n * 1.88, n * 0.5)], fill=(60, 110, 84))
    centred(d, n * 1.5, n * 0.68, "24", fitted("wide", "24", n * 0.4, n * 0.22), fill=(190, 20, 24))
    centred(d, n * 1.5, n * 0.88, "THÁNG CHẠP", fitted("plain", "THÁNG CHẠP", n * 0.5, n * 0.06), fill=(30, 30, 34))
    d.rectangle((0, n, n, 2 * n), fill=(16, 84, 60))
    d.rounded_rectangle((n * 0.36, n * 1.2, n * 0.64, n * 1.72), 40, fill=(226, 160, 60))
    d.rectangle((n * 0.36, n * 1.2, n * 0.64, n * 1.3), fill=(250, 246, 230))
    centred(d, n / 2, n * 1.1, "TRÀ ĐÁ · NƯỚC MÍA", fitted("tight", "TRÀ ĐÁ · NƯỚC MÍA", n * 0.86, n * 0.09), fill=(255, 238, 150))
    centred(d, n / 2, n * 1.86, "MÁT LẠNH", fitted("wide", "MÁT LẠNH", n * 0.7, n * 0.11), fill=(255, 255, 255))
    d.rectangle((n, n, 2 * n, 2 * n), fill=(236, 236, 230))
    for i in range(9):
        d.rectangle((n * 1.1, n * (1.12 + i * 0.09), n * (1.5 + 0.36 * ((i * 7) % 5) / 5), n * (1.15 + i * 0.09)), fill=(70, 72, 78))
    return np.asarray(aged(big.resize((size, size), Image.LANCZOS), np.random.default_rng(2), 0.12)), rough(size, 120)


def weathered(image, rng, bare=0.92):
    """Wall paint after many rainy seasons: faded, streaked, and flaked off down to the plaster in places."""
    a = np.asarray(aged(image, rng, 0.3)).astype(float)
    tall, wide = a.shape[:2]
    flake = 0.55 * noise(rng, tall, wide, 46) + 0.4 * noise(rng, tall, wide, 17) + 0.25 * noise(rng, tall, wide, 6)
    streak = gaussian_filter(rng.standard_normal((tall // 8 + 1, wide)), (6, 1.2)).repeat(8, 0)[:tall] * 6
    a *= np.clip(1 - 0.16 * np.clip(streak, 0, 1.6), 0.6, 1)[..., None]
    plaster = np.array([168, 160, 144]) * (0.94 + 0.05 * noise(rng, tall, wide, 5))[..., None]
    a = np.where((flake > bare)[..., None], plaster, np.where((flake > bare - 0.07)[..., None], a * 0.72, a))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def murals(size):
    """Two advertisements painted straight on a wall: a motorbike taxi and a coffee stall."""
    rng = np.random.default_rng(21)
    w, h = size * 2, size
    out = Image.new("RGB", (size, size))

    taxi = shaded_ground(w, h, (26, 104, 70), (18, 82, 56))
    d = ImageDraw.Draw(taxi)
    cream, amber, coral = (244, 232, 206), (240, 172, 64), (222, 98, 62)
    d.rectangle((w * 0.02, h * 0.04, w * 0.98, h * 0.96), outline=cream, width=8)
    x, y, r = w * 0.22, h * 0.6, h * 0.36
    d.pieslice((x - r, y - r, x + r, y + r), 180, 360, fill=amber)
    d.pieslice((x - r * 0.62, y - r * 0.62, x + r * 0.62, y + r * 0.62), 180, 360, fill=coral)
    for k in range(4):
        d.rectangle((x - r, y - r * (0.66 - k * 0.17), x + r, y - r * (0.66 - k * 0.17) + 5 + k * 3), fill=(23, 95, 64))
    centred(d, x, h * 0.75, "HONK SAIGON", fitted("wide", "HONK SAIGON", w * 0.32, h * 0.11), fill=cream)
    centred(d, w * 0.67, h * 0.4, "XE ÔM", fitted("bold", "XE ÔM", w * 0.52, h * 0.42), fill=(250, 214, 92), stroke_width=6, stroke_fill=(120, 30, 20))
    centred(d, w * 0.67, h * 0.77, "Đón là đi · Tới là cười", fitted("round", "Đón là đi · Tới là cười", w * 0.52, h * 0.12), fill=cream)
    out.paste(weathered(taxi.resize((size, size // 2), Image.LANCZOS), rng, 1.02), (0, 0))

    coffee = shaded_ground(w, h, (104, 46, 26), (74, 32, 20))
    d = ImageDraw.Draw(coffee)
    d.rectangle((0, h * 0.8, w, h), fill=(232, 212, 168))
    x = w * 0.84
    d.polygon([(x - 58, h * 0.36), (x + 58, h * 0.36), (x + 46, h * 0.76), (x - 46, h * 0.76)], fill=(226, 214, 190))
    d.polygon([(x - 54, h * 0.46), (x + 54, h * 0.46), (x + 45, h * 0.74), (x - 45, h * 0.74)], fill=(44, 22, 14))
    d.rectangle((x - 74, h * 0.32, x + 74, h * 0.355), fill=(196, 200, 200))
    d.rectangle((x - 46, h * 0.14, x + 46, h * 0.32), fill=(176, 182, 184))
    d.rectangle((x - 54, h * 0.115, x + 54, h * 0.15), fill=(214, 218, 218))
    centred(d, w * 0.4, h * 0.3, "CÀ PHÊ PHIN", fitted("wide", "CÀ PHÊ PHIN", w * 0.7, h * 0.27), fill=(250, 226, 150))
    centred(d, w * 0.4, h * 0.6, "Đậm đà từng giọt", fitted("book", "Đậm đà từng giọt", w * 0.5, h * 0.17), fill=(246, 236, 214))
    centred(d, w * 0.5, h * 0.895, "TRÀ ĐÁ · NƯỚC MÍA · DỪA TƯƠI", fitted("tight", "TRÀ ĐÁ · NƯỚC MÍA · DỪA TƯƠI", w * 0.76, h * 0.11), fill=(150, 30, 24))
    out.paste(weathered(coffee.resize((size, size // 2), Image.LANCZOS), rng, 1.02), (0, size // 2))
    return np.asarray(out), rough(size, 215)


def bills(size):
    """What gets put on bare walls: four stencilled offers, four notices and four house numbers."""
    rng = np.random.default_rng(33)
    big = Image.new("RGB", (size * 2, size * 2), (208, 204, 192))
    d = ImageDraw.Draw(big)
    n = size // 2
    offers = [("KHOAN CẮT", "BÊ TÔNG", (28, 52, 120), (214, 210, 198)), ("THÔNG CỐNG", "NHANH · RẺ", (150, 26, 26), (196, 198, 190)), ("SỬA ĐIỆN", "NƯỚC", (26, 60, 118), (222, 216, 200)), ("CẤM ĐỔ RÁC", "CẢM ƠN", (176, 24, 22), (206, 204, 196))]
    for k, (first, second, ink, base) in enumerate(offers):
        x, y = k % 2 * n * 2, k // 2 * n
        d.rectangle((x, y, x + n * 2, y + n), fill=base)
        centred(d, x + n, y + n * 0.27, first, fitted("bold", first, n * 1.76, n * 0.34), fill=ink)
        centred(d, x + n * (0.5 if k != 3 else 1), y + n * 0.72, second, fitted("bold", second, n * (0.82 if k != 3 else 1.1), n * 0.26), fill=ink)
        if k != 3:
            for j in range(7):
                left = x + n * (1.06 + j * 0.115)
                d.line((left, y + n * (0.62 + 0.03 * (j % 3)), left + n * 0.07, y + n * (0.84 - 0.04 * (j % 2))), fill=ink, width=13)
    sheets = [("CHO THUÊ", "NHÀ", (250, 246, 236), (196, 22, 26)), ("TUYỂN", "THỢ MAY", (252, 232, 110), (24, 40, 110)), ("GIỮ XE", "5.000", (28, 74, 150), (255, 255, 255)), ("PHÒNG", "TRỌ", (238, 240, 240), (20, 20, 24))]
    for k, (first, second, paper, ink) in enumerate(sheets):
        x, y = k * n, n * 2
        d.rectangle((x, y, x + n, y + n), fill=paper)
        centred(d, x + n / 2, y + n * 0.27, first, fitted("tight", first, n * 0.84, n * 0.28), fill=ink)
        centred(d, x + n / 2, y + n * 0.58, second, fitted("tight", second, n * 0.84, n * 0.28), fill=ink)
        for j in range(2):
            d.line((x + n * 0.12, y + n * (0.8 + j * 0.09), x + n * (0.86 - j * 0.2), y + n * (0.8 + j * 0.09)), fill=ink, width=8)
    for k, text in enumerate(("127/4", "35B", "208/11", "16")):
        x, y = k * n, n * 3
        d.rectangle((x, y, x + n, y + n / 2), fill=(20, 58, 140))
        d.rectangle((x + 8, y + 8, x + n - 9, y + n / 2 - 9), outline=(240, 240, 240), width=5)
        centred(d, x + n / 2, y + n / 4, text, fitted("bold", text, n * 0.74, n * 0.27), fill=(250, 250, 250))
    return np.asarray(weathered(big.resize((size, size), Image.LANCZOS), rng, 1.16)), rough(size, 190)


def silk(size):
    """Red lantern cloth between gold ribs."""
    x, y = np.meshgrid(np.linspace(0, 1, size), np.linspace(0, 1, size))
    base = np.array([0.52, 0.018, 0.012]) * (0.85 + 0.15 * np.sin(x * 2 * np.pi * 8))[..., None]
    flower = (np.cos(np.arctan2((y * 4) % 1 - 0.5, (x * 8) % 1 - 0.5) * 5) * 0.08 + 0.2 > np.hypot((x * 8) % 1 - 0.5, (y * 4) % 1 - 0.5)) & (np.abs(y - 0.5) < 0.38)
    base = np.where(flower[..., None], np.array([0.62, 0.30, 0.05]), base)
    base = np.where((np.abs((x * 8) % 1 - 0.5) > 0.47)[..., None], np.array([0.42, 0.22, 0.05]), base)
    return (base ** (1 / 2.2) * 255).astype(np.uint8), rough(size, 130)


def match(size):
    """A football match on a big screen: the pitch from the main stand, the players, the crowd and the score."""
    rng = np.random.default_rng(90)
    w, h = size * 2, size * 2 * 9 // 16
    big = Image.new("RGB", (w, h), (20, 24, 34))
    d = ImageDraw.Draw(big)
    top = h * 0.24
    for _ in range(900):
        x, y = rng.uniform(0, w), rng.uniform(0, top)
        d.ellipse((x, y, x + 4, y + 5), fill=((196, 24, 26), (150, 18, 20), (226, 178, 40), (92, 60, 50), (40, 40, 52))[int(rng.integers(5))])
    edge = lambda y: 0.5 + 0.62 * (0.42 + 0.58 * y)
    at = lambda x, y: ((0.5 + (x - 0.5) * 2 * (edge(y) - 0.5) * 1.12) * w, top + y ** 1.25 * (h - top))
    for k in range(12):
        d.polygon([at(k / 12, 0), at((k + 1) / 12, 0), at((k + 1) / 12, 1), at(k / 12, 1)], fill=(58, 142, 52) if k % 2 else (46, 122, 44))
    d.rectangle((0, top - h * 0.055, w, top), fill=(196, 22, 26))
    for k, word in enumerate(("HONK SAIGON", "BIA HƠI", "PHỞ BẢO", "HONK SAIGON")):
        centred(d, (k + 0.5) / 4 * w, top - h * 0.028, word, fitted("bold", word, w * 0.2, h * 0.034), fill=(255, 236, 120))
    chalk = {"fill": (232, 238, 226), "width": 3}
    d.line([at(0.02, 0.05), at(0.98, 0.05), at(0.98, 0.95), at(0.02, 0.95), at(0.02, 0.05)], **chalk)
    d.line([at(0.5, 0.05), at(0.5, 0.95)], **chalk)
    d.line([at(0.5 + 0.1 * np.cos(a), 0.5 + 0.17 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 40)], **chalk)
    d.line([at(0.98, 0.22), at(0.84, 0.22), at(0.84, 0.78), at(0.98, 0.78)], **chalk)
    for k in range(19):
        x, y = (0.62 + 0.13 * rng.standard_normal(), 0.5 + 0.2 * rng.standard_normal()) if k < 17 else (0.955, 0.5) if k == 17 else (0.2, 0.5)
        px, py = at(np.clip(x, 0.06, 0.96), np.clip(y, 0.1, 0.92))
        tall = h * (0.06 + 0.035 * y)
        shirt = (24, 24, 30) if k > 16 else ((206, 20, 24), (240, 240, 240))[k % 2]
        d.ellipse((px - tall * 0.5, py - 3, px + tall * 0.7, py + 5), fill=(34, 92, 36))
        d.rectangle((px - tall * 0.09, py - tall * 0.45, px + tall * 0.1, py), fill=(236, 224, 210) if k % 2 else (190, 18, 22))
        d.rectangle((px - tall * 0.17, py - tall * 0.86, px + tall * 0.17, py - tall * 0.42), fill=shirt)
        d.ellipse((px - tall * 0.1, py - tall * 1.08, px + tall * 0.1, py - tall * 0.86), fill=(96, 62, 46))
    d.ellipse((*np.subtract(at(0.66, 0.47), 4), *np.add(at(0.66, 0.47), 5)), fill=(255, 255, 255))
    d.rectangle((w * 0.04, h * 0.05, w * 0.4, h * 0.155), fill=(178, 14, 18))
    d.rectangle((w * 0.27, h * 0.05, w * 0.4, h * 0.155), fill=(250, 250, 250))
    centred(d, w * 0.155, h * 0.103, "VIỆT NAM", fitted("bold", "VIỆT NAM", w * 0.2, h * 0.062), fill=(255, 226, 60))
    centred(d, w * 0.335, h * 0.103, "2 - 1", fitted("bold", "2 - 1", w * 0.1, h * 0.058), fill=(20, 20, 26))
    centred(d, w * 0.46, h * 0.103, "87'", fitted("bold", "87'", w * 0.06, h * 0.05), fill=(255, 255, 255))
    out = Image.new("RGB", (size, size), (150, 12, 16))
    out.paste(big.resize((size, size * 9 // 16), Image.LANCZOS))
    out.paste(envelopes(size, size - size * 9 // 16), (0, size * 9 // 16))
    return np.asarray(out), rough(size, 140)


def envelopes(wide, tall):
    """The fronts of four envelopes for lucky money."""
    big = Image.new("RGB", (wide * 4, tall * 4), (150, 12, 16))
    d = ImageDraw.Draw(big)
    w, h, gold = wide, tall * 4, (255, 206, 72)
    for k, text in enumerate(("LỘC", "TẾT", "PHÚC", "TÀI")):
        x = k * w
        d.rectangle((x, 0, x + w, h), fill=((190, 14, 18), (206, 24, 20))[k % 2])
        d.rectangle((x + w * 0.09, h * 0.05, x + w * 0.91, h * 0.95), outline=gold, width=6)
        d.ellipse((x + w * 0.2, h * 0.32, x + w * 0.8, h * 0.32 + w * 0.6), fill=gold)
        centred(d, x + w / 2, h * 0.32 + w * 0.3, text, fitted("roman", text, w * 0.48, w * 0.24), fill=(176, 12, 16))
        for j in range(3):
            d.line((x + w * 0.3, h * (0.76 + j * 0.05), x + w * 0.7, h * (0.76 + j * 0.05)), fill=gold, width=5)
    return big.resize((wide, tall), Image.LANCZOS)


def banner(size, text, look, blossoms):
    """A red cloth with gold letters between two blossoms or two stars, four times as wide as tall; its halves lie above each other."""
    w, h = size * 4, size
    big = Image.new("RGB", (w, h), (176, 14, 18))
    d = ImageDraw.Draw(big)
    gold = (255, 212, 60)
    d.rectangle((10, 10, w - 11, h - 11), outline=gold, width=5)
    centred(d, w / 2, h / 2, text, fitted(look, text, w * 0.72, h * 0.44), fill=gold)
    turn = np.arange(10) * np.pi / 5 - np.pi / 2
    dot = lambda x, y, r, ink: d.ellipse((x - r, y - r, x + r, y + r), fill=ink)
    for x in (w * 0.083, w * 0.917):
        if blossoms:
            for a in turn[::2]:
                dot(x + h * 0.12 * np.cos(a), h / 2 + h * 0.12 * np.sin(a), h * 0.085, gold)
            dot(x, h / 2, h * 0.045, (190, 40, 20))
        else:
            d.polygon([(x + r * np.cos(a), h / 2 + r * np.sin(a)) for r, a in zip([h * 0.2, h * 0.077] * 5, turn)], fill=gold)
    small = np.asarray(big.resize((size * 2, size // 2), Image.LANCZOS))
    return np.vstack([small[:, :size], small[:, size:]]), rough(size, 215)


def new_year(size):
    return banner(size, "CHÚC MỪNG NĂM MỚI", "roman", True)


def champions(size):
    return banner(size, "VIỆT NAM VÔ ĐỊCH", "wide", False)


if __name__ == "__main__":
    signs(os.path.join(os.environ.get("TMPDIR", "/tmp"), "signs.png"))
