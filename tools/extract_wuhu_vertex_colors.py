"""Restore BRRES vertex colors lost by the intermediate OBJ export."""

from __future__ import annotations

import json
import itertools
import struct
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / ".tmp-abmatt"))

from abmatt.brres.brres import Brres  # noqa: E402


GLB_PATH = ROOT / "public/models/wuhu-island.glb"
BRRES_PATH = ROOT / "assets/wuhu-island/extracted/Stage/Static/Island/G3D/WS2_common_island.brres"
OUTPUT_PATH = ROOT / "public/models/wuhu-vertex-colors.json"
MATERIALS = {"mt_toudai"}


def read_glb(path: Path):
    data = path.read_bytes()
    if data[:4] != b"glTF":
        raise ValueError(f"Not a binary glTF: {path}")
    json_length, json_type = struct.unpack_from("<II", data, 12)
    if json_type != 0x4E4F534A:
        raise ValueError("The first GLB chunk is not JSON")
    document = json.loads(data[20 : 20 + json_length])
    binary_offset = 20 + json_length
    binary_length, binary_type = struct.unpack_from("<II", data, binary_offset)
    if binary_type != 0x004E4942:
        raise ValueError("The second GLB chunk is not binary data")
    binary = memoryview(data)[binary_offset + 8 : binary_offset + 8 + binary_length]
    return document, binary


def accessor_array(document, binary, accessor_index: int):
    accessor = document["accessors"][accessor_index]
    view = document["bufferViews"][accessor["bufferView"]]
    component_types = {
        5120: np.int8,
        5121: np.uint8,
        5122: np.dtype("<i2"),
        5123: np.dtype("<u2"),
        5125: np.dtype("<u4"),
        5126: np.dtype("<f4"),
    }
    component_counts = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    dtype = np.dtype(component_types[accessor["componentType"]])
    components = component_counts[accessor["type"]]
    offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    stride = view.get("byteStride", dtype.itemsize * components)
    return np.ndarray(
        shape=(accessor["count"], components),
        dtype=dtype,
        buffer=binary,
        offset=offset,
        strides=(stride, dtype.itemsize),
    )


def rounded(values, places=4):
    return tuple(round(float(value), places) for value in values)


document, binary = read_glb(GLB_PATH)
model = Brres(str(BRRES_PATH)).get_model("WS2_common_island")
polygons = {polygon.name: polygon for polygon in model.objects}
materials = document["materials"]
result = {}

for node in document["nodes"]:
    polygon = polygons.get(node.get("name"))
    if polygon is None or polygon.material.name not in MATERIALS or not polygon.has_color0():
        continue

    primitive = document["meshes"][node["mesh"]]["primitives"][0]
    gltf_material = materials[primitive["material"]]["name"]
    if gltf_material not in MATERIALS:
        continue

    positions = accessor_array(document, binary, primitive["attributes"]["POSITION"])
    normals = accessor_array(document, binary, primitive["attributes"]["NORMAL"])
    texcoords = accessor_array(document, binary, primitive["attributes"]["TEXCOORD_0"])

    geometry = polygon.get_decoded()
    geometry.apply_linked_bone_bindings()
    source_positions = geometry.vertices
    source_normals = geometry.normals
    source_texcoords = geometry.texcoords[0]
    source_colors = geometry.colors
    indices = accessor_array(document, binary, primitive["indices"]).reshape(-1)
    if len(indices) != len(source_positions.face_indices) * 3:
        raise RuntimeError(f"{node['name']}: source and glTF triangle counts differ")

    source_triangle_map = defaultdict(list)
    for triangle_index, face in enumerate(source_positions.face_indices):
        key = tuple(sorted(rounded(source_positions.points[index], 2) for index in face))
        source_triangle_map[key].append(triangle_index)

    colors = []
    max_match_error = 0.0
    for gltf_triangle_index, gltf_face in enumerate(indices.reshape(-1, 3)):
        gltf_positions = positions[gltf_face]
        gltf_normals = normals[gltf_face]
        gltf_uvs = texcoords[gltf_face].copy()
        gltf_uvs[:, 1] = 1 - gltf_uvs[:, 1]
        triangle_key = tuple(sorted(rounded(position, 2) for position in gltf_positions))
        candidate_triangles = source_triangle_map.get(triangle_key, [gltf_triangle_index])
        best_match = None

        for source_triangle_index in candidate_triangles:
            source_face = source_positions.face_indices[source_triangle_index]
            source_position_values = source_positions.points[source_face]
            source_normal_values = source_normals.points[source_normals.face_indices[source_triangle_index]]
            source_uv_values = source_texcoords.points[source_texcoords.face_indices[source_triangle_index]]
            for permutation in itertools.permutations(range(3)):
                error = 0.0
                for gltf_corner, source_corner in enumerate(permutation):
                    error += float(np.linalg.norm(gltf_positions[gltf_corner] - source_position_values[source_corner]) * 100)
                    error += float(np.linalg.norm(gltf_normals[gltf_corner] - source_normal_values[source_corner]))
                    error += float(np.linalg.norm(gltf_uvs[gltf_corner] - source_uv_values[source_corner]))
                if best_match is None or error < best_match[0]:
                    best_match = (error, source_triangle_index, permutation)

        if best_match is None:
            raise RuntimeError(f"{node['name']}: triangle {gltf_triangle_index} could not be matched")
        max_match_error = max(max_match_error, best_match[0])
        _, source_triangle_index, permutation = best_match
        source_color_face = source_colors.face_indices[source_triangle_index]
        for source_corner in permutation:
            color = source_colors.rgba_colors[source_color_face[source_corner]][:3]
            colors.extend(int(channel) for channel in color)

    if max_match_error > 1:
        raise RuntimeError(f"{node['name']}: triangle matching error was {max_match_error:.4f}")
    result[node["name"]] = colors
    print(f"{node['name']}: restored {len(indices)} exact corner colors")

OUTPUT_PATH.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"Wrote {len(result)} colored meshes to {OUTPUT_PATH}")
