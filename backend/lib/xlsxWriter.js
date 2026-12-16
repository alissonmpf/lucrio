// Minimal .xlsx writer with no dependencies; lib/xlsxReader.js reads the files back.
//
// An .xlsx file is a ZIP of XML parts. Numbers are written as real numbers with
// a currency or percent format, so the spreadsheet can sum and pivot them
// (exporting pre-formatted text is the classic mistake here).

const zlib = require("zlib");

// Zip

// zlib.crc32 only exists from Node 22 on, so the table is built here.
let crcTable = null;
function crc32(buffer) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buffer.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ buffer[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

// Date and time in the MS-DOS format used by ZIP headers.
function dosDateTime(d) {
  return {
    time: ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff,
    date: (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff,
  };
}

function zip(files) {
  const now = dosDateTime(new Date());
  const local = [];
  const central = [];
  let offset = 0;

  for (const { name, content } of files) {
    const data = Buffer.from(content, "utf8");
    const deflated = zlib.deflateRawSync(data, { level: 6 });
    // tiny parts can grow when deflated; store those as they are
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const nameBuffer = Buffer.from(name, "utf8");
    const crc = crc32(data);

    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4); // version needed
    header.writeUInt16LE(useDeflate ? 8 : 0, 8);
    header.writeUInt16LE(now.time, 10);
    header.writeUInt16LE(now.date, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBuffer.length, 26);
    local.push(header, nameBuffer, body);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4); // version made by
    entry.writeUInt16LE(20, 6); // version needed
    entry.writeUInt16LE(useDeflate ? 8 : 0, 10);
    entry.writeUInt16LE(now.time, 12);
    entry.writeUInt16LE(now.date, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBuffer.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBuffer);

    offset += header.length + nameBuffer.length + body.length;
  }

  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...local, directory, end]);
}

// Spreadsheet

const escapeXml = (v) =>
  String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // a stray control character makes Excel refuse the whole file
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");

// (0, 1) -> A1, (26, 1) -> AA1
function cellRef(column, row) {
  let s = "";
  for (let n = column + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s + row;
}

// Indexes into <cellXfs> below, in the same order.
const STYLE = { text: 0, header: 1, money: 2, number: 3, percent: 4, date: 5, integer: 6 };
const TOTAL_OFFSET = 7; // the total row repeats the same styles, bold on a tinted fill

const cellXf = (numFmtId, total) =>
  total
    ? `<xf numFmtId="${numFmtId}" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>`
    : `<xf numFmtId="${numFmtId}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`;

const FORMATS = [0, null, 164, 165, 166, 167, 168]; // per STYLE index; header has its own xf

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="5">
  <numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00;[Red]\\-&quot;R$&quot;\\ #,##0.00"/>
  <numFmt numFmtId="165" formatCode="#,##0.00;[Red]\\-#,##0.00"/>
  <numFmt numFmtId="166" formatCode="0.00&quot;%&quot;;[Red]\\-0.00&quot;%&quot;"/>
  <numFmt numFmtId="167" formatCode="yyyy-mm-dd"/>
  <numFmt numFmtId="168" formatCode="#,##0"/>
</numFmts>
<fonts count="3">
  <font><sz val="11"/><name val="Calibri"/></font>
  <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  <font><b/><sz val="11"/><name val="Calibri"/></font>
</fonts>
<fills count="4">
  <fill><patternFill patternType="none"/></fill>
  <fill><patternFill patternType="gray125"/></fill>
  <fill><patternFill patternType="solid"><fgColor rgb="FF0052FF"/><bgColor indexed="64"/></patternFill></fill>
  <fill><patternFill patternType="solid"><fgColor rgb="FFEEF3FF"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
  <border><left/><right/><top/><bottom/><diagonal/></border>
  <border><left/><right/><top style="thin"><color rgb="FF0052FF"/></top><bottom/><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="14">
  ${FORMATS.map((f, i) =>
    i === STYLE.header
      ? `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`
      : cellXf(f, false)
  ).join("\n  ")}
  ${FORMATS.map((f) => cellXf(f || 0, true)).join("\n  ")}
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// Excel date serial (1900 system): days since 1899-12-30.
const dateSerial = (d) => Math.floor((d.getTime() - Date.UTC(1899, 11, 30)) / 86400000);

const NUMERIC = new Set(["money", "number", "integer", "percent"]);

function cell(value, type, row, column, style) {
  const ref = cellRef(column, row);
  const s = style ? ` s="${style}"` : "";
  if (value === null || value === undefined || value === "") return `<c r="${ref}"${s}/>`;

  if (type === "date") {
    const d = value instanceof Date ? value : new Date(value);
    if (!isNaN(d)) return `<c r="${ref}"${s}><v>${dateSerial(d)}</v></c>`;
  } else if (NUMERIC.has(type)) {
    const n = Number(value);
    return Number.isFinite(n) ? `<c r="${ref}"${s}><v>${n}</v></c>` : `<c r="${ref}"${s}/>`;
  }
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

// sheet: { name, columns: [{ title, field, type, width }], lines, totals }
function worksheet({ columns, lines, totals }) {
  const rows = [];
  const row = (values, styleOf) =>
    rows.push(`<row r="${rows.length + 1}">${columns.map((c, i) => cell(values(c), c.type, rows.length + 1, i, styleOf(c))).join("")}</row>`);

  rows.push(`<row r="1" ht="28" customHeight="1">${columns.map((c, i) => cell(c.title, "text", 1, i, STYLE.header)).join("")}</row>`);
  for (const line of lines) row((c) => line[c.field], (c) => STYLE[c.type] || 0);
  if (totals) row((c) => totals[c.field], (c) => (STYLE[c.type] || 0) + TOTAL_OFFSET);

  const widths = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 14}" customWidth="1"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:${cellRef(columns.length - 1, rows.length)}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${widths}</cols>
<sheetData>${rows.join("")}</sheetData>
<autoFilter ref="A1:${cellRef(columns.length - 1, 1)}"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

const XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
const NS = "http://schemas.openxmlformats.org";

function write(sheets) {
  const names = sheets.map((s, i) => s.name || `Sheet${i + 1}`);
  return zip([
    {
      name: "[Content_Types].xml",
      content:
        `${XML}<Types xmlns="${NS}/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        sheets
          .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join("") +
        `</Types>`,
    },
    {
      name: "_rels/.rels",
      content:
        `${XML}<Relationships xmlns="${NS}/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      content:
        `${XML}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>` +
        names.map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
        `</sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content:
        `${XML}<Relationships xmlns="${NS}/package/2006/relationships">` +
        sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
        `<Relationship Id="rId${sheets.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    },
    { name: "xl/styles.xml", content: STYLES },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, content: worksheet(s) })),
  ]);
}

module.exports = { write };
