import {
  type ProcurementActivityRoadmapStage,
  type ProcurementActivitySummary,
  isTestOrJunkActivity,
  toEthiopianDateString,
} from "@/features/projects/data/officerActivityDrafts";

export const OFFICER_ACTIVITY_TRACKING_STORAGE_KEY =
  "moa-pts:officer-activity-tracking:v2";

export type ActivityProcessStatus =
  | "Bid Opened / Under Evaluation"
  | "Canceled"
  | "Completed"
  | "Draft Contract / Negotiation"
  | "Pending Implementation"
  | "Signed"
  | "Supplier Shortlisted"
  | "Under Implementation";

export type ActivityWorkflowStatus =
  "Cleared" | "Modified / Cleared" | "New" | "Submitted" | "Under Review";

export type ActivityStageStatus =
  "Completed" | "In Progress" | "Not Applicable" | "Not Started";

export interface TrackingDateValue {
  ethiopian: string;
  gregorian: string;
}

export interface ActivityStageRevision {
  createdAt: string;
  endTargetDate?: TrackingDateValue;
  reason: string;
  revisionNumber: number;
  targetDate: TrackingDateValue;
}

export interface ActivityStageTracking {
  actualDate?: TrackingDateValue;
  remarks: string;
  revisions: ActivityStageRevision[];
  stageName: string;
  status: ActivityStageStatus;
}

export interface OfficerActivityTrackingRecord {
  activityReference: string;
  activityStatus: ActivityWorkflowStatus;
  generalRemarks: string;
  planReference: string;
  processStatus: ActivityProcessStatus;
  progressPercent: number;
  projectCode: string;
  stages: ActivityStageTracking[];
  updatedAt: string;
}

// Server StageStatus values (and their display labels) mapped to tracker labels.
// A DELAYED stage is still running; its delay is calculated from the dates.
const SERVER_STAGE_STATUS: Record<string, ActivityStageStatus> = {
  COMPLETED: "Completed",
  Completed: "Completed",
  IN_PROGRESS: "In Progress",
  "In Progress": "In Progress",
  DELAYED: "In Progress",
  Delayed: "In Progress",
  NOT_STARTED: "Not Started",
  "Not Started": "Not Started",
  NOT_APPLICABLE: "Not Applicable",
  "Not Applicable": "Not Applicable",
};

function normalizeServerStageStatus(
  status?: string,
  notApplicable?: boolean,
): ActivityStageStatus | undefined {
  if (notApplicable) return "Not Applicable";
  if (!status) return undefined;
  return SERVER_STAGE_STATUS[status];
}

export function stageOriginalDate(
  stage: Pick<
    ProcurementActivityRoadmapStage,
    "ethiopianDate" | "gregorianDate"
  >,
): TrackingDateValue {
  const gregorian = stage.gregorianDate || "";
  return {
    ethiopian:
      stage.ethiopianDate ||
      (gregorian && isIsoDate(gregorian.slice(0, 10))
        ? toEthiopianDateString(gregorian.slice(0, 10))
        : ""),
    gregorian,
  };
}

function mapStageRevisions(
  revisions: ProcurementActivityRoadmapStage["revisions"],
): ActivityStageRevision[] {
  return (revisions || []).map((r) => {
    const startIso = r.revisedStartDate?.slice(0, 10) || "";
    const endIso = r.revisedEndDate?.slice(0, 10) || "";
    return {
      revisionNumber: r.revisionNo ?? 1,
      createdAt: r.createdAt || "",
      reason: r.reason || "",
      targetDate: {
        ethiopian: isIsoDate(startIso)
          ? toEthiopianDateString(startIso)
          : startIso,
        gregorian: startIso,
      },
      ...(endIso
        ? {
            endTargetDate: {
              ethiopian: isIsoDate(endIso)
                ? toEthiopianDateString(endIso)
                : endIso,
              gregorian: endIso,
            },
          }
        : {}),
    };
  });
}

