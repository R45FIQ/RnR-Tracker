import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
import { MONTHLY_CATEGORY_ALIASES } from "@/lib/constants";
import type {
  BlankNameRow,
  EntityScope,
  ParsedBlock,
  ParsedCell,
  ParsedRow,
  ParsedSpreadsheetPayload,
} from "@/types/rnr";
import {
  classifyNumericCell,
  cleanCellStr,
  normalizeHeaderToken,
} from "./normalizer";

const HEADER_NAME_TOKENS = new Set([
  "name",
  "nama",
  "member name",
  "nama member",
  "department",
  "departemen",
  "functional",
  "divisi",
]);
const HEADER_ID_TOKENS = new Set(["member id", "id", "nim", "kode member", "member_code", "kode"]);
const HEADER_NO_TOKENS = new Set(["no", "no.", "nomor", "#"]);
const RESULT_TOKENS = new Set(["result", "total", "total score", "skor akhir"]);
const SECTION_GROUP_MARKERS = new Set(["selada", "individual recognition", "special recognition"]);

interface HeaderMatch {
  rowIdx: number;
  noCol: number | null;
  idCol: number | null;
  nameCol: number;
}

export function canonicalizeMonthlyCategory(
  rawTitle: string,
  explicitScope: string = "AUTO"
): { canonical: string; scope: EntityScope } {
  const cleaned = (rawTitle || "").trim().replace(/\s+/g, " ");
  const key = cleaned.toLowerCase();
  const alias = MONTHLY_CATEGORY_ALIASES[key];
  if (alias) {
    const scope =
      explicitScope === "AUTO"
        ? alias.scope
        : (explicitScope.toLowerCase() as EntityScope);
    return { canonical: alias.canonical, scope };
  }

  if (explicitScope !== "AUTO") {
    return {
      canonical: cleaned || "Uncategorized",
      scope: explicitScope.toLowerCase() as EntityScope,
    };
  }

  if (key.includes("depart") || key.includes("integrity") || key.includes("sustainability")) {
    return { canonical: cleaned || "Department Evaluation", scope: "department" };
  }
  if (key.includes("functional") || key.includes("diversity")) {
    return { canonical: cleaned || "Functional Evaluation", scope: "functional" };
  }
  return { canonical: cleaned || "Uncategorized", scope: "individual" };
}

function parseCsvText(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, "");
  const sampleLines = cleanText.split(/\r?\n/).slice(0, 25).join("\n");
  const commaCount = (sampleLines.match(/,/g) || []).length;
  const semiCount = (sampleLines.match(/;/g) || []).length;
  const tabCount = (sampleLines.match(/\t/g) || []).length;
  const delimiter = semiCount > commaCount && semiCount >= tabCount ? ";" : tabCount > commaCount ? "\t" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (cleanText[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

async function readXlsxGrids(buffer: Buffer): Promise<Array<{ sheetName: string; grid: string[][] }>> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const sheets: Array<{ sheetName: string; grid: string[][] }> = [];

  workbook.eachSheet((worksheet) => {
    const grid: string[][] = [];
    worksheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      while (grid.length < rowNumber - 1) {
        grid.push([]);
      }
      const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
      grid.push(vals.map((cell) => cleanCellStr(cell)));
    });
    sheets.push({ sheetName: worksheet.name, grid });
  });

  return sheets;
}

function readXlsGrids(buffer: Buffer): Array<{ sheetName: string; grid: string[][] }> {
  const wb = XLSX.read(buffer, { type: "buffer", cellText: true, cellDates: false });
  return wb.SheetNames.map((sheetName) => {
    const ws = wb.Sheets[sheetName];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
    const grid = aoa.map((row) => (Array.isArray(row) ? row.map((c) => cleanCellStr(c)) : []));
    return { sheetName, grid };
  });
}

function findHeaderRows(grid: string[][]): HeaderMatch[] {
  const headers: HeaderMatch[] = [];
  for (let rIdx = 0; rIdx < grid.length; rIdx++) {
    const row = grid[rIdx] || [];
    const normCells = row.map((c) => normalizeHeaderToken(c));
    let nameCol: number | null = null;
    let noCol: number | null = null;
    let idCol: number | null = null;

    for (let cIdx = 0; cIdx < Math.min(6, normCells.length); cIdx++) {
      const tok = normCells[cIdx];
      if (HEADER_NAME_TOKENS.has(tok) && nameCol === null) nameCol = cIdx;
      else if (HEADER_NO_TOKENS.has(tok) && noCol === null) noCol = cIdx;
      else if (HEADER_ID_TOKENS.has(tok) && idCol === null) idCol = cIdx;
    }

    if (nameCol === null) continue;
    const nonEmptyCount = normCells.filter((c) => c !== "").length;
    if (noCol === null && nonEmptyCount < 2) continue;

    headers.push({ rowIdx: rIdx, noCol, idCol, nameCol });
  }
  return headers;
}

