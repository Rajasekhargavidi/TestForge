// Extracts http(s) URLs from uploaded documents (Excel, PDF, Word, CSV/text)
// for batch visual capture. Each parser reduces the file to plain text (plus
// explicit hyperlinks where the format stores them), then a common regex pass
// collects and dedupes the URLs.

const URL_RE = /https?:\/\/[^\s"'<>()\[\]{}|\\^`]+/gi;
const MAX_URLS = 30; // one Playwright test per URL — keep batches sane

export type ExtractResult = {
  urls: string[];
  truncated: boolean;
};

function collectUrls(texts: string[]): ExtractResult {
  const seen = new Set<string>();
  for (const text of texts) {
    for (const raw of text.match(URL_RE) ?? []) {
      // Strip trailing punctuation that regularly rides along in prose/cells
      const cleaned = raw.replace(/[.,;:!?'"”’]+$/, "");
      try {
        const url = new URL(cleaned);
        if (url.protocol === "http:" || url.protocol === "https:") seen.add(url.href);
      } catch { /* not a valid URL after all */ }
    }
  }
  const all = [...seen];
  return { urls: all.slice(0, MAX_URLS), truncated: all.length > MAX_URLS };
}

async function textFromExcel(buffer: Buffer): Promise<string[]> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const texts: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    for (const address of Object.keys(sheet)) {
      if (address.startsWith("!")) continue;
      const cell = sheet[address] as { v?: unknown; l?: { Target?: string } };
      if (cell.v !== undefined) texts.push(String(cell.v));
      if (cell.l?.Target) texts.push(cell.l.Target); // explicit cell hyperlink
    }
  }
  return texts;
}

async function textFromPdf(buffer: Buffer): Promise<string[]> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return [result.text];
  } finally {
    await parser.destroy();
  }
}

async function textFromDocx(buffer: Buffer): Promise<string[]> {
  const mammoth = await import("mammoth");
  // extractRawText drops hyperlink targets, so also convert to HTML and let
  // the URL regex find href values
  const [raw, html] = await Promise.all([
    mammoth.extractRawText({ buffer }),
    mammoth.convertToHtml({ buffer }),
  ]);
  return [raw.value, html.value];
}

async function textFromDoc(buffer: Buffer): Promise<string[]> {
  const { default: WordExtractor } = await import("word-extractor");
  const doc = await new WordExtractor().extract(buffer);
  return [doc.getBody(), doc.getHeaders(), doc.getFootnotes(), doc.getEndnotes()];
}

export async function extractUrlsFromFile(filename: string, buffer: Buffer): Promise<ExtractResult> {
  const ext = (filename.split(".").pop() ?? "").toLowerCase();

  switch (ext) {
    case "xlsx":
    case "xls":
    case "xlsm":
      return collectUrls(await textFromExcel(buffer));
    case "pdf":
      return collectUrls(await textFromPdf(buffer));
    case "docx":
      return collectUrls(await textFromDocx(buffer));
    case "doc":
      return collectUrls(await textFromDoc(buffer));
    case "csv":
    case "txt":
    case "md":
      return collectUrls([buffer.toString("utf-8")]);
    default:
      throw new Error(`Unsupported file type ".${ext}" — use Excel (.xlsx/.xls), PDF, Word (.docx/.doc), CSV or TXT`);
  }
}
