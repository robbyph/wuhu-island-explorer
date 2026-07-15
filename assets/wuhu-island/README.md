# Wuhu Island source model

The Wuhu Island scene data used by
[`magcius/noclip.website`](https://github.com/magcius/noclip.website) is stored
here in its original Wii formats.

## Main model

The island model and its embedded textures are in:

```text
extracted/Stage/Static/Island/G3D/WS2_common_island.brres
```

The BRRES contains the model entries used by noclip.website:

- `WS2_common_island` — island geometry
- `WS2_common_vr` — distant/background geometry
- `WS2_common_sea` — animated sea geometry

The companion sea texture resource is:

```text
extracted/Stage/Static/Island/G3D/WS2_common_seatex.brres
```

Object placement, lighting, and scene animation resources are under
`extracted/Common`. Collision meshes (`.kcl`) are next to the main model under
`extracted/Stage/Static/Island`.

The browser scene follows noclip's assembly rather than treating the terrain as
a complete scene by itself. It loads `WS2_common_island`, `WS2_common_vr`, and
`WS2_common_sea`; hides the same three LOD nodes as noclip; and instantiates the
three tree models, windmills, and fountain from `WS2_omk_island_tag.pmp`. Run
`node tools/extract_wuhu_placements.mjs` after re-extracting the archives to
regenerate the web placement data. Run
`python tools/extract_wuhu_vertex_colors.py` to restore the original BRRES
vertex colors that the intermediate OBJ format cannot carry.

## Provenance

- noclip.website source commit: `12eb0f97a5008b1cc903f48090d720eea88e7745`
- Scene loader: `src/WiiSports/Scenes_WiiSportsResort.ts`
- Storage base URL from noclip.website `.env`: `https://z.noclip.website`
- Scene ID: `WuhuIsland`

The scene loader mounts these original archives, retained under `archives/`:

| Archive | SHA-256 |
| --- | --- |
| `Common/Static/common.carc` | `60DABF98321BB44795536C5A3428D95856A085F53EC3D7BB83D7F94EB4414D97` |
| `Common/OmkScene/common.carc` | `587E41BC658FE5733DCCDDFFA1D1C7BD7F846310C25FFD5F1CFDF02A7B74A854` |
| `Stage/Static/StageArc.carc` | `9BF75EE72BB41EA4B9D780F3D60592535834600616F2F57E3CA46E2E65C548C3` |

Run `python tools/extract_u8.py <archive.carc> <output-directory>` to re-extract
an archive. The script handles the Yaz0 compression and Nintendo U8 container.

## Format and rights

BRRES is the original Wii resource format, not a web interchange format such as
glTF/GLB. These game assets originate from *Wii Sports Resort* and remain subject
to their original rights; noclip.website's open-source license does not grant a
separate license to Nintendo's game data.
