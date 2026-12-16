// Minimal .xlsx reader with no dependencies.
//
// Opens the ZIP (zlib ships with Node) and turns one sheet into a matrix of
// cells. Deliberately small: no formulas, styles or formatted dates; numbers
// come back raw, the way Excel stores them.

const zlib = require("zlib");

// Zip

function openZip(buffer) {
  // the end of the central directory sits in the last ~64 KB of the file
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65558); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("not a valid ZIP file");

  const count = buffer.readUInt16LE(end + 10);
  let position = buffer.readUInt32LE(end + 16);
  const entries = new Map();

  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(position) !== 0x02014b50) break;
    const nameLength = buffer.readUInt16LE(position + 28);
    entries.set(buffer.toString("utf8", position + 46, position + 46 + nameLength), {
      method: buffer.readUInt16LE(position + 10),
      compressedSize: buffer.readUInt32LE(position + 20),
      localHeader: buffer.readUInt32LE(position + 42),
    });
    position += 46 + nameLength + buffer.readUInt16LE(position + 30) + buffer.readUInt16LE(position + 32);
  }

  return {
    has: (name) => entries.has(name),
    read(name) {
      const entry = entries.get(name);
      if (!entry) throw new Error(`${name} is missing from the file`);
      const h = entry.localHeader;
      const start = h + 30 + buffer.readUInt16LE(h + 26) + buffer.readUInt16LE(h + 28);
      const raw = buffer.subarray(start, start + entry.compressedSize);
      return (entry.method === 0 ? raw : zlib.inflateRawSync(raw)).toString("utf8");
    },
  };
}

// Spreadsheet

const unescapeXml = (s) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

function sharedStrings(archive) {
  if (!archive.has("xl/sharedStrings.xml")) return [];
  return archive
    .read("xl/sharedStrings.xml")
    .split("<si>")
    .slice(1)
    .map((si) => unescapeXml([...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join("")));
}

// "BC12" -> 54 (zero-based column index)
function columnIndex(ref) {
  let n = 0;
  for (const letter of ref.replace(/\d/g, "")) n = n * 26 + (letter.charCodeAt(0) - 64);
  return n - 1;
}

const sheetNames = (archive) =>
  [...archive.read("xl/workbook.xml").matchAll(/<sheet[^>]*name="([^"]*)"/g)].map((m) => unescapeXml(m[1]));

// The first sheet as rows[row][column], both zero-based.
// Assumes sheet1.xml is the first sheet, which holds for files saved
// by Excel and LibreOffice; read workbook.xml.rels if another tool breaks it.
function readFirstSheet(archive) {
  const strings = sharedStrings(archive);
  const rows = [];
  for (const block of archive.read("xl/worksheets/sheet1.xml").split("<row ").slice(1)) {
    const number = Number(/r="(\d+)"/.exec(block)?.[1]);
    if (!number) continue;
    const cells = [];
    // A cell with a style and no value comes self-closed (`<c r="B4" s="6"/>`).
    // Read as an opening tag, it swallows the next cell and shifts the row.
    for (const m of block.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, ref, attributes, body = ""] = m;
      const type = /t="([^"]+)"/.exec(attributes)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      const t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1];

      let value = null;
      if (type === "s") value = strings[Number(v)];
      else if (type === "inlineStr") value = unescapeXml(t || "");
      else if (type === "str") value = unescapeXml(v || "");
      else if (v !== undefined) value = Number(v);
      cells[columnIndex(ref)] = value;
    }
    rows[number - 1] = cells;
  }
  return rows;
}

module.exports = { openZip, sheetNames, readFirstSheet };
