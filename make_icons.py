"""Generate the app icons (pure stdlib, no Pillow needed): teal tile with a coin ring."""
import struct
import zlib
from pathlib import Path

TEAL, WHITE = (15, 118, 110), (255, 255, 255)


def pixel(x, y, size):
    c = size / 2
    dist = ((x - c) ** 2 + (y - c) ** 2) ** 0.5
    ring = size * 0.30 <= dist <= size * 0.38
    dot = dist <= size * 0.10
    return WHITE if ring or dot else TEAL


def write_png(path, size):
    raw = b"".join(
        b"\x00" + b"".join(bytes(pixel(x, y, size)) for x in range(size)) for y in range(size)
    )

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    Path(path).write_bytes(png)


if __name__ == "__main__":
    out = Path(__file__).parent / "icons"
    out.mkdir(exist_ok=True)
    for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
        write_png(out / name, size)
