"""Check the standalone ARM64 APK before signing off a release."""
import struct
import sys
from zipfile import ZIP_STORED, ZipFile


def check(apk):
    with ZipFile(apk) as archive:
        if len(archive.namelist()) != len(set(archive.namelist())):
            raise ValueError("Duplicate APK entries")
        bad = archive.testzip()
        if bad:
            raise ValueError(f"Corrupt entry: {bad}")
        for name in ("resources.arsc", "classes.dex"):
            if archive.getinfo(name).compress_type != ZIP_STORED:
                raise ValueError(f"{name} should be stored uncompressed")
        for lib in ("offscript", "speech", "writer", "omp"):
            name = f"lib/arm64-v8a/lib{lib}.so"
            if archive.getinfo(name).compress_type != ZIP_STORED:
                raise ValueError(f"Cannot load compressed library in place: {name}")
            data = archive.read(name)
            if data[:6] != b"\x7fELF\x02\x01" or struct.unpack_from("<H", data, 18)[0] != 183:
                raise ValueError(f"Expected an ARM64 shared object: {name}")
            start = struct.unpack_from("<Q", data, 32)[0]
            size, count = struct.unpack_from("<HH", data, 54)
            loads = 0
            for i in range(count):
                kind, _, off, addr, _, _, _, align = struct.unpack_from(
                    "<II6Q", data, start + i * size
                )
                if kind == 1:
                    loads += 1
                    if align < 16384 or (addr - off) % 16384:
                        raise ValueError(f"Segment needs 16 KB alignment: {name}")
            if not loads:
                raise ValueError(f"Missing loadable segments: {name}")


if __name__ == "__main__":
    check(sys.argv[1])
    print("APK contents and ARM64 segment alignment passed")
