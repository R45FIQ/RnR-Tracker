import type { ValueStatus } from "@/types/rnr";

export function cleanCellStr(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    return Number.isInteger(value) ? String(value) : String(value);
  }
  if (typeof value === "object" && value !== null) {
    // Handle ExcelJS formula/richText cell objects
    const rec = value as Record<string, unknown>;
    if ("result" in rec && rec.result !== undefined && rec.result !== null) {
      return cleanCellStr(rec.result);
    }
    if ("richText" in rec && Array.isArray(rec.richText)) {
      return rec.richText.map((t) => String((t as { text?: string }).text || "")).join("");
    }
    if ("text" in rec && typeof rec.text === "string") {
      return rec.text;
    }
  }
  return String(value);
}

export function normalizeHeaderToken(text: string): string {
  return (text || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeEntityName(name: string): string {
  let text = (name || "").trim().toLowerCase();
  text = text.replace(/[\u2019\u2018`]/g, "'");
  text = text.replace(/[.,;:]+$/, "");
  text = text.replace(/\s+/g, " ").trim();
  return text;
}

export function classifyNumericCell(rawValue: unknown): {
  valueStatus: ValueStatus;
  numericValue: number | null;
  rawStr: string;
} {
  const rawStr = cleanCellStr(rawValue);
  const stripped = rawStr.trim();
  if (stripped === "") {
    return { valueStatus: "EMPTY", numericValue: null, rawStr };
  }

  let candidate = stripped;
  if (candidate.includes(",") && !candidate.includes(".")) {
    const parts = candidate.split(",");
    if (parts.length === 2 && /^[+-]?\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
      candidate = `${parts[0]}.${parts[1]}`;
    }
  }

  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(candidate)) {
    return { valueStatus: "INVALID", numericValue: null, rawStr };
  }

  const num = Number(candidate);
  if (!Number.isFinite(num)) {
    return { valueStatus: "INVALID", numericValue: null, rawStr };
  }
  return { valueStatus: "VALID", numericValue: num, rawStr };
}

/** Gestalt-like similarity ratio (2 * M / T via Levenshtein distance) in [0, 1]. */
export function stringSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const la = a.length;
  const lb = b.length;
  const dp: number[] = Array.from({ length: lb + 1 }, (_, i) => i);
  for (let i = 1; i <= la; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= lb; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  const dist = dp[lb];
  return Math.max(0, 1 - dist / Math.max(la, lb));
}
