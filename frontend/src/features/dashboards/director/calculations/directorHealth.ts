import type { BackendPlan } from "@/lib/plansApi";
import {
  resolveBackendActivityDelaySummary,
  type OfficerActivityTrackingRecord,
} from "@/features/activity-tracker/data/officerActivityTracking";
import type {
  CriticalDelay,
  DirectorateHealthMetrics,
  FinancialCapitalSummary,
} from "../directorData";

// Only plans in execution can have delayed activities; draft, submitted and
// under-review plans have not started their schedules.
const EXECUTION_PLAN_STATUSES = new Set([
  "APPROVED",
  "FINALLY_APPROVED",
  "MANAGEMENT_APPROVED",
  "UPDATE_REQUESTED",
]);
const FINISHED_ACTIVITY_STATUSES = new Set([
  "COMPLETED",
  "CANCELLED",
  "CANCELED",
  "TERMINATED",
]);
const CRITICAL_DELAY_DAYS = 7;

/**
 * Identify critical delays (>7 days past effective target date) using the
 * shared Activity Tracker delay resolution so Dashboard counts and Activity
 * Tracker views stay in sync.
 */
export function computeCriticalDelays(
  filteredPlans: BackendPlan[],
  currentTime: number,
  trackingRecords: readonly OfficerActivityTrackingRecord[] = [],
): CriticalDelay[] {
  const delays: CriticalDelay[] = [];
  if (!currentTime) return delays;
  const todayIso = new Date(currentTime).toISOString().slice(0, 10);

  for (const plan of filteredPlans) {
    if (!EXECUTION_PLAN_STATUSES.has(String(plan.status))) continue;
    for (const act of plan.activities || []) {
      if (FINISHED_ACTIVITY_STATUSES.has(String(act.status))) continue;
      const tracking = trackingRecords.find(
        (tr) =>
          (act.reference &&
            tr.activityReference.trim().toLowerCase() ===
              act.reference.trim().toLowerCase()) ||
          tr.activityReference.trim().toLowerCase() ===
            String(act.id || "")
              .trim()
              .toLowerCase(),
      );
      const summary = resolveBackendActivityDelaySummary(
        act as any,
        todayIso,
        tracking,
      );
      if (summary.isClosed) continue;

      const hasExplicitDelayWithoutDate =
        summary.activeDelayDays === 0 &&
        String(act.status) === "DELAYED" &&
        !summary.blockingStageTargetDate &&
        !summary.blockingStagePlannedEndDate;

      if (
        summary.activeDelayDays > CRITICAL_DELAY_DAYS ||
        hasExplicitDelayWithoutDate
      ) {
        const deadline =
          summary.blockingStageTargetDate ||
          summary.blockingStagePlannedEndDate ||
          plan.createdAt ||
          "";

        delays.push({
          id: act.id,
          activityTitle: act.description || "Procurement Activity",
          fullTitle: act.description || "Procurement Activity",
          projectName: plan.project?.name || plan.title || "Project",
          directorate: plan.project?.name || plan.organization || "—",
          delayDetail: summary.blockingStageName,
          stageName: summary.blockingStageName,
          daysOverdue: summary.activeDelayDays,
          status: "Delayed",
          assignedOfficer:
            plan.creator?.displayName ||
            plan.creator?.name ||
            "Assigned Officer",
          plannedCompletionDate: deadline ? deadline.slice(0, 10) : "",
          currentBottleneck:
            summary.blockingStageRemarks || "Pending stage completion",
        });
      }
    }
  }

  return delays.sort((left, right) => right.daysOverdue - left.daysOverdue);
}

/**
 * Health & bottleneck metrics
 */
export function computeDirectorHealthMetrics(
  financialSummary: FinancialCapitalSummary,
  criticalDelays: CriticalDelay[],
): DirectorateHealthMetrics {
  let bottleneckStage = "None detected";
  if (criticalDelays.length > 0) {
    const stageDelayCounts: Record<string, number> = {};
    criticalDelays.forEach((d) => {
      const stage = d.stageName || d.delayDetail || "Unknown Stage";
      stageDelayCounts[stage] = (stageDelayCounts[stage] || 0) + 1;
    });
    const sorted = Object.entries(stageDelayCounts).sort((a, b) => b[1] - a[1]);
    if (sorted[0] && sorted[0][0]) {
      bottleneckStage = `${sorted[0][0]} (${sorted[0][1]} active delays)`;
    }
  }

  return {
    contractExecutionRate: financialSummary.contractExecutionRatePct,
    disbursementPace: financialSummary.disbursedOfContractedPct,
    scheduleAdherence:
      criticalDelays.length === 0
        ? 100
        : Math.max(0, 100 - criticalDelays.length * 5),
    nextAuditDate: "Not scheduled",
    bottleneckStage,
    standardDaysPerStage: 14,
  };
}
