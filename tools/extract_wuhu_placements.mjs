import { readFile, writeFile } from "node:fs/promises";

const input = new URL(
  "../assets/wuhu-island/extracted/Common/OmkScene/WS2_omk_island_tag.pmp",
  import.meta.url,
);
const output = new URL("../public/models/wuhu-placements.json", import.meta.url);

const objectTypes = new Map([
  [0x00010000, "tree1"],
  [0x00010001, "tree2"],
  [0x00010002, "tree3"],
  [0x0001001a, "windmill"],
  [0x0001001e, "fountain"],
]);

const data = await readFile(input);
if (data.subarray(0, 4).toString() !== "PMPF") {
  throw new Error("Expected a PMPF placement file");
}

const objectCount = data.readUInt16BE(0x10);
let objectOffset = data.readUInt32BE(0x40);
const placements = [];

for (let i = 0; i < objectCount; i += 1, objectOffset += 0x58) {
  const type = objectTypes.get(data.readUInt32BE(objectOffset));
  if (!type) continue;

  const translationX = data.readFloatBE(objectOffset + 0x08);
  const translationY = data.readFloatBE(objectOffset + 0x0c);
  const translationZ = data.readFloatBE(objectOffset + 0x10);
  const scaleX = data.readFloatBE(objectOffset + 0x14);
  const scaleY = data.readFloatBE(objectOffset + 0x18);
  const scaleZ = data.readFloatBE(objectOffset + 0x1c);
  const r20 = data.readFloatBE(objectOffset + 0x20);
  const r21 = data.readFloatBE(objectOffset + 0x24);
  const r22 = data.readFloatBE(objectOffset + 0x28);
  const r10 = data.readFloatBE(objectOffset + 0x2c);
  const r11 = data.readFloatBE(objectOffset + 0x30);
  const r12 = data.readFloatBE(objectOffset + 0x34);
  const r00 = data.readFloatBE(objectOffset + 0x38);
  const r01 = data.readFloatBE(objectOffset + 0x3c);
  const r02 = data.readFloatBE(objectOffset + 0x40);

  placements.push({
    type,
    matrix: [
      scaleX * r00, scaleX * r01, scaleX * r02, 0,
      scaleY * r10, scaleY * r11, scaleY * r12, 0,
      scaleZ * r20, scaleZ * r21, scaleZ * r22, 0,
      translationX, translationY, translationZ, 1,
    ].map((value) => Number(value.toFixed(6))),
  });
}

await writeFile(output, `${JSON.stringify(placements)}\n`);
console.log(`Wrote ${placements.length} noclip placements to ${output.pathname}`);