export function createInitialActivityTrackingRecord(
  projectCode: string,
  planReference: string,
  activity: ProcurementActivitySummary,
): OfficerActivityTrackingRecord {
  const roadmap = activity.details?.roadmap ?? [];

  // Activities created before roadmap capture remain summary-only.  New and
  // fixture activities use their approved roadmap as the single source of truth.
  if (roadmap.length === 0) {
    return summaryTrackingRecord(projectCode, planReference, activity);
  }

  const currentStageIndex = roadmap.findIndex(
    (stage) => stage.name === activity.currentStage,
  );
  const stages = roadmap.map((stage, index): ActivityStageTracking => {
    const normalizedStatus = normalizeServerStageStatus(
      stage.status,
      stage.notApplicable,
    );
    const revisions = mapStageRevisions(stage.revisions);

    if (normalizedStatus === "Not Applicable") {
      return {
        remarks: stage.remarks || "",
        revisions,
        stageName: stage.name,
        status: "Not Applicable",
      };
    }

    const explicitNotStarted = normalizedStatus === "Not Started";
    const explicitCompleted =
      normalizedStatus === "Completed" ||
      Boolean(
        stage.actualEndDate ||
        (stage.actualDate &&
          normalizedStatus !== "In Progress" &&
          !explicitNotStarted),
      );
    const explicitInProgress =
      normalizedStatus === "In Progress" ||
      (Boolean(stage.actualStartDate) && !explicitCompleted);

    const completed =
      explicitCompleted ||
      activity.status === "Completed" ||
      (currentStageIndex >= 0 &&
        index < currentStageIndex &&
        !explicitNotStarted);
    const inProgress =
      !completed &&
      (explicitInProgress ||
        (currentStageIndex >= 0 &&
          index === currentStageIndex &&
          !explicitNotStarted &&
          activity.status !== "Not Started"));

    const rawActual = (stage.actualEndDate || stage.actualDate || "").slice(
      0,
      10,
    );
    const actualDateVal = completed
      ? rawActual || stage.gregorianDate || stage.ethiopianDate || undefined
      : undefined;

    return {
      ...(actualDateVal
        ? {
            actualDate: {
              ethiopian: isIsoDate(actualDateVal)
                ? toEthiopianDateString(actualDateVal)
                : stage.ethiopianDate || actualDateVal,
              gregorian: actualDateVal,
            },
          }
        : {}),
      remarks: stage.remarks || "",
      revisions,
      stageName: stage.name,
      status: completed
        ? "Completed"
        : inProgress
          ? "In Progress"
          : "Not Started",
    };
  });
  const applicableStages = stages.filter(
    (stage) => stage.status !== "Not Applicable",
  );
  const completedStages = applicableStages.filter(
    (stage) => stage.status === "Completed",
  ).length;
  const currentStage =
    currentStageIndex >= 0 ? stages[currentStageIndex] : undefined;
  const hasSignedContract =
    currentStage?.stageName === "Signed Contract" ||
    stages.some(
      (stage, idx) =>
        stage.stageName === "Signed Contract" &&
        (stage.status === "Completed" ||
          (currentStageIndex >= 0 && idx <= currentStageIndex)),
    );

  return {
    activityReference: activity.reference,
    activityStatus:
      activity.status === "Completed" || hasSignedContract ? "Cleared" : "New",
    generalRemarks:
      activity.status === "Completed"
        ? "Procurement and contract completion have been recorded."
        : hasSignedContract
          ? "Contract signature has been recorded; implementation is under way."
          : "",
    planReference,
    processStatus:
      activity.status === "Completed"
        ? "Completed"
        : hasSignedContract
          ? "Signed"
          : currentStage?.stageName.toLowerCase().includes("evaluation") ||
              currentStage?.stageName.toLowerCase().includes("bid submission")
            ? "Bid Opened / Under Evaluation"
            : "Under Implementation",
    progressPercent:
      applicableStages.length === 0
        ? 0
        : Math.round((completedStages / applicableStages.length) * 100),
    projectCode,
    stages,
    updatedAt: "",
  };
}

function summaryTrackingRecord(
  projectCode: string,
  planReference: string,
  activity: ProcurementActivitySummary,
): OfficerActivityTrackingRecord {
  return {
    activityReference: activity.reference,
    activityStatus: activity.status === "Completed" ? "Cleared" : "New",
    generalRemarks: "",
    planReference,
    processStatus:
      activity.status === "Completed"
        ? "Completed"
        : activity.status === "Not Started"
          ? "Pending Implementation"
          : "Under Implementation",
    progressPercent:
      activity.status === "Completed"
        ? 100
        : activity.status === "Not Started"
          ? 0
          : 50,
    projectCode,
    stages: [],
    updatedAt: "",
  };
}

/**
 * Tracking for a roadmap stage that has no tracking record saved in this
 * browser. Uses what the server knows about the stage (status and actual
 * completion date) and treats stages before the activity's current stage as
 * completed, so finished stages with past dates are not reported as delayed.
 */
