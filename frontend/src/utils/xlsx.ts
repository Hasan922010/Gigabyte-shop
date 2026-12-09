// Minimal zero-dependency XLSX (OOXML) writer and reader for browser use.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLetter(idx: number): string {
  let s = "";
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildSheetXml(headers: string[], rows: Array<Array<string | number>>): string {
  const allRows = [headers, ...rows];
  const rowXml = allRows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cells = row
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rNum}`;
          if (typeof val === "number" && Number.isFinite(val)) {
            return `<c r="${ref}" t="n"><v>${val}</v></c>`;
          }
          const raw = String(val ?? "");
          const str = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(str)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rNum}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`;
}

function buildZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralParts.push(central);
    offset += local.length + size;
  }

  const centralSize = centralParts.reduce((a, p) => a + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

export function downloadXlsx(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const enc = new TextEncoder();
  const safeName = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  const files: Array<{ name: string; data: Uint8Array }> = [
    {
      name: "[Content_Types].xml",
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          "</Types>"
      ),
    },
    {
      name: "_rels/.rels",
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          "</Relationships>"
      ),
    },
    {
      name: "xl/workbook.xml",
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="Hisobot" sheetId="1" r:id="rId1"/></sheets>' +
          "</workbook>"
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          "</Relationships>"
      ),
    },
    {
      name: "xl/worksheets/sheet1.xml",
      data: enc.encode(buildSheetXml(headers, rows)),
    },
  ];

  const zipBytes = buildZip(files);
  const blob = new Blob([zipBytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  a.click();
  URL.revokeObjectURL(url);
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  writer.write(compressed.buffer.slice(compressed.byteOffset, compressed.byteOffset + compressed.byteLength) as ArrayBuffer);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function unzipXlsx(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const dec = new TextDecoder("utf-8");
  const result = new Map<string, string>();

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error("Noto'g'ri XLSX (ZIP) fayl.");

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  if (totalEntries > 256) throw new Error("XLSX fayl tuzilmasi haddan tashqari katta.");
  const MAX_XML_BYTES = 20 * 1024 * 1024;
  let ptr = cdOffset;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const uncompSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);
    const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (!name.endsWith(".xml") && !name.endsWith(".rels")) continue;
    if (uncompSize > MAX_XML_BYTES || compSize > MAX_XML_BYTES) {
      throw new Error("XLSX ichidagi XML fayl hajmi ruxsat etilgan chegaradan oshdi.");
    }
    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);
    const plain = method === 0 ? slice : method === 8 ? await inflateRaw(slice) : slice;
    if (plain.byteLength > MAX_XML_BYTES) {
      throw new Error("XLSX ichidagi XML fayl hajmi ruxsat etilgan chegaradan oshdi.");
    }
    result.set(name, dec.decode(plain));
  }
  return result;
}

function colIndexFromRef(ref: string): number {
  const letters = ref.replace(/\d+/g, "");
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

export function normalizeSpreadsheetCode(raw: string): string {
  let cleaned = String(raw ?? "").trim();
  if (cleaned.startsWith("'")) {
    cleaned = cleaned.slice(1).trim();
  }
  const sciMatch = /^(\d+)(?:\.(\d+))?[eE]\+(\d+)$/.exec(cleaned);
  if (sciMatch) {
    const intPart = sciMatch[1];
    const fracPart = sciMatch[2] ?? "";
    const exp = Number(sciMatch[3]);
    if (Number.isInteger(exp) && exp >= 0 && exp <= 30) {
      const digits = intPart + fracPart;
      const zeros = exp - fracPart.length;
      if (zeros >= 0) {
        return digits + "0".repeat(zeros);
      }
    }
  }
  return cleaned;
}

function findFirstWorksheetXml(xmlMap: Map<string, string>, parser: DOMParser): string | undefined {
  const direct = xmlMap.get("xl/worksheets/sheet1.xml");
  if (direct) return direct;

  const relsXml = xmlMap.get("xl/_rels/workbook.xml.rels");
  if (relsXml) {
    const relsDoc = parser.parseFromString(relsXml, "application/xml");
    const rels = Array.from(relsDoc.getElementsByTagName("Relationship"));
    const wsRel = rels.find((rel) => (rel.getAttribute("Type") ?? "").endsWith("/worksheet"));
    const target = wsRel?.getAttribute("Target") ?? "";
    if (target) {
      const normalized = target.replace(/^\/+/, "");
      const candidate = normalized.startsWith("xl/") ? normalized : `xl/${normalized}`;
      for (const [k, v] of xmlMap.entries()) {
        if (k.toLowerCase() === candidate.toLowerCase()) return v;
      }
    }
  }

  for (const [k, v] of xmlMap.entries()) {
    if (/^xl\/worksheets\/[^/]+\.xml$/i.test(k)) return v;
  }
  return undefined;
}

export async function parseXlsx(file: File): Promise<string[][]> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("XLSX fayl hajmi 10 MB dan oshmasligi kerak.");
  }
  const xmlMap = await unzipXlsx(await file.arrayBuffer());
  const parser = new DOMParser();

  const sharedStrings: string[] = [];
  for (const [k, v] of xmlMap.entries()) {
    if (k.toLowerCase() === "xl/sharedstrings.xml") {
      const doc = parser.parseFromString(v, "application/xml");
      const items = Array.from(doc.getElementsByTagName("si"));
      for (const si of items) {
        const texts = Array.from(si.getElementsByTagName("t")).map((t) => t.textContent ?? "");
        sharedStrings.push(texts.join(""));
      }
      break;
    }
  }

  const sheetXml = findFirstWorksheetXml(xmlMap, parser);
  if (!sheetXml) throw new Error("XLSX ichida varaq (worksheet) topilmadi.");
  const sheetDoc = parser.parseFromString(sheetXml, "application/xml");
  const rowEls = Array.from(sheetDoc.getElementsByTagName("row"));

  const rows: string[][] = [];
  for (const rowEl of rowEls) {
    const cells = Array.from(rowEl.getElementsByTagName("c"));
    const rowArr: string[] = [];
    for (const cell of cells) {
      const ref = cell.getAttribute("r") ?? "";
      const cIdx = ref ? colIndexFromRef(ref) : rowArr.length;
      const type = cell.getAttribute("t") ?? "";
      let val = "";
      if (type === "s") {
        const idx = Number(cell.getElementsByTagName("v")[0]?.textContent ?? -1);
        val = idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : "";
      } else if (type === "inlineStr") {
        val = Array.from(cell.getElementsByTagName("t"))
          .map((t) => t.textContent ?? "")
          .join("");
      } else {
        val = cell.getElementsByTagName("v")[0]?.textContent ?? "";
      }
      rowArr[cIdx] = val.trim();
    }
    rows.push(rowArr);
  }
  return rows;
}
