import sys
from PIL import Image, ImageOps, ImageEnhance
src, dst, mode = sys.argv[1], sys.argv[2], sys.argv[3]
im = Image.open(src); im = ImageOps.exif_transpose(im).convert("L")
im = ImageOps.autocontrast(im, cutoff=1)
im = ImageEnhance.Contrast(im).enhance(1.15)
im.thumbnail((1800, 1800))
if mode == "duo":   # Waldgrün -> Wendland-Grün
    out = ImageOps.colorize(im, black="#17352A", white="#CFE84A", mid="#6E9A3C")
else:               # Waldgrün -> fast weiß (ruhiger, für Text drüber)
    out = ImageOps.colorize(im, black="#0F2A20", white="#E8F3B0", mid="#5C7F3A")
out.save(dst, quality=86)
print(dst, out.size)