export function defaultStageTracking(
  activity: Pick<ProcurementActivitySummary, "currentStage" | "status"> & {
    details?: { roadmap?: readonly ProcurementActivityRoadmapStage[] };
  },
  stage: ProcurementActivityRoadmapStage,
): ActivityStageTracking {
  const actualIso = (stage.actualEndDate || stage.actualDate || "").slice(
    0,
    10,
  );
  const normalizedStatus = normalizeServerStageStatus(
    stage.status,
    stage.notApplicable,
  );
  const roadmap = activity.details?.roadmap ?? [];
  const currentIndex = roadmap.findIndex(
    (entry) => entry.name === activity.currentStage,
  );
  const stageIndex = roadmap.findIndex((entry) => entry.name === stage.name);

  let status: ActivityStageStatus;
  if (normalizedStatus === "Not Applicable") {
    status = "Not Applicable";
  } else if (activity.status === "Completed") {
    status = "Completed";
  } else if (normalizedStatus === "Completed" || Boolean(stage.actualEndDate)) {
    status = "Completed";
  } else if (
    normalizedStatus === "In Progress" ||
    (Boolean(stage.actualStartDate) && normalizedStatus !== "Not Started")
  ) {
    status = "In Progress";
  } else if (normalizedStatus === "Not Started") {
    status = "Not Started";
  } else if (actualIso) {
    status = "Completed";
  } else if (
    stage.name === activity.currentStage &&
    activity.status !== "Not Started"
  ) {
    status = "In Progress";
  } else if (
    currentIndex >= 0 &&
    stageIndex >= 0 &&
    stageIndex < currentIndex
  ) {
    status = "Completed";
  } else {
    status = "Not Started";
  }

  return {
    ...(status === "Completed" && actualIso
      ? {
          actualDate: {
            ethiopian: isIsoDate(actualIso)
              ? toEthiopianDateString(actualIso)
              : actualIso,
            gregorian: actualIso,
          },
        }
      : {}),
    remarks: stage.remarks || "",
    revisions: mapStageRevisions(stage.revisions),
    stageName: stage.name,
    status,
  };
}

export function latestReachedRoadmapStage(
  roadmap: readonly ProcurementActivityRoadmapStage[],
  getTracking: (
    stage: ProcurementActivityRoadmapStage,
  ) => ActivityStageTracking,
  getActualDate?: (
    stage: ProcurementActivityRoadmapStage,
  ) => string | undefined,
): ProcurementActivityRoadmapStage | undefined {
  const reachedStages = roadmap
    .map((stage, index) => {
      const tracking = getTracking(stage);
      const actualDate =
        getActualDate?.(stage) ||
        stage.actualEndDate ||
        stage.actualDate ||
        stage.actualStartDate;
      const timestamp = actualDate ? Date.parse(actualDate) : Number.NaN;
      return { index, stage, timestamp, tracking };
    })
    .filter(
      ({ stage, timestamp, tracking }) =>
        !stage.notApplicable &&
        (tracking.status === "Completed" ||
          tracking.status === "In Progress" ||
          Number.isFinite(timestamp)),
    );

  const inProgressStages = reachedStages.filter(
    ({ tracking }) => tracking.status === "In Progress",
  );
  if (inProgressStages.length > 0) {
    const datedInProgressStages = inProgressStages.filter(({ timestamp }) =>
      Number.isFinite(timestamp),
    );
    if (datedInProgressStages.length > 0) {
      return datedInProgressStages.reduce((latest, candidate) =>
        candidate.timestamp > latest.timestamp ||
        (candidate.timestamp === latest.timestamp &&
          candidate.index > latest.index)
          ? candidate
          : latest,
      ).stage;
    }
    return inProgressStages.at(-1)?.stage;
  }

  const stagesWithActualDates = reachedStages.filter(({ timestamp }) =>
    Number.isFinite(timestamp),
  );
  if (stagesWithActualDates.length > 0) {
    return stagesWithActualDates.reduce((latest, candidate) =>
      candidate.timestamp > latest.timestamp ||
      (candidate.timestamp === latest.timestamp &&
        candidate.index > latest.index)
        ? candidate
        : latest,
    ).stage;
  }

  return reachedStages.at(-1)?.stage;
}

export function effectiveTargetDate(
  originalDate: TrackingDateValue,
  tracking: ActivityStageTracking | undefined,
) {
  return tracking?.revisions?.at(-1)?.targetDate ?? originalDate;
}

