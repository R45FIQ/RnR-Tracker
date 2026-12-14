import type {
  AmbiguousCandidatePair,
  EntityScope,
  MatchingDiagnostics,
  MatchingEntitySummary,
  RoleGroup,
} from "@/types/rnr";
import { normalizeEntityName, stringSimilarity } from "./normalizer";

export interface RawScorePresenceRow {
  entityType: EntityScope;
  entityId: string;
  monthSlot: number;
  rawEntityName: string;
  rawMemberCode: string;
  masterName: string;
  roleGroup: string;
}

export function inferRoleGroup(monthlyCategories: Iterable<string>): RoleGroup {
  const cats = Array.from(monthlyCategories).map((c) => c.toLowerCase());
  if (cats.some((c) => c.includes("rising star"))) return "VP_MB";
  if (cats.some((c) => c.includes("outstanding") || c.includes("oustanding"))) return "GB";
  return "UNASSIGNED";
}

export function buildMatchingDiagnostics(params: {
  evaluationId: string;
  uploadedSlots: number[];
  scoreRows: RawScorePresenceRow[];
  distinctPairs: Array<{ a: string; b: string }>;
}): MatchingDiagnostics {
  const { evaluationId, uploadedSlots, scoreRows, distinctPairs } = params;

  const distinctSet = new Set<string>(
    distinctPairs.map((p) => [p.a, p.b].sort().join("|||"))
  );

  const entityMap = new Map<
    string,
    {
      entityType: EntityScope;
      entityId: string;
      name: string;
      normalizedName: string;
      memberCode: string;
      roleGroup: string;
      slotsPresent: Set<number>;
      rawVariants: Set<string>;
    }
  >();

  for (const r of scoreRows) {
    if (!r.entityId) continue;
    const key = `${r.entityType}:${r.entityId}`;
    let entry = entityMap.get(key);
    if (!entry) {
      entry = {
        entityType: r.entityType,
        entityId: r.entityId,
        name: r.masterName || r.rawEntityName,
        normalizedName: normalizeEntityName(r.masterName || r.rawEntityName),
        memberCode: r.rawMemberCode || "",
        roleGroup: r.roleGroup || "",
        slotsPresent: new Set<number>(),
        rawVariants: new Set<string>(),
      };
      entityMap.set(key, entry);
    }
    entry.slotsPresent.add(r.monthSlot);
    entry.rawVariants.add(r.rawEntityName);
  }

  const matchedAllThree: MatchingEntitySummary[] = [];
  const partialPresence: MatchingEntitySummary[] = [];
  const newMembers: MatchingEntitySummary[] = [];
  const missingInMonths: MatchingEntitySummary[] = [];

  const sortedEntities = Array.from(entityMap.values()).sort((a, b) =>
    a.entityType === b.entityType
      ? a.name.toLowerCase().localeCompare(b.name.toLowerCase())
      : a.entityType.localeCompare(b.entityType)
  );

  for (const entry of sortedEntities) {
    const slotsPresent = Array.from(entry.slotsPresent).sort((a, b) => a - b);
    const missingSlots = uploadedSlots.filter((s) => !entry.slotsPresent.has(s));
    const serialized: MatchingEntitySummary = {
      entityType: entry.entityType,
      entityId: entry.entityId,
      name: entry.name,
      memberCode: entry.memberCode,
      roleGroup: entry.roleGroup,
      slotsPresent,
      missingSlots,
      rawVariants: Array.from(entry.rawVariants).sort(),
    };
    if (slotsPresent.length === 3) {
      matchedAllThree.push(serialized);
    } else {
      partialPresence.push(serialized);
    }
    if (missingSlots.length > 0) {
      missingInMonths.push(serialized);
    }
    if (uploadedSlots.length > 0 && !entry.slotsPresent.has(1) && slotsPresent.length >= 1) {
      newMembers.push(serialized);
    }
  }

  // Detect ambiguous individual name pairs (NEVER auto-merge!)
  const indivList = sortedEntities.filter((e) => e.entityType === "individual");
  const ambiguousCandidates: AmbiguousCandidatePair[] = [];

  for (let i = 0; i < indivList.length; i++) {
    for (let j = i + 1; j < indivList.length; j++) {
      const a = indivList[i];
      const b = indivList[j];
      const na = a.normalizedName;
      const nb = b.normalizedName;
      const pairKey = [na, nb].sort().join("|||");
      if (distinctSet.has(pairKey)) continue;

      const tokensA = na.split(" ").filter(Boolean);
      const tokensB = nb.split(" ").filter(Boolean);
      const similarity = Number(stringSimilarity(na, nb).toFixed(3));

      const firstTokenMatch =
        tokensA.length > 0 &&
        tokensB.length > 0 &&
        tokensA[0] === tokensB[0] &&
        tokensA[0].length >= 4;

      const setA = new Set(tokensA);
      const setB = new Set(tokensB);
      const aInB = tokensA.every((t) => setB.has(t));
      const bInA = tokensB.every((t) => setA.has(t));
      const oneIsTokenSubset =
        (aInB || bInA) &&
        Math.min(tokensA.length, tokensB.length) >= 1 &&
        Math.min(na.length, nb.length) >= 4;

      if (similarity >= 0.78 || firstTokenMatch || oneIsTokenSubset) {
        ambiguousCandidates.push({
          entityA: {
            id: a.entityId,
            name: a.name,
            slotsPresent: Array.from(a.slotsPresent).sort((x, y) => x - y),
            roleGroup: a.roleGroup,
          },
          entityB: {
            id: b.entityId,
            name: b.name,
            slotsPresent: Array.from(b.slotsPresent).sort((x, y) => x - y),
            roleGroup: b.roleGroup,
          },
          similarity,
          reason: oneIsTokenSubset
            ? "Salah satu nama merupakan bagian dari nama lain"
            : "Kemiripan nama tinggi antarbulan",
        });
      }
    }
  }

  return {
    evaluationId,
    uploadedSlots,
    summary: {
      totalEntities: entityMap.size,
      individualCount: indivList.length,
      departmentCount: sortedEntities.filter((e) => e.entityType === "department").length,
      functionalCount: sortedEntities.filter((e) => e.entityType === "functional").length,
      matchedAllThreeCount: matchedAllThree.length,
      partialPresenceCount: partialPresence.length,
      newMembersCount: newMembers.length,
      ambiguousCount: ambiguousCandidates.length,
    },
    matchedAllThree,
    partialPresence,
    newMembers,
    missingInMonths,
    ambiguousCandidates,
  };
}
