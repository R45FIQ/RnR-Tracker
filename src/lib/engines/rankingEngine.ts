import type {
  CategoryRankingSummary,
  QuarterlyCategoryMeta,
  RankedEntityRow,
} from "@/types/rnr";

export function computeCategoryRankings(
  entityRows: RankedEntityRow[],
  categoryMeta: QuarterlyCategoryMeta
): { rows: RankedEntityRow[]; summary: CategoryRankingSummary } {
  const scored = entityRows
    .filter((r) => r.totalResult !== null && r.totalResult !== undefined)
    .map((r) => ({ ...r }));
  const unscored = entityRows
    .filter((r) => r.totalResult === null || r.totalResult === undefined)
    .map((r) => ({ ...r }));

  scored.sort((a, b) => {
    const diff = Number(b.totalResult) - Number(a.totalResult);
    if (Math.abs(diff) > 1e-9) return diff;
    return a.entityName.toLowerCase().localeCompare(b.entityName.toLowerCase());
  });
  unscored.sort((a, b) =>
    a.entityName.toLowerCase().localeCompare(b.entityName.toLowerCase())
  );

  const scoreCounts = new Map<number, number>();
  for (const r of scored) {
    const val = Number(r.totalResult);
    scoreCounts.set(val, (scoreCounts.get(val) || 0) + 1);
  }

  // Original competition ranking across ALL scored candidates (including excluded)
  let prevScore: number | null = null;
  let currentRank = 0;
  scored.forEach((row, idx) => {
    const val = Number(row.totalResult);
    if (prevScore === null || Math.abs(val - prevScore) > 1e-9) {
      currentRank = idx + 1;
      prevScore = val;
    }
    const groupSize = scoreCounts.get(val) || 1;
    row.originalRank = currentRank;
    row.isTie = groupSize > 1;
    row.tieGroupSize = groupSize;
  });

  // Eligible competition ranking across non-excluded candidates
  const eligibleScored = scored.filter((r) => r.eligibilityStatus !== "EXCLUDED");
  let eligPrev: number | null = null;
  let eligRank = 0;
  eligibleScored.forEach((row, idx) => {
    const val = Number(row.totalResult);
    if (eligPrev === null || Math.abs(val - eligPrev) > 1e-9) {
      eligRank = idx + 1;
      eligPrev = val;
    }
    row.eligibleRank = eligRank;
  });

  for (const row of scored) {
    if (row.eligibilityStatus === "EXCLUDED") {
      row.eligibleRank = null;
    }
  }

  for (const row of unscored) {
    row.originalRank = null;
    row.eligibleRank = null;
    row.isTie = false;
    row.tieGroupSize = 1;
  }

  const allRows = [...scored, ...unscored];

  const maxAllScore = scored.length > 0 ? Number(scored[0].totalResult) : null;
  const highestAllNames =
    maxAllScore !== null
      ? scored
          .filter((r) => Math.abs(Number(r.totalResult) - maxAllScore) <= 1e-9)
          .map((r) => r.entityName)
      : [];

  const maxEligibleScore =
    eligibleScored.length > 0 ? Number(eligibleScored[0].totalResult) : null;
  const highestEligibleNames =
    maxEligibleScore !== null
      ? eligibleScored
          .filter((r) => Math.abs(Number(r.totalResult) - maxEligibleScore) <= 1e-9)
          .map((r) => r.entityName)
      : [];

  const tieGroups = Array.from(scoreCounts.entries())
    .filter(([, cnt]) => cnt > 1)
    .sort((a, b) => b[0] - a[0])
    .map(([score, count]) => ({
      score,
      count,
      entities: scored
        .filter((r) => Number(r.totalResult) === score)
        .map((r) => r.entityName),
    }));

  const summary: CategoryRankingSummary = {
    totalCandidates: allRows.length,
    scoredCandidates: scored.length,
    eligibleCandidates: allRows.filter((r) => r.eligibilityStatus === "ELIGIBLE").length,
    excludedCandidates: allRows.filter((r) => r.eligibilityStatus === "EXCLUDED").length,
    incompleteCandidates: unscored.length,
    maxAllScore,
    highestAllNames,
    highestAllDisplay: highestAllNames.join(", "),
    maxEligibleScore,
    highestEligibleNames,
    highestEligibleDisplay: highestEligibleNames.join(", "),
    hasTies: tieGroups.length > 0,
    tieGroups,
    highestLabel: categoryMeta.highestLabel || `Highest in ${categoryMeta.name}`,
  };

  return { rows: allRows, summary };
}
