import type {
  EligibilityStatus,
  EntityScope,
  ExclusionPolicy,
  ExclusionRecord,
} from "@/types/rnr";
import { normalizeEntityName } from "./normalizer";

export function evaluateEntityEligibility(params: {
  categoryCode: string;
  entityType: EntityScope;
  entityId: string;
  entityName: string;
  isDemo: boolean;
  policy: ExclusionPolicy;
  activeExclusions: ExclusionRecord[];
}): {
  eligibilityStatus: EligibilityStatus;
  exclusionRecordId: string | null;
  exclusionReason: string | null;
} {
  const { categoryCode, entityType, entityId, entityName, isDemo, policy, activeExclusions } = params;
  const normName = normalizeEntityName(entityName);

  const matching = activeExclusions.filter((ex) => {
    if (!ex.is_active) return false;
    if (Boolean(ex.is_demo) !== Boolean(isDemo)) return false;
    if (ex.entity_type !== entityType) return false;
    const fkId =
      entityType === "individual"
        ? ex.member_id
        : entityType === "department"
          ? ex.department_id
          : ex.functional_id;
    return fkId === entityId || ex.normalized_name === normName;
  });

  if (matching.length === 0) {
    return {
      eligibilityStatus: "ELIGIBLE",
      exclusionRecordId: null,
      exclusionReason: null,
    };
  }

  const rec = matching[0];
  let applies = false;

  if (rec.scope_type === "ALL_CATEGORIES") {
    applies = true;
  } else if (rec.scope_type === "SPECIFIC_CATEGORIES") {
    applies = (rec.specific_categories || []).includes(categoryCode);
  } else {
    if (policy.mode === "UNCONFIRMED") {
      return {
        eligibilityStatus: "PENDING_EXCLUSION_CONFIRMATION",
        exclusionRecordId: rec.id,
        exclusionReason: `Cakupan pengecualian belum dikonfirmasi (${rec.previous_quarter} ${rec.previous_term_year}: ${rec.awarded_category})`,
      };
    }
    applies =
      policy.mode === "ALL_CATEGORIES" ||
      (policy.categories || []).includes(categoryCode);
  }

  if (applies) {
    return {
      eligibilityStatus: "EXCLUDED",
      exclusionRecordId: rec.id,
      exclusionReason: `Pernah meraih ${rec.awarded_category} pada ${rec.previous_quarter} ${rec.previous_term_year}: ${rec.reason}`,
    };
  }

  return {
    eligibilityStatus: "ELIGIBLE",
    exclusionRecordId: null,
    exclusionReason: null,
  };
}