function extractCategoryTitle(
  grid: string[][],
  headerRowIdx: number,
  prevHeaderRowIdx: number,
  sheetName: string
): { title: string; titleRowIdx: number | null } {
  const lowerBound = Math.max(prevHeaderRowIdx + 1, headerRowIdx - 4);
  for (let rIdx = headerRowIdx - 1; rIdx >= lowerBound; rIdx--) {
    const row = grid[rIdx] || [];
    const firstTexts = row
      .slice(0, 4)
      .map((c) => cleanCellStr(c).trim())
      .filter((c) => c.length > 0);
    if (firstTexts.length === 0) continue;
    const candidate = firstTexts[0];
    if (/^[\d.,]+$/.test(candidate)) continue;
    if (SECTION_GROUP_MARKERS.has(candidate.toLowerCase())) continue;
    return { title: candidate, titleRowIdx: rIdx };
  }
  return {
    title: sheetName !== "CSV" ? sheetName : "Uncategorized",
    titleRowIdx: null,
  };
}

export async function parseSpreadsheetBuffer(
  input: Buffer | Uint8Array,
  filename: string,
  explicitScope: string = "AUTO"
): Promise<ParsedSpreadsheetPayload> {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const extMatch = /\.([a-z0-9]+)$/i.exec(filename || "");
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : "";

  let sheets: Array<{ sheetName: string; grid: string[][] }>;
  if (ext === ".csv") {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
    sheets = [{ sheetName: "CSV", grid: parseCsvText(text) }];
  } else if (ext === ".xlsx") {
    sheets = await readXlsxGrids(buffer);
  } else if (ext === ".xls") {
    sheets = readXlsGrids(buffer);
  } else {
    throw new Error(`Format file tidak didukung: ${ext || "tidak diketahui"}`);
  }

  const blocks: ParsedBlock[] = [];
  const titleHints: string[] = [];

  for (const { sheetName, grid } of sheets) {
    for (let rIdx = 0; rIdx < Math.min(12, grid.length); rIdx++) {
      const joined = (grid[rIdx] || [])
        .map((c) => cleanCellStr(c).trim())
        .filter(Boolean)
        .join(" ");
      if (joined) titleHints.push(joined);
    }

    const headers = findHeaderRows(grid);
    for (let hPos = 0; hPos < headers.length; hPos++) {
      const hdr = headers[hPos];
      const hRowIdx = hdr.rowIdx;
      const prevHRowIdx = hPos > 0 ? headers[hPos - 1].rowIdx : -1;
      const { title: rawTitle, titleRowIdx } = extractCategoryTitle(grid, hRowIdx, prevHRowIdx, sheetName);
      const { canonical: monthlyCategory, scope: entityScope } = canonicalizeMonthlyCategory(
        rawTitle,
        explicitScope
      );

      let endRowIdx = grid.length;
      if (hPos + 1 < headers.length) {
        const nextHIdx = headers[hPos + 1].rowIdx;
        const { titleRowIdx: nextTitleIdx } = extractCategoryTitle(grid, nextHIdx, hRowIdx, sheetName);
        endRowIdx = nextTitleIdx !== null ? nextTitleIdx : nextHIdx;
      }

      const headerCells = grid[hRowIdx] || [];
      const { nameCol, noCol, idCol } = hdr;

      let resultCol: number | null = null;
      const indicatorCols: Array<{ colIdx: number; name: string }> = [];
      const sideHeaderCols: Array<{ colIdx: number; name: string }> = [];

      for (let cIdx = nameCol + 1; cIdx < headerCells.length; cIdx++) {
        if (cIdx === idCol) continue;
        const colLabel = cleanCellStr(headerCells[cIdx]).trim();
        const normLabel = normalizeHeaderToken(colLabel);
        if (RESULT_TOKENS.has(normLabel)) {
          resultCol = cIdx;
          break;
        }
        if (colLabel !== "") {
          indicatorCols.push({ colIdx: cIdx, name: colLabel });
        } else if (indicatorCols.length > 0) {
          const hasResultAhead = headerCells
            .slice(cIdx + 1)
            .some((h) => RESULT_TOKENS.has(normalizeHeaderToken(cleanCellStr(h))));
          if (!hasResultAhead) break;
        }
      }

      const sideStart =
        resultCol !== null
          ? resultCol + 1
          : indicatorCols.length > 0
            ? indicatorCols[indicatorCols.length - 1].colIdx + 1
            : nameCol + 1;

      for (let cIdx = sideStart; cIdx < headerCells.length; cIdx++) {
        const lbl = cleanCellStr(headerCells[cIdx]).trim();
        if (lbl) sideHeaderCols.push({ colIdx: cIdx, name: lbl });
      }

      const rowsData: ParsedRow[] = [];
      const blankNameRows: BlankNameRow[] = [];
      const sideMetadata: Array<{ rowNumber: number; values: string[] }> = [];

      for (let rIdx = hRowIdx + 1; rIdx < endRowIdx; rIdx++) {
        const row = grid[rIdx] || [];
        const rowNum1Based = rIdx + 1;

        if (sideStart < row.length) {
          const sideVals = row
            .slice(sideStart)
            .map((c) => cleanCellStr(c).trim())
            .filter(Boolean);
          if (sideVals.length > 0) {
            sideMetadata.push({ rowNumber: rowNum1Based, values: sideVals });
          }
        }

        const firstNonEmpty =
          row
            .slice(0, 3)
            .map((c) => cleanCellStr(c).trim())
            .find(Boolean) || "";
        if (SECTION_GROUP_MARKERS.has(firstNonEmpty.toLowerCase())) {
          break;
        }

        const rawName = nameCol < row.length ? cleanCellStr(row[nameCol]).trim() : "";
        const rawNo = noCol !== null && noCol < row.length ? cleanCellStr(row[noCol]).trim() : "";
        const rawCode = idCol !== null && idCol < row.length ? cleanCellStr(row[idCol]).trim() : "";

        let hasAnyCell = Boolean(rawName || rawNo || rawCode);
        if (!hasAnyCell) {
          hasAnyCell = indicatorCols.some(
            (ind) => ind.colIdx < row.length && cleanCellStr(row[ind.colIdx]).trim() !== ""
          );
        }
        if (!hasAnyCell && resultCol !== null && resultCol < row.length) {
          hasAnyCell = cleanCellStr(row[resultCol]).trim() !== "";
        }
        if (!hasAnyCell) continue;

        if (rawName === "") {
          const rawResVal = resultCol !== null && resultCol < row.length ? cleanCellStr(row[resultCol]).trim() : "";
          blankNameRows.push({ rowNumber: rowNum1Based, rawNo, rawResult: rawResVal });
          continue;
        }

        let rawResultNumeric: number | null = null;
        let rawResultStr = "";
        if (resultCol !== null && resultCol < row.length) {
          const resClassified = classifyNumericCell(row[resultCol]);
          rawResultStr = resClassified.rawStr;
          if (resClassified.valueStatus === "VALID") {
            rawResultNumeric = resClassified.numericValue;
          }
        }

        const cellEntries: ParsedCell[] = indicatorCols.map((ind) => {
          const rawVal = ind.colIdx < row.length ? row[ind.colIdx] : "";
          const { valueStatus, numericValue, rawStr } = classifyNumericCell(rawVal);
          return {
            indicatorName: ind.name,
            rawValue: rawStr,
            numericValue,
            valueStatus,
          };
        });

        rowsData.push({
          rowNumber: rowNum1Based,
          rawNo,
          rawMemberCode: rawCode,
          entityName: rawName,
          cells: cellEntries,
          rawResultStr,
          rawResultValue: rawResultNumeric,
        });
      }

      blocks.push({
        blockIndex: blocks.length,
        sheetName,
        rawCategoryTitle: rawTitle,
        monthlyCategory,
        entityScope,
        headerRowNumber: hRowIdx + 1,
        titleRowNumber: titleRowIdx !== null ? titleRowIdx + 1 : null,
        indicators: indicatorCols.map((i) => i.name),
        hasResultColumn: resultCol !== null,
        rows: rowsData,
        blankNameRows,
        sideHeaders: sideHeaderCols.map((s) => s.name),
        sideMetadata,
      });
    }
  }

  return {
    filename,
    fileFormat: ext.replace(/^\./, "").toUpperCase(),
    sheets: sheets.map((s) => s.sheetName),
    titleHints,
    blocks,
  };
}
