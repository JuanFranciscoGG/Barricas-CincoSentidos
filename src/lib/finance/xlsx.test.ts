// Run with: npm test — the XLSX writer is pure (no database).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { buildXlsx } from "./xlsx";

/** Reads a stored (uncompressed) ZIP: name -> bytes, verifying each entry's CRC32 independently. */
function unzipStored(buf: Uint8Array): Map<string, string> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = new Map<string, string>();
  let o = 0;
  while (dv.getUint32(o, true) === 0x04034b50) {
    const method = dv.getUint16(o + 8, true);
    const crc = dv.getUint32(o + 14, true);
    const size = dv.getUint32(o + 18, true);
    const nameLen = dv.getUint16(o + 26, true);
    const extraLen = dv.getUint16(o + 28, true);
    const name = new TextDecoder().decode(buf.subarray(o + 30, o + 30 + nameLen));
    const data = buf.subarray(o + 30 + nameLen + extraLen, o + 30 + nameLen + extraLen + size);
    assert.equal(method, 0, `${name} stored`);
    assert.equal(crc32(data) >>> 0, crc, `${name} CRC`);
    out.set(name, new TextDecoder().decode(data));
    o += 30 + nameLen + extraLen + size;
  }
  return out;
}

describe("buildXlsx", () => {
  const bytes = buildXlsx([
    {
      name: "Conceptos & pagos",
      columns: [{ header: "Cliente", type: "text" }, { header: "Vence", type: "date" }, { header: "Importe", type: "money" }, { header: "Moneda", type: "text" }],
      rows: [["Pérez <SA>", "2027-03-01", 1907.36, "USD"], ["Gómez", null, 60, "USD"]],
      totals: [["Total USD", null, 1967.36, "USD"]],
    },
    { name: "Vacía", columns: [{ header: "A", type: "text" }], rows: [] },
  ]);
  const files = unzipStored(bytes);

  it("is a valid OOXML package with every required part", () => {
    for (const p of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]) assert.ok(files.has(p), p);
  });

  it("writes numbers and dates as typed cells, text escaped", () => {
    const s = files.get("xl/worksheets/sheet1.xml")!;
    assert.match(s, /<v>1907\.36<\/v>/);
    assert.match(s, /<v>46447<\/v>/); // 2027-03-01 as an Excel serial date
    assert.match(s, /P&#?[a-z0-9]*;?rez|Pérez/);
    assert.match(s, /&lt;SA&gt;/);
    assert.match(s, /<v>1967\.36<\/v>/);
    assert.match(s, /autoFilter/);
  });

  it("escapes sheet names", () => {
    assert.match(files.get("xl/workbook.xml")!, /Conceptos &amp; pagos/);
  });
});