export interface CalculateDelayDaysOptions {
  plannedEndDate?: string;
}

export function calculateDelayDays(
  originalDate: TrackingDateValue,
  tracking: ActivityStageTracking | undefined,
  todayIso = new Date().toISOString().slice(0, 10),
  options?: CalculateDelayDaysOptions,
) {
  if (tracking?.status === "Not Applicable") return 0;

  const isCompleted = tracking?.status === "Completed";
  const lastRevision = tracking?.revisions?.at(-1);
  const plannedEnd = options?.plannedEndDate?.slice(0, 10) ?? "";

  let targetSource: string;
  if (isCompleted) {
    if (lastRevision?.endTargetDate?.gregorian) {
      targetSource = lastRevision.endTargetDate.gregorian;
    } else if (lastRevision) {
      targetSource = lastRevision.targetDate.gregorian;
    } else if (isIsoDate(plannedEnd)) {
      targetSource = plannedEnd;
    } else {
      targetSource = originalDate.gregorian;
    }
  } else {
    targetSource = effectiveTargetDate(originalDate, tracking).gregorian;
  }

  const target = targetSource.slice(0, 10);
  if (!isIsoDate(target)) return null;

  const comparisonDate = isCompleted
    ? tracking?.actualDate?.gregorian?.slice(0, 10) || todayIso
    : todayIso;
  if (!isIsoDate(comparisonDate)) return null;

  return Math.max(0, differenceInCalendarDays(target, comparisonDate));
}

export interface ResolvedRoadmapStageDelay {
  activeDelayDays: number;
  blocking: boolean;
  delayDays: number | null;
  originalDate: TrackingDateValue;
  stage: ProcurementActivityRoadmapStage;
  status: ActivityStageStatus;
  targetDate: TrackingDateValue;
  tracking: ActivityStageTracking;
}

/**
 * Resolves per-stage and activity-wide delay days consistently across outside
 * lists, activity overview summaries, and roadmap views. Only active
 * "In Progress" stages and the first blocking incomplete "Not Started" stage
 * accrue active overdue days against `todayIso`; downstream unreached
 * "Not Started" stages return `delayDays: null` and `activeDelayDays: 0`.
 */
export function resolveRoadmapStageDelays(
  roadmap: readonly ProcurementActivityRoadmapStage[],
  getTracking: (stage: ProcurementActivityRoadmapStage) => ActivityStageTracking,
  todayIso = new Date().toISOString().slice(0, 10),
): {
  blockingIndex: number;
  maxActiveDelay: number;
  stages: ResolvedRoadmapStageDelay[];
} {
  const entries = roadmap.map((stage) => {
    const tracking = getTracking(stage);
    const originalDate = stageOriginalDate(stage);
    const targetDate = effectiveTargetDate(originalDate, tracking);
    return {
      originalDate,
      stage,
      status: tracking.status,
      targetDate,
      tracking,
    };
  });

  const firstInProgressIndex = entries.findIndex(
    (entry) => entry.status === "In Progress",
  );
  const firstNotStartedIndex = entries.findIndex(
    (entry) => entry.status === "Not Started",
  );
  const blockingIndex =
    firstInProgressIndex >= 0 ? firstInProgressIndex : firstNotStartedIndex;

  let maxActiveDelay = 0;
  const stages: ResolvedRoadmapStageDelay[] = entries.map((entry, index) => {
    const { originalDate, stage, status, targetDate, tracking } = entry;
    let delayDays: number | null = null;
    let activeDelayDays = 0;
    const blocking = index === blockingIndex;

    if (status === "Not Applicable") {
      delayDays = null;
      activeDelayDays = 0;
    } else if (status === "Completed") {
      delayDays = calculateDelayDays(originalDate, tracking, todayIso, {
        plannedEndDate:
          stage.currentTargetEndDate || stage.plannedEndDate || undefined,
      });
      activeDelayDays = 0;
    } else if (status === "In Progress") {
      delayDays = calculateDelayDays(originalDate, tracking, todayIso);
      activeDelayDays = Math.max(0, delayDays ?? 0);
    } else if (status === "Not Started") {
      if (blockingIndex >= 0 && index <= blockingIndex) {
        delayDays = calculateDelayDays(originalDate, tracking, todayIso);
        activeDelayDays = Math.max(0, delayDays ?? 0);
      } else {
        delayDays = null;
        activeDelayDays = 0;
      }
    }

    if (activeDelayDays > maxActiveDelay) {
      maxActiveDelay = activeDelayDays;
    }

    return {
      activeDelayDays,
      blocking,
      delayDays,
      originalDate,
      stage,
      status,
      targetDate,
      tracking,
    };
  });

  return { blockingIndex, maxActiveDelay, stages };
}

