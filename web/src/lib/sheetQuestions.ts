// Reads interview questions from an Excel (.xlsx) or CSV/text file: the
// first non-empty cell of each row on the first sheet is one question.
// .xlsx is a zip; this reads it with the browser's own DecompressionStream.

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf: ArrayBuffer): Promise<Map<string, () => Promise<string>>> {
  const v = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('That file is not a readable Excel file.');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = new Map<string, () => Promise<string>>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    files.set(name, async () => {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = bytes.subarray(start, start + size);
      return dec.decode(method === 0 ? raw : await inflate(raw));
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');

async function readXlsx(buf: ArrayBuffer): Promise<string[]> {
  const files = await unzip(buf);
  const sheetName = [...files.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  if (!sheetName) throw new Error('No sheet found in that Excel file.');
  const shared: string[] = [];
  const ss = files.get('xl/sharedStrings.xml');
  if (ss) for (const si of Array.from(xml(await ss()).getElementsByTagName('si'))) shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
  const out: string[] = [];
  for (const row of Array.from(xml(await files.get(sheetName)!()).getElementsByTagName('row'))) {
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const t = c.getAttribute('t');
      let val = '';
      if (t === 's') val = shared[Number(c.getElementsByTagName('v')[0]?.textContent ?? -1)] ?? '';
      else if (t === 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent ?? '').join('');
      else val = c.getElementsByTagName('v')[0]?.textContent ?? '';
      if (val.trim()) { out.push(val.trim()); break; }
    }
  }
  return out;
}

function readText(text: string): string[] {
  return text.split(/\r?\n/).map((line) => {
    const cell = line.match(/^\s*"((?:[^"]|"")*)"/)?.[1]?.replace(/""/g, '"') ?? line.split(/[,\t;]/)[0];
    return cell.trim();
  }).filter(Boolean);
}

export async function readQuestionsFile(file: File): Promise<string[]> {
  const buf = await file.arrayBuffer();
  const isZip = new Uint8Array(buf.slice(0, 2)).join() === '80,75';
  let rows = isZip ? await readXlsx(buf) : readText(new TextDecoder().decode(buf));
  // Drop a header like "Question" / "Questions".
  if (rows.length && /^(questions?|#)$/i.test(rows[0])) rows = rows.slice(1);
  // Strip leading numbering such as "1." or "1)".
  return rows.map((r) => r.replace(/^\d+\s*[.)-]\s*/, '')).filter(Boolean).slice(0, 100);
}
