#!/usr/bin/env python3
"""Extract a Yaz0-compressed Nintendo U8 archive."""

from __future__ import annotations

import argparse
import struct
from pathlib import Path


def decompress_yaz0(data: bytes) -> bytes:
    if data[:4] != b"Yaz0":
        return data

    expected_size = struct.unpack_from(">I", data, 4)[0]
    src = 16
    output = bytearray()
    code = 0
    bits_left = 0

    while len(output) < expected_size:
        if bits_left == 0:
            code = data[src]
            src += 1
            bits_left = 8

        if code & 0x80:
            output.append(data[src])
            src += 1
        else:
            first, second = data[src], data[src + 1]
            src += 2
            distance = ((first & 0x0F) << 8) | second
            copy_from = len(output) - distance - 1
            length = first >> 4
            if length == 0:
                length = data[src] + 0x12
                src += 1
            else:
                length += 2

            for _ in range(length):
                output.append(output[copy_from])
                copy_from += 1

        code <<= 1
        bits_left -= 1

    return bytes(output[:expected_size])


def read_c_string(data: bytes, offset: int) -> str:
    end = data.index(0, offset)
    return data[offset:end].decode("utf-8", errors="replace")


def safe_destination(root: Path, relative_path: Path) -> Path:
    destination = (root / relative_path).resolve()
    if root.resolve() not in destination.parents:
        raise ValueError(f"Unsafe archive path: {relative_path}")
    return destination


def extract_u8(data: bytes, output_dir: Path) -> int:
    if data[:4] != b"\x55\xAA\x38\x2D":
        raise ValueError("Input is not a Nintendo U8 archive")

    root_offset = struct.unpack_from(">I", data, 4)[0]
    node_count = struct.unpack_from(">I", data, root_offset + 8)[0]
    strings_offset = root_offset + node_count * 12
    directories: list[tuple[Path, int]] = [(Path(), node_count)]
    extracted = 0

    for index in range(1, node_count):
        while index >= directories[-1][1]:
            directories.pop()

        node_offset = root_offset + index * 12
        type_and_name, data_offset, size = struct.unpack_from(">III", data, node_offset)
        is_directory = (type_and_name >> 24) != 0
        name_offset = type_and_name & 0x00FFFFFF
        name = read_c_string(data, strings_offset + name_offset)
        relative_path = directories[-1][0] / name
        destination = safe_destination(output_dir, relative_path)

        if is_directory:
            destination.mkdir(parents=True, exist_ok=True)
            directories.append((relative_path, size))
        else:
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(data[data_offset : data_offset + size])
            extracted += 1

    return extracted


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    archive = decompress_yaz0(args.archive.read_bytes())
    count = extract_u8(archive, args.output)
    print(f"Extracted {count} files to {args.output}")


if __name__ == "__main__":
    main()