export function resolveActivityDelayDays(
  roadmap: readonly ProcurementActivityRoadmapStage[],
  getTracking: (stage: ProcurementActivityRoadmapStage) => ActivityStageTracking,
  activityStatus?: string,
  displayStatus?: string,
  todayIso = new Date().toISOString().slice(0, 10),
) {
  if (
    displayStatus === "Completed" ||
    displayStatus === "Terminated" ||
    activityStatus === "Completed" ||
    activityStatus === "Cancelled"
  ) {
    return 0;
  }

  return resolveRoadmapStageDelays(roadmap, getTracking, todayIso)
    .maxActiveDelay;
}

export interface ResolvedTrackerCurrentStage {
  activeDelayDays: number;
  delayDays: number | null;
  name: string;
  originalDate: TrackingDateValue;
  stage?: ProcurementActivityRoadmapStage;
  status: ActivityStageStatus;
  targetDate: TrackingDateValue;
}

export function resolveTrackerCurrentStage(
  activity: Pick<ProcurementActivitySummary, "currentStage" | "status"> & {
    details?: { roadmap?: readonly ProcurementActivityRoadmapStage[] };
  },
  getTracking: (stage: ProcurementActivityRoadmapStage) => ActivityStageTracking,
  todayIso = new Date().toISOString().slice(0, 10),
  displayStatus?: string,
): ResolvedTrackerCurrentStage {
  const roadmap = activity.details?.roadmap ?? [];
  if (roadmap.length === 0) {
    return {
      activeDelayDays: 0,
      delayDays: 0,
      name: activity.currentStage || "—",
      originalDate: { ethiopian: "", gregorian: "" },
      status:
        activity.status === "Completed" || displayStatus === "Completed"
          ? "Completed"
          : "Not Started",
      targetDate: { ethiopian: "", gregorian: "" },
    };
  }

  const resolved = resolveRoadmapStageDelays(roadmap, getTracking, todayIso);
  const inProgressStage = resolved.stages.find(
    (entry) => entry.status === "In Progress",
  );
  const declaredStage = resolved.stages.find(
    (entry) => entry.stage.name === activity.currentStage,
  );
  const usableActiveDeclaredStage =
    declaredStage &&
    declaredStage.status !== "Not Applicable" &&
    declaredStage.status !== "Completed"
      ? declaredStage
      : undefined;
  const firstIncompleteStage = resolved.stages.find(
    (entry) =>
      entry.status !== "Completed" && entry.status !== "Not Applicable",
  );
  const usableDeclaredStage =
    declaredStage && declaredStage.status !== "Not Applicable"
      ? declaredStage
      : undefined;
  const lastApplicableStage = [...resolved.stages]
    .reverse()
    .find((entry) => entry.status !== "Not Applicable");

  const chosen =
    inProgressStage ??
    usableActiveDeclaredStage ??
    firstIncompleteStage ??
    usableDeclaredStage ??
    lastApplicableStage ??
    resolved.stages[resolved.stages.length - 1];

  const isClosed =
    displayStatus === "Completed" ||
    displayStatus === "Terminated" ||
    activity.status === "Completed" ||
    activity.status === "Cancelled";

  return {
    activeDelayDays: isClosed ? 0 : chosen.activeDelayDays,
    delayDays: isClosed ? 0 : chosen.delayDays,
    name: chosen.stage.name,
    originalDate: chosen.originalDate,
    stage: chosen.stage,
    status: chosen.status,
    targetDate: chosen.targetDate,
  };
}

export interface BackendActivityDelaySummary {
  activeDelayDays: number;
  blockingStageName: string;
  blockingStageOriginalDate: string;
  blockingStagePlannedEndDate: string;
  blockingStageRemarks: string;
  blockingStageStatus: ActivityStageStatus;
  blockingStageTargetDate: string;
  isClosed: boolean;
}

function toIsoDateValue(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  }
  if (typeof value === "object" && "gregorian" in value) {
    return toIsoDateValue((value as { gregorian?: unknown }).gregorian);
  }
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const prefix = trimmed.slice(0, 10);
  if (isIsoDate(prefix)) return prefix;
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed)
    ? ""
    : new Date(parsed).toISOString().slice(0, 10);
}

