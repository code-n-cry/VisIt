import { strFromU8, unzipSync } from "fflate";

/** Reads the first worksheet of an .xlsx file into a matrix of cell strings. */
export function readXlsxRows(data: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new Error("Не удалось прочитать Excel-файл");
  }

  const shared = files["xl/sharedStrings.xml"];
  const strings = shared ? parseSharedStrings(strFromU8(shared)) : [];
  const sheetPath = Object.keys(files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort()[0];
  if (!sheetPath) throw new Error("В книге Excel нет листов");
  return parseSheet(strFromU8(files[sheetPath]), strings);
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) {
    const text = [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((part) => part[1]).join("");
    strings.push(decodeXml(text));
  }
  return strings;
}

function parseSheet(xml: string, strings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml))) {
    const line: string[] = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowMatch[2]))) {
      const attrs = cellMatch[1];
      const ref = /r="([A-Z]+)\d+"/.exec(attrs);
      if (!ref) continue;
      line[columnIndex(ref[1])] = cellText(attrs, cellMatch[2] ?? "", strings);
    }
    const dense: string[] = [];
    for (let index = 0; index < line.length; index += 1) dense.push(line[index] ?? "");
    rows.push(dense);
  }
  return rows;
}

function columnIndex(letters: string): number {
  let index = 0;
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

function cellText(attrs: string, inner: string, strings: string[]): string {
  const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
  if (type === "inlineStr") {
    return decodeXml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((part) => part[1]).join(""));
  }
  const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "";
  if (type === "s") return strings[Number(raw)] ?? "";
  return decodeXml(raw);
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<");
}