/**
 * Resolves delay metrics directly from raw backend activity/plan shapes
 * using the exact same stage-normalization and active/blocking rules as the
 * Activity Tracker. Falls back to `currentTargetEndDate || plannedEndDate`
 * only when a stage has no start-target date recorded (e.g. minimal fixtures).
 */
export function resolveBackendActivityDelaySummary(
  activity: {
    id?: string;
    reference?: string;
    currentStage?: string | null;
    status?: string;
    stages?: readonly any[];
    details?: { roadmap?: readonly ProcurementActivityRoadmapStage[] };
    roadmap?: readonly any[];
  },
  todayIso = new Date().toISOString().slice(0, 10),
  trackingRecord?: OfficerActivityTrackingRecord,
): BackendActivityDelaySummary {
  const upperActStatus = String(activity.status || "")
    .trim()
    .toUpperCase();
  const isActClosed =
    upperActStatus === "COMPLETED" ||
    upperActStatus === "CANCELLED" ||
    upperActStatus === "CANCELED" ||
    upperActStatus === "TERMINATED" ||
    trackingRecord?.processStatus === "Completed" ||
    trackingRecord?.processStatus === "Canceled" ||
    trackingRecord?.progressPercent === 100;

  const rawStages =
    activity.stages && activity.stages.length > 0
      ? activity.stages
      : activity.details?.roadmap && activity.details.roadmap.length > 0
        ? activity.details.roadmap
        : activity.roadmap || [];

  const normalizedRoadmap: ProcurementActivityRoadmapStage[] = rawStages.map(
    (st: any, idx: number) => {
      const normalizedStatus = normalizeServerStageStatus(
        st.status,
        Boolean(st.isNotApplicable || st.notApplicable),
      );
      const isNA = normalizedStatus === "Not Applicable";
      const rawPlannedStart =
        toIsoDateValue(st.plannedStartDate) ||
        toIsoDateValue(st.gregorianDate) ||
        toIsoDateValue(st.originalPlannedDate);
      const rawTargetStart =
        toIsoDateValue(st.currentTargetStartDate) ||
        toIsoDateValue(st.revisedTargetDate);
      const rawPlannedEnd = toIsoDateValue(st.plannedEndDate);
      const rawTargetEnd = toIsoDateValue(st.currentTargetEndDate);
      const rawRevisions = Array.isArray(st.revisions) ? st.revisions : [];
      const hasRevisions = rawRevisions.length > 0;

      const gregorianDate = isNA
        ? ""
        : (hasRevisions
            ? rawPlannedStart || rawTargetStart || rawPlannedEnd || rawTargetEnd
            : rawTargetStart ||
              rawPlannedStart ||
              rawTargetEnd ||
              rawPlannedEnd) || "";

      const isComp =
        normalizedStatus === "Completed" || Boolean(toIsoDateValue(st.actualEndDate));
      const actualEndDate = isNA
        ? ""
        : toIsoDateValue(st.actualEndDate) ||
          (isComp ? toIsoDateValue(st.actualDate) : "");
      const actualStartDate = isNA ? "" : toIsoDateValue(st.actualStartDate);

      return {
        id: st.id,
        stageTypeId: st.stageTypeId,
        sequence: st.sequence ?? idx + 1,
        name:
          st.stageType?.label ||
          st.name ||
          st.stageName ||
          `Stage ${st.sequence || idx + 1}`,
        allowNotApplicable: Boolean(st.allowNotApplicable ?? true),
        days: String(st.plannedDays || st.days || 14),
        ethiopianDate: isNA
          ? ""
          : typeof st.ethiopianDate === "string" && st.ethiopianDate
            ? st.ethiopianDate
            : isIsoDate(gregorianDate)
              ? toEthiopianDateString(gregorianDate)
              : "",
        gregorianDate,
        notApplicable: isNA,
        remarks: st.remarks || st.reason || "",
        plannedStartDate: rawPlannedStart || undefined,
        plannedEndDate: rawPlannedEnd || undefined,
        currentTargetStartDate: rawTargetStart || undefined,
        currentTargetEndDate: rawTargetEnd || undefined,
        actualStartDate: actualStartDate || undefined,
        actualEndDate: actualEndDate || undefined,
        actualDate: actualEndDate || undefined,
        status: isNA
          ? "Not Applicable"
          : isComp
            ? "Completed"
            : normalizedStatus === "In Progress" || Boolean(actualStartDate)
              ? "In Progress"
              : "Not Started",
        revisions: rawRevisions.map((r: any, rIdx: number) => ({
          revisionNo: r.revisionNo ?? r.revisionNumber ?? rIdx + 1,
          revisedStartDate:
            toIsoDateValue(r.revisedStartDate) ||
            toIsoDateValue(r.targetDate) ||
            rawTargetStart ||
            rawTargetEnd ||
            "",
          revisedEndDate:
            toIsoDateValue(r.revisedEndDate) ||
            toIsoDateValue(r.endTargetDate) ||
            undefined,
          reason: r.reason || "",
          createdAt: r.createdAt || "",
        })),
      };
    },
  );

  const summaryStatus: ProcurementActivitySummary["status"] =
    upperActStatus === "COMPLETED"
      ? "Completed"
      : upperActStatus === "CANCELLED" || upperActStatus === "CANCELED"
        ? "Cancelled"
        : upperActStatus === "DELAYED"
          ? "Delayed"
          : upperActStatus === "NOT_STARTED"
            ? "Not Started"
            : "In Progress";

  const summaryActivity = {
    currentStage: activity.currentStage || "",
    status: summaryStatus,
    details: { roadmap: normalizedRoadmap },
  };

  const getTracking = (stage: ProcurementActivityRoadmapStage) => {
    const fallback = defaultStageTracking(summaryActivity, stage);
    const saved = trackingRecord?.stages?.find(
      (entry) =>
        entry.stageName.trim().toLowerCase() === stage.name.trim().toLowerCase(),
    );
    if (!saved) return fallback;
    return {
      ...fallback,
      ...saved,
      revisions: saved.revisions ?? fallback.revisions,
      remarks: saved.remarks || fallback.remarks,
    };
  };

  const resolvedRoadmap = resolveRoadmapStageDelays(
    normalizedRoadmap,
    getTracking,
    todayIso,
  );
  const resolvedCurrent = resolveTrackerCurrentStage(
    summaryActivity,
    getTracking,
    todayIso,
    isActClosed ? "Completed" : undefined,
  );

  const hasCompletedTerminalStage = resolvedRoadmap.stages.some(
    (entry) =>
      entry.status === "Completed" &&
      (entry.stage.name.toLowerCase().includes("contract completion") ||
        entry.stage.name.toLowerCase().includes("contract termination")),
  );
  const allClosed =
    normalizedRoadmap.length > 0 &&
    resolvedRoadmap.stages.every(
      (entry) =>
        entry.status === "Completed" || entry.status === "Not Applicable",
    );
  const isClosed = isActClosed || hasCompletedTerminalStage || allClosed;

  const delayedEntry =
    resolvedRoadmap.maxActiveDelay > 0
      ? resolvedRoadmap.stages.find(
          (entry) => entry.activeDelayDays === resolvedRoadmap.maxActiveDelay,
        )
      : undefined;

  const blockingEntry =
    delayedEntry ??
    resolvedRoadmap.stages.find(
      (entry) => entry.stage.name === resolvedCurrent.name,
    );

  const blockingStagePlannedEndDate =
    blockingEntry?.stage.currentTargetEndDate ||
    blockingEntry?.stage.plannedEndDate ||
    "";

  return {
    activeDelayDays: isClosed ? 0 : resolvedRoadmap.maxActiveDelay,
    blockingStageName:
      blockingEntry?.stage.name || activity.currentStage || "Procurement Stage",
    blockingStageOriginalDate: blockingEntry?.originalDate.gregorian || "",
    blockingStagePlannedEndDate,
    blockingStageRemarks:
      blockingEntry?.tracking.remarks || blockingEntry?.stage.remarks || "",
    blockingStageStatus:
      blockingEntry?.status || resolvedCurrent.status || "Not Started",
    blockingStageTargetDate: blockingEntry?.targetDate.gregorian || "",
    isClosed,
  };
}

export function readLocalActivityTrackingRecords(): OfficerActivityTrackingRecord[] {
  if (typeof window === "undefined") return [];
  try {
    return parseActivityTrackingRecords(
      window.localStorage.getItem(OFFICER_ACTIVITY_TRACKING_STORAGE_KEY),
    );
  } catch {
    return [];
  }
}

export function findActivityTrackingRecord(
  records: readonly OfficerActivityTrackingRecord[],
  projectCode: string,
  planReference: string,
  activityReference: string,
) {
  return records.find(
    (record) =>
      record.projectCode === projectCode &&
      record.planReference === planReference &&
      record.activityReference === activityReference,
  );
}

export function upsertActivityTrackingRecord(
  records: readonly OfficerActivityTrackingRecord[],
  nextRecord: OfficerActivityTrackingRecord,
) {
  return [
    ...records.filter(
      (record) =>
        record.projectCode !== nextRecord.projectCode ||
        record.planReference !== nextRecord.planReference ||
        record.activityReference !== nextRecord.activityReference,
    ),
    nextRecord,
  ];
}

export function parseActivityTrackingRecords(serialized: string | null) {
  if (!serialized) return [] as OfficerActivityTrackingRecord[];

  try {
    const parsed: unknown = JSON.parse(serialized);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .filter(isOfficerActivityTrackingRecord)
      .filter((record) => !record.activityReference.startsWith("MOA/"))
      .filter(
        (record) =>
          !isTestOrJunkActivity(
            record.activityReference,
            record.generalRemarks,
          ),
      );

    if (typeof window !== "undefined" && valid.length < parsed.length) {
      try {
        window.localStorage.setItem(
          OFFICER_ACTIVITY_TRACKING_STORAGE_KEY,
          JSON.stringify(valid),
        );
      } catch {}
    }

    return valid;
  } catch {
    return [];
  }
}

function differenceInCalendarDays(fromIso: string, toIso: string) {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  return Math.floor((to - from) / 86_400_000);
}

function isIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    date.getUTCFullYear() === Number(match[1]) &&
    date.getUTCMonth() + 1 === Number(match[2]) &&
    date.getUTCDate() === Number(match[3])
  );
}

function isOfficerActivityTrackingRecord(
  value: unknown,
): value is OfficerActivityTrackingRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<OfficerActivityTrackingRecord>;
  return (
    typeof record.activityReference === "string" &&
    isActivityWorkflowStatus(record.activityStatus) &&
    typeof record.generalRemarks === "string" &&
    typeof record.planReference === "string" &&
    isActivityProcessStatus(record.processStatus) &&
    typeof record.progressPercent === "number" &&
    record.progressPercent >= 0 &&
    record.progressPercent <= 100 &&
    typeof record.projectCode === "string" &&
    Array.isArray(record.stages) &&
    record.stages.every(isActivityStageTracking) &&
    typeof record.updatedAt === "string"
  );
}

function isActivityStageTracking(
  value: unknown,
): value is ActivityStageTracking {
  if (!value || typeof value !== "object") return false;
  const stage = value as Partial<ActivityStageTracking>;
  return (
    (stage.actualDate === undefined || isTrackingDate(stage.actualDate)) &&
    typeof stage.remarks === "string" &&
    Array.isArray(stage.revisions) &&
    stage.revisions.every(isActivityStageRevision) &&
    typeof stage.stageName === "string" &&
    isActivityStageStatus(stage.status)
  );
}

function isActivityStageRevision(
  value: unknown,
): value is ActivityStageRevision {
  if (!value || typeof value !== "object") return false;
  const revision = value as Partial<ActivityStageRevision>;
  return (
    typeof revision.createdAt === "string" &&
    typeof revision.reason === "string" &&
    revision.reason.trim().length > 0 &&
    typeof revision.revisionNumber === "number" &&
    Number.isInteger(revision.revisionNumber) &&
    revision.revisionNumber > 0 &&
    isTrackingDate(revision.targetDate)
  );
}

function isTrackingDate(value: unknown): value is TrackingDateValue {
  if (!value || typeof value !== "object") return false;
  const date = value as Partial<TrackingDateValue>;
  return (
    typeof date.ethiopian === "string" && typeof date.gregorian === "string"
  );
}

function isActivityProcessStatus(
  value: unknown,
): value is ActivityProcessStatus {
  return (
    value === "Bid Opened / Under Evaluation" ||
    value === "Canceled" ||
    value === "Completed" ||
    value === "Draft Contract / Negotiation" ||
    value === "Pending Implementation" ||
    value === "Signed" ||
    value === "Supplier Shortlisted" ||
    value === "Under Implementation"
  );
}

function isActivityWorkflowStatus(
  value: unknown,
): value is ActivityWorkflowStatus {
  return (
    value === "Cleared" ||
    value === "Modified / Cleared" ||
    value === "New" ||
    value === "Submitted" ||
    value === "Under Review"
  );
}

function isActivityStageStatus(value: unknown): value is ActivityStageStatus {
  return (
    value === "Completed" ||
    value === "In Progress" ||
    value === "Not Applicable" ||
    value === "Not Started"
  );
}
