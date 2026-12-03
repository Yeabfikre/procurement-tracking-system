import {
  type ProcurementPlan,
  type PlanCategory,
  type PlanStatus,
  parseRejectionDetails,
} from "@/features/plans/plansData";
import { roadmapForMethod } from "@/features/projects/data/procurementActivityConfig";
import {
  activityStatusForPlanStatus,
  mapBackendActivityToProcurementActivitySummary,
  normalizePlanStatus,
} from "@/features/projects/data/officerActivityDrafts";
import {
  gregorianToEthiopian,
  formatEthiopianDate,
} from "@/features/projects/utils/ethiopianCalendar";

function toEthiopianDateString(isoDate?: string | null): string {
  if (!isoDate) return "";
  const cleanIso = isoDate.slice(0, 10);
  const ethiopianObj = gregorianToEthiopian(cleanIso);
  return ethiopianObj ? formatEthiopianDate(ethiopianObj) : "";
}

export interface BackendCommitteeVote {
  id: string;
  planId: string;
  round: number;
  memberId: string;
  decision: "APPROVE" | "REJECT";
  comment: string | null;
  createdAt: string;
  memberName?: string;
  memberRole?: string;
  memberEmail?: string;
}

export interface BackendPlanActivity {
  id: string;
  isActive?: boolean;
  reference?: string;
  description?: string;
  estimatedBudget: number;
  currency?: string;
  category?: string;
  procurementCategory?:
    "GOODS" | "WORKS" | "CONSULTANCY" | "NON_CONSULTING" | null;
  procurementMethodId?: string;
  procurementMethod?: {
    id: string;
    type?: string;
    code: string;
    label: string;
  };
  fundings?: {
    id?: string;
    fundingSource: string;
    loanGrantNumber?: string | null;
    allocationPct: number;
  }[];
  components?: {
    id?: string;
    component: string;
    allocationPct: number;
  }[];
  stages?: {
    id: string;
    activityId?: string;
    stageTypeId?: string;
    stageType?: {
      id: string;
      code: string;
      label: string;
    };
    sequence?: number;
    status: string;
    plannedStartDate?: string | null;
    plannedEndDate?: string | null;
    currentTargetStartDate?: string | null;
    currentTargetEndDate?: string | null;
    actualStartDate?: string | null;
    actualEndDate?: string | null;
    isNotApplicable?: boolean;
    remarks?: string | null;
    revisions?: {
      revisionNo: number;
      revisedStartDate: string;
      revisedEndDate?: string;
      reason: string;
      createdAt?: string;
    }[];
  }[];
  status?: string;
  version?: number;
  createdById?: string;
  creator?: { id: string; name: string; displayName?: string; email?: string };
  updatedById?: string;
  updatedByUser?: {
    id: string;
    name: string;
    displayName?: string;
    email?: string;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface BackendComment {
  id: string;
  entityType: "PLAN" | "ACTIVITY" | string;
  entityId: string;
  authorId: string;
  body: string;
  createdAt: string;
  author?: {
    id: string;
    name: string;
    displayName?: string;
    email?: string;
    role?: string;
    authRole?: string;
  };
}

export interface BackendPlan {
  id: string;
  projectId: string;
  status:
    | "DRAFT"
    | "SUBMITTED"
    | "WITH_COMMITTEE"
    | "COMMITTEE_ENDORSED"
    | "COMMITTEE_REJECTED"
    | "AWAITING_MANAGEMENT_APPROVAL"
    | "MANAGEMENT_APPROVED"
    | "MANAGEMENT_REJECTED"
    | "RETURNED_FOR_REVISION"
    | "APPROVED"
    | "REJECTED"
    | "CANCELLATION_REQUESTED"
    | "UPDATE_REQUESTED"
    | "CANCELLED"
    | string;
  version?: number;
  committeeRound?: number;
  committeeVoteDeadline?: string | null;
  title: string;
  budgetYear?: string | null;
  procurementCategory?:
    "GOODS" | "WORKS" | "CONSULTANCY" | "NON_CONSULTING" | null;
  periodStart: string;
  periodEnd: string;
  organization?: string | null;
  description?: string | null;
  gpnDate?: string | null;
  contractAwardDate?: string | null;
  approvalDate?: string | null;
  rejectionReason?: string | null;
  cancellationReason?: string | null;
  cancellationRequestedAt?: string | null;
  cancellationRequestedById?: string | null;
  cancellationApprovedAt?: string | null;
  cancellationApprovedById?: string | null;
  managementDecision?: "APPROVE" | "REJECT" | string | null;
  managementComment?: string | null;
  managementById?: string | null;
  managementByUser?: {
    id: string;
    name: string;
    displayName?: string;
    email?: string;
  } | null;
  managementAt?: string | null;
  directorRevisionComment?: string | null;
  comments?: BackendComment[];
  createdBy?: string;
  creator?: { id: string; name: string; displayName?: string; email?: string };
  updatedById?: string;
  updatedByUser?: {
    id: string;
    name: string;
    displayName?: string;
    email?: string;
  } | null;
  createdAt: string;
  updatedAt?: string;
  activities?: BackendPlanActivity[];
  project?: { id: string; code: string; name: string };
  committeeVotes?: BackendCommitteeVote[];
  committeeMembers?: {
    id: string;
    name: string;
    displayName?: string;
    email?: string;
    role?: string;
    authRole?: string;
  }[];
  parentPlanId?: string | null;
  parentPlan?: {
    id: string;
    title?: string;
    reference?: string;
    status?: string;
    activities?: BackendPlanActivity[];
  } | null;
  planType?: "ANNUAL" | "ADDITIONAL" | string | null;
  additionalPlanReason?: string | null;
}

export interface CreatePlanInput {
  projectId: string;
  title: string;
  budgetYear?: string;
  procurementCategory?: "GOODS" | "WORKS" | "CONSULTANCY" | "NON_CONSULTING";
  organization?: string;
  description?: string;
  periodStart: string;
  periodEnd: string;
  gpnDate?: string;
  contractAwardDate?: string;
  parentPlanId?: string;
  planType?: "ANNUAL" | "ADDITIONAL" | string;
  additionalPlanReason?: string;
}

export interface UpdatePlanInput {
  title?: string;
  budgetYear?: string;
  procurementCategory?: "GOODS" | "WORKS" | "CONSULTANCY" | "NON_CONSULTING";
  organization?: string;
  description?: string;
  periodStart?: string;
  periodEnd?: string;
  gpnDate?: string;
  contractAwardDate?: string | null;
  status?: "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";
  parentPlanId?: string;
  planType?: "ANNUAL" | "ADDITIONAL" | string;
  additionalPlanReason?: string;
}

import { apiClient, clearApiCache } from "./apiClient";

let _cachedPlans: BackendPlan[] | null = null;
let _cachedPlansTimestamp = 0;

export function getCachedPlans(): BackendPlan[] | null {
  return _cachedPlans;
}

export function setCachedPlans(plans: BackendPlan[]) {
  _cachedPlans = plans;
  _cachedPlansTimestamp = Date.now();
}

export function invalidatePlansCache() {
  _cachedPlans = null;
  _cachedPlansTimestamp = 0;
  clearApiCache("/plans");
  clearApiCache("/activities");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("moa-pts:plans-invalidated"));
  }
}

export async function fetchPlans(forceRefresh = false): Promise<BackendPlan[]> {
  try {
    const firstPage = await apiClient.get<any>("/plans", {
      params: { page: 1, pageSize: 500 },
      noCache: forceRefresh,
    });
    const getItems = (response: any): BackendPlan[] =>
      Array.isArray(response)
        ? response
        : Array.isArray(response?.items)
          ? response.items
          : Array.isArray(response?.data)
            ? response.data
            : Array.isArray(response?.data?.items)
              ? response.data.items
              : [];
    const totalPages =
      firstPage?.pagination?.totalPages ??
      firstPage?.data?.pagination?.totalPages ??
      1;
    const data = getItems(firstPage);
    if (Number.isInteger(totalPages) && totalPages > 1) {
      const laterPages = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, index) =>
          apiClient.get<any>("/plans", {
            params: { page: index + 2, pageSize: 500 },
            noCache: forceRefresh,
          }),
        ),
      );
      data.push(...laterPages.flatMap(getItems));
    }
    if (Array.isArray(data) && data.length > 0) {
      _cachedPlans = data;
      _cachedPlansTimestamp = Date.now();
    }
    return data;
  } catch (err) {
    console.warn("fetchPlans notice:", err);
    return _cachedPlans || [];
  }
}

export async function fetchPlanById(id: string): Promise<BackendPlan> {
  const res = await apiClient.get<any>(`/plans/${encodeURIComponent(id)}`);
  return res.data || res;
}

export async function createPlan(data: CreatePlanInput): Promise<BackendPlan> {
  invalidatePlansCache();
  const res = await apiClient.post<any>("/plans", data);
  return res.data || res;
}

export async function updatePlan(
  id: string,
  data: UpdatePlanInput,
): Promise<BackendPlan> {
  invalidatePlansCache();
  const res = await apiClient.patch<any>(
    `/plans/${encodeURIComponent(id)}`,
    data,
  );
  return res.data || res;
}

export async function deletePlan(id: string): Promise<void> {
  await apiClient.delete(`/plans/${encodeURIComponent(id)}`);
  invalidatePlansCache();
}

/** Officer submits draft plan to Director */
export async function submitPlanForReview(id: string): Promise<BackendPlan> {
  invalidatePlansCache();
  const res = await apiClient.post<any>(
    `/plans/${encodeURIComponent(id)}/submit`,
  );
  return res.data || res;
}

/** Director approves plan and forwards to Endorsing Committee */
export async function sendPlanToCommittee(
  id: string,
  deadlineDate?: string,
  deadlineDays?: number,
): Promise<BackendPlan> {
  const res = await apiClient.post<any>(
    `/plans/${encodeURIComponent(id)}/send-to-committee`,
    {
      deadlineDate,
      committeeVoteDeadline: deadlineDate,
      deadlineDays,
    },
  );
  invalidatePlansCache();
  return res.data || res;
}

/** Director rejects/returns plan to Officer with feedback */
export async function rejectPlan(
  id: string,
  reason: string,
): Promise<BackendPlan> {
  const res = await apiClient.post<any>(
    `/plans/${encodeURIComponent(id)}/reject`,
    { reason },
  );
  return res.data || res;
}

/** Committee member votes on plan */
export async function submitVote(
  planId: string,
  decision: "APPROVE" | "REJECT",
  comment?: string,
  voterUserId?: string,
  voterEmail?: string,
): Promise<BackendPlan> {
  const res = await apiClient.post<any>(
    `/plans/${encodeURIComponent(planId)}/vote`,
    {
      decision,
      comment,
      voterUserId,
      voterEmail,
    },
  );
  return res.data || res;
}

/** Management records approval or rejection */
export async function submitManagementDecision(
  planId: string,
  decision: "APPROVE" | "REJECT",
  comment?: string,
  userId?: string,
): Promise<BackendPlan> {
  const res = await apiClient.post<any>(
    `/plans/${encodeURIComponent(planId)}/management-decision`,
    { decision, comment, userId },
  );
  return res.data || res;
}

/** An approver returns a plan to its officer for revision with comments. */
export async function returnPlanForRevision(
  planId: string,
  comment: string,
  userId?: string,
): Promise<BackendPlan> {
  const res = await apiClient.post<any>(
    `/plans/${encodeURIComponent(planId)}/return-to-officer`,
    { comment, reason: comment, userId },
  );
  return res.data || res;
}

/** Fetch comments for a plan and its activities */
export async function fetchPlanComments(
  planId: string,
): Promise<BackendComment[]> {
  const res = await apiClient.get<any>(
    `/plans/${encodeURIComponent(planId)}/comments`,
  );
  return Array.isArray(res) ? res : res.data || [];
}

/** Add a comment to a plan or activity */
export async function addPlanComment(
  planId: string,
  entityType: "PLAN" | "ACTIVITY",
  entityId: string,
  body: string,
  userId?: string,
): Promise<BackendComment> {
  const res = await apiClient.post<any>(
    `/plans/${encodeURIComponent(planId)}/comments`,
    { entityType, entityId, body, userId },
  );
  return res.data || res;
}

export function mapBackendPlanToFrontend(
  backendPlan: BackendPlan,
  currentMemberId?: string,
  currentMemberEmail?: string,
): ProcurementPlan {
  // Map category
  let category: PlanCategory = "Per Activity";
  const rawCat = backendPlan.procurementCategory || "";
  if (rawCat === "WORKS") category = "Works";
  else if (rawCat === "CONSULTANCY") category = "Consultancy Services";
  else if (rawCat === "NON_CONSULTING") category = "Non-Consulting Services";

  // Map status
  let status: PlanStatus = "Draft";
  if (backendPlan.status === "WITH_COMMITTEE") status = "Committee Review";
  else if (
    backendPlan.status === "COMMITTEE_ENDORSED" ||
    backendPlan.status === "AWAITING_MANAGEMENT_APPROVAL"
  )
    status = "Awaiting Management Approval";
  else if (backendPlan.status === "COMMITTEE_REJECTED")
    status = "Committee Rejected";
  else if (
    backendPlan.status === "MANAGEMENT_APPROVED" ||
    backendPlan.status === "APPROVED"
  )
    status = "Finally Approved";
  else if (backendPlan.status === "MANAGEMENT_REJECTED")
    status = "Management Rejected";
  else if (backendPlan.status === "RETURNED_FOR_REVISION")
    status = "Returned for Revision";
  else if (backendPlan.status === "CANCELLATION_REQUESTED")
    status = "Cancellation Requested";
  else if (backendPlan.status === "CANCELLED") status = "Cancelled";
  else if (backendPlan.status === "REJECTED") status = "Returned";
  else if (backendPlan.status === "SUBMITTED") status = "Submitted to Director";
  else if (backendPlan.status === "UPDATE_REQUESTED")
    status = "Update Requested";
  else if (backendPlan.status === "DRAFT") status = "Draft";

  // Calculate estimated total and activities count from activities and parentPlan activities
  const directActs = backendPlan.activities || [];
  const parentActs = backendPlan.parentPlan?.activities || [];
  const directActKeys = new Set(
    directActs
      .map((a: any) => (a.reference || a.id || "").toLowerCase().trim())
      .filter(Boolean),
  );
  const uniqueParentActs = parentActs.filter(
    (pa: any) =>
      !directActKeys.has((pa.reference || pa.id || "").toLowerCase().trim()),
  );
  const totalActivitiesCount = directActs.length + uniqueParentActs.length;

  let estimatedTotalNum = directActs.reduce(
    (sum, act) => sum + (act.estimatedBudget || 0),
    0,
  );
  if (uniqueParentActs.length > 0) {
    estimatedTotalNum += uniqueParentActs.reduce(
      (sum: number, act: any) => sum + (act.estimatedBudget || 0),
      0,
    );
  }

  // Format estimatedTotal as string
  const estimatedTotal =
    estimatedTotalNum > 0
      ? `${(estimatedTotalNum / 1000000).toFixed(1)}M ETB`
      : "0.0M ETB";

  // Calculate progress details from committeeVotes relation
  const votes = (backendPlan.committeeVotes || []).filter(
    (vote) =>
      backendPlan.committeeRound === undefined ||
      vote.round === backendPlan.committeeRound,
  );
  const approvalsCount = votes.filter((v) => v.decision === "APPROVE").length;
  const progress = Math.min(100, Math.round((approvalsCount / 5) * 100)); // 5 members total
  const progressText = `${approvalsCount} of 5 approved`;

  // Look for current member's decision in this plan (if provided)
  let committeeDecision: "Approved" | "Rejected" | undefined = undefined;
  let decisionRecordedDate: string | undefined = undefined;
  let rejectionReason: string | undefined =
    backendPlan.rejectionReason || undefined;

  if (currentMemberId || currentMemberEmail) {
    const cleanId = (currentMemberId || "").toLowerCase();
    const cleanEmail = (currentMemberEmail || "").toLowerCase();
    const myVote = votes.find(
      (v) =>
        (cleanId &&
          (v.memberId?.toLowerCase() === cleanId ||
            (v.memberEmail && v.memberEmail.toLowerCase() === cleanId))) ||
        (cleanEmail &&
          ((v.memberEmail && v.memberEmail.toLowerCase() === cleanEmail) ||
            v.memberId?.toLowerCase() === cleanEmail)),
    );
    if (myVote) {
      committeeDecision =
        myVote.decision === "APPROVE" ? "Approved" : "Rejected";
      decisionRecordedDate = new Date(myVote.createdAt).toLocaleDateString(
        "en-GB",
        {
          day: "numeric",
          month: "short",
          year: "numeric",
        },
      );
      rejectionReason = myVote.comment || undefined;
    }
  }

  // If rejectionReason is not set yet (e.g. current viewer is Director, Management, or an approving member),
  // pull the rejection reason/comments from any rejecting committee votes:
  const rejectVotes = votes.filter((v) => v.decision === "REJECT" && v.comment);
  if (!rejectionReason && rejectVotes.length > 0) {
    rejectionReason = rejectVotes[0].comment || undefined;
  }

  const managementDecision =
    backendPlan.managementDecision === "APPROVE"
      ? "Approved"
      : backendPlan.managementDecision === "REJECT"
        ? "Rejected"
        : undefined;
  const parsedRejection = parseRejectionDetails(rejectionReason);

  // Harvest all rejected activity refs across backend plan, parsed rejection, rejecting votes, and reviews
  const allRejectedActivityRefs = Array.from(
    new Set<string>([
      ...((backendPlan as any).rejectedActivityRefs || []),
      ...parsedRejection.rejectedActivityRefs,
      ...rejectVotes.flatMap(
        (v) => parseRejectionDetails(v.comment).rejectedActivityRefs,
      ),
      ...((backendPlan as any).reviews?.flatMap(
        (r: any) => parseRejectionDetails(r.notes).rejectedActivityRefs,
      ) || []),
    ]),
  );

  const effectiveRejectionScope =
    allRejectedActivityRefs.length > 0
      ? "SPECIFIC"
      : (backendPlan as any).rejectionScope || parsedRejection.scope;

  return {
    id: backendPlan.id,
    projectId: backendPlan.projectId || backendPlan.project?.id || "proj-id",
    projectCode: backendPlan.project?.code || "BREFONS",
    projectName: backendPlan.project?.name || "MoA Project",
    planName: backendPlan.title || "Untitled Plan",
    budgetYear: backendPlan.budgetYear || "2018 EFY",
    category,
    planPeriodFrom: backendPlan.periodStart
      ? new Date(backendPlan.periodStart).toISOString().split("T")[0]
      : "",
    planPeriodTo: backendPlan.periodEnd
      ? new Date(backendPlan.periodEnd).toISOString().split("T")[0]
      : "",
    organizationRegion: backendPlan.organization || "Federal",
    description: backendPlan.description || undefined,
    status,
    version: backendPlan.version,
    returnedForRevision: backendPlan.status === "RETURNED_FOR_REVISION",
    createdBy:
      (backendPlan as any).creator?.name ||
      backendPlan.createdBy ||
      "Assigned Officer",
    assignedOfficer:
      (backendPlan.project as any)?.members
        ?.map((m: any) => m.user?.name)
        .filter(Boolean)
        .join(", ") ||
      (backendPlan as any).creator?.name ||
      "Assigned Officer",
    createdAt: backendPlan.createdAt,
    activitiesCount: totalActivitiesCount,
    estimatedTotal,
    isPriority: backendPlan.committeeVoteDeadline
      ? new Date(backendPlan.committeeVoteDeadline).getTime() -
          new Date().getTime() <
        7 * 24 * 60 * 60 * 1000
      : false,
    progress,
    progressText,
    deadlineDate: backendPlan.committeeVoteDeadline || undefined,
    deadlineText: backendPlan.committeeVoteDeadline
      ? new Date(backendPlan.committeeVoteDeadline).toLocaleDateString(
          "en-GB",
          {
            day: "numeric",
            month: "short",
            year: "numeric",
          },
        )
      : undefined,
    decisionRecordedDate,
    committeeDecision,
    rejectionReason,
    managementDecision,
    managementComment: backendPlan.managementComment || undefined,
    managementById: backendPlan.managementById || undefined,
    managementByName:
      backendPlan.managementByUser?.displayName ||
      backendPlan.managementByUser?.name ||
      undefined,
    managementAt: backendPlan.managementAt || undefined,
    directorRevisionComment:
      backendPlan.directorRevisionComment || rejectionReason || undefined,
    comments: backendPlan.comments || [],
    rejectionScope: effectiveRejectionScope,
    rejectedActivityRefs: allRejectedActivityRefs,
    activities: (backendPlan.activities || []).map((activity) => {
      const actCategory = mapBackendActivityCategory(
        activity.procurementCategory,
        category,
      );
      const actRoadmap =
        activity.stages && activity.stages.length > 0
          ? activity.stages.map((st: any, idx: number) => {
              const plannedDate = st.plannedStartDate
                ? new Date(st.plannedStartDate).toISOString().slice(0, 10)
                : st.gregorianDate || "";
              const targetDate = st.currentTargetStartDate
                ? new Date(st.currentTargetStartDate).toISOString().slice(0, 10)
                : plannedDate;
              const actualDate = st.actualStartDate
                ? new Date(st.actualStartDate).toISOString().slice(0, 10)
                : st.actualDate || "";
              const isNA = Boolean(st.isNotApplicable || st.notApplicable);
              return {
                id: st.id || `stage-${idx + 1}`,
                stageName: st.stageType?.label || st.name || `Stage ${idx + 1}`,
                originalPlannedDate: isNA
                  ? "Not applicable"
                  : plannedDate || "",
                revisedTargetDate: isNA
                  ? "Not applicable"
                  : targetDate || plannedDate || "",
                actualDate: isNA ? "" : actualDate,
                stageStatus: isNA
                  ? "Not Applicable"
                  : st.status === "COMPLETED"
                    ? "Completed"
                    : st.status === "IN_PROGRESS"
                      ? "In Progress"
                      : "Not Started",
                notApplicable: isNA,
                remarks: st.remarks || "",
              };
            })
          : (activity as any).roadmap || [];

      return {
        ...activity,
        activityRefNo:
          (activity as any).activityRefNo || activity.reference || "",
        category: actCategory,
        roadmap: actRoadmap,
      };
    }),
    parentPlanId: backendPlan.parentPlanId || undefined,
    parentPlanReference:
      backendPlan.parentPlan?.reference ||
      backendPlan.parentPlan?.title ||
      backendPlan.parentPlanId ||
      undefined,
    parentPlanName: backendPlan.parentPlan?.title || undefined,
    parentActivities: backendPlan.parentPlan?.activities || [],
    planType:
      backendPlan.planType === "ADDITIONAL" || Boolean(backendPlan.parentPlanId)
        ? "ADDITIONAL"
        : "ANNUAL",
    additionalPlanReason: backendPlan.additionalPlanReason || undefined,
    cancellationReason: backendPlan.cancellationReason || undefined,
    cancellationRequestedAt: backendPlan.cancellationRequestedAt || undefined,
    cancellationApprovedAt: backendPlan.cancellationApprovedAt || undefined,
  };
}

export function mapBackendPlanToOfficerPlanSummary(
  backendPlan: BackendPlan,
): import("@/features/projects/data/officerProjects").ProcurementPlanSummary {
  let category: import("@/features/projects/data/officerProjects").ProcurementCategory =
    "Per Activity";
  const rawCat = backendPlan.procurementCategory || "";
  if (rawCat === "WORKS") category = "Works";
  else if (rawCat === "CONSULTANCY") category = "Consultancy Services";
  else if (rawCat === "NON_CONSULTING") category = "Non-Consulting Services";

  let status: import("@/features/projects/data/officerProjects").ProcurementPlanStatus =
    "Draft";
  if (
    backendPlan.status === "WITH_COMMITTEE" ||
    backendPlan.status === "COMMITTEE_ENDORSED" ||
    backendPlan.status === "AWAITING_MANAGEMENT_APPROVAL"
  )
    status = "Committee Review";
  else if (
    backendPlan.status === "APPROVED" ||
    backendPlan.status === "MANAGEMENT_APPROVED"
  )
    status = "Finally Approved";
  else if (backendPlan.status === "CANCELLATION_REQUESTED")
    status = "Cancellation Requested";
  else if (backendPlan.status === "CANCELLED") status = "Cancelled";
  else if (backendPlan.status === "RETURNED_FOR_REVISION") status = "Draft";
  else if (
    backendPlan.status === "REJECTED" ||
    backendPlan.status === "COMMITTEE_REJECTED" ||
    backendPlan.status === "MANAGEMENT_REJECTED"
  )
    status = "Returned";
  else if (backendPlan.status === "SUBMITTED") status = "Submitted to Director";
  else if (backendPlan.status === "UPDATE_REQUESTED")
    status = "Update Requested";
  else if (backendPlan.status === "DRAFT") status = "Draft";

  const activities = backendPlan.activities || [];
  const estimatedValue = activities.reduce(
    (sum, a) => sum + (a.estimatedBudget || 0),
    0,
  );

  const planActivities: import("@/features/projects/data/officerActivityDrafts").ProcurementActivitySummary[] =
    activities.map((a: any) => {
      const methodCodeStr = (
        a.procurementMethod?.code ||
        a.procurementMethod?.label ||
        ""
      ).toLowerCase();
      const activityCategory = mapBackendActivityCategory(
        a.procurementCategory || a.category,
        category,
      );
      const methodKey = methodCodeStr.includes("rfb_int")
        ? "rfb-international"
        : methodCodeStr.includes("rfb")
          ? "rfb-national"
          : methodCodeStr.includes("rfq")
            ? "rfq"
            : methodCodeStr.includes("dir")
              ? "direct-goods"
              : methodCodeStr.includes("qcbs")
                ? "qcbs"
                : methodCodeStr.includes("fbs")
                  ? "fbs"
                  : methodCodeStr.includes("lcs")
                    ? "lcs"
                    : methodCodeStr.includes("cqs")
                      ? "cqs"
                      : methodCodeStr.includes("indv")
                        ? "individual-consultant"
                        : "rfb-national";

      const templateRoadmap = roadmapForMethod(methodKey);
      const hasExplicitDates = (a.stages || []).some((st: any) =>
        Boolean(
          st.plannedStartDate ||
          st.currentTargetStartDate ||
          st.actualStartDate,
        ),
      );

      const roadmap =
        a.stages && a.stages.length > 0
          ? a.stages.map((st: any, idx: number) => {
              const template =
                templateRoadmap[idx] ||
                templateRoadmap.find(
                  (t) =>
                    t.name.toLowerCase() ===
                    (st.stageType?.label || st.name || "").toLowerCase(),
                );
              const isTemplateOptional = template
                ? Boolean(template.allowNotApplicable)
                : false;

              const isNA = Boolean(
                st.isNotApplicable ||
                st.notApplicable ||
                st.status === "NOT_APPLICABLE" ||
                st.status === "Not Applicable",
              );

              let rawPlannedDate = st.plannedStartDate
                ? new Date(st.plannedStartDate).toISOString().slice(0, 10)
                : st.gregorianDate || "";
              let rawTargetDate = st.currentTargetStartDate
                ? new Date(st.currentTargetStartDate).toISOString().slice(0, 10)
                : rawPlannedDate || st.gregorianDate || "";

              const hasRevisions = (st.revisions || []).length > 0;
              const dateToUse = isNA
                ? ""
                : (hasRevisions
                    ? rawPlannedDate || rawTargetDate
                    : rawTargetDate || rawPlannedDate) ||
                  st.gregorianDate ||
                  "";

              const isCompleted =
                st.status === "COMPLETED" ||
                st.status === "Completed" ||
                Boolean(st.actualEndDate);
              const rawActualDate = st.actualEndDate
                ? new Date(st.actualEndDate).toISOString().slice(0, 10)
                : isCompleted && st.actualDate
                  ? String(st.actualDate).slice(0, 10)
                  : "";
              const isInProgress =
                st.status === "IN_PROGRESS" ||
                st.status === "In Progress" ||
                (Boolean(st.actualStartDate) && !isCompleted);

              return {
                id: st.id,
                stageTypeId: st.stageTypeId,
                sequence: st.sequence,
                name:
                  st.stageType?.label ||
                  st.name ||
                  template?.name ||
                  `Stage ${st.sequence || idx + 1}`,
                allowNotApplicable: true,
                days: String(st.plannedDays || 14),
                ethiopianDate: isNA
                  ? ""
                  : st.ethiopianDate || toEthiopianDateString(dateToUse),
                gregorianDate: isNA ? "" : dateToUse,
                plannedStartDate: isNA ? "" : rawPlannedDate || dateToUse,
                plannedEndDate: isNA
                  ? ""
                  : st.plannedEndDate
                    ? new Date(st.plannedEndDate).toISOString().slice(0, 10)
                    : "",
                currentTargetStartDate: isNA ? "" : rawTargetDate || dateToUse,
                currentTargetEndDate: isNA
                  ? ""
                  : st.currentTargetEndDate
                    ? new Date(st.currentTargetEndDate)
                        .toISOString()
                        .slice(0, 10)
                    : "",
                actualStartDate: isNA
                  ? ""
                  : st.actualStartDate
                    ? new Date(st.actualStartDate).toISOString().slice(0, 10)
                    : "",
                actualEndDate: isNA
                  ? ""
                  : st.actualEndDate
                    ? new Date(st.actualEndDate).toISOString().slice(0, 10)
                    : "",
                actualDate: isNA ? "" : rawActualDate,
                status: isNA
                  ? "Not Applicable"
                  : isCompleted
                    ? "Completed"
                    : isInProgress
                      ? "In Progress"
                      : st.status === "DELAYED"
                        ? "Delayed"
                        : "Not Started",
                notApplicable: isNA,
                remarks: st.remarks || "",
                revisions: (st.revisions || []).map((r: any) => ({
                  revisionNo: r.revisionNo,
                  revisedStartDate: r.revisedStartDate
                    ? new Date(r.revisedStartDate).toISOString().slice(0, 10)
                    : "",
                  revisedEndDate: r.revisedEndDate
                    ? new Date(r.revisedEndDate).toISOString().slice(0, 10)
                    : "",
                  reason: r.reason,
                  createdAt: r.createdAt
                    ? new Date(r.createdAt).toISOString()
                    : "",
                })),
              };
            })
          : templateRoadmap.map((tpl, idx) => {
              const isNA = false;
              const dateStr = "";
              return {
                id: `tpl-stage-${idx + 1}`,
                sequence: idx + 1,
                name: tpl.name,
                allowNotApplicable: Boolean(tpl.allowNotApplicable),
                days: "14",
                ethiopianDate: "",
                gregorianDate: "",
                plannedStartDate: "",
                plannedEndDate: "",
                currentTargetStartDate: "",
                currentTargetEndDate: "",
                actualStartDate: "",
                actualEndDate: "",
                actualDate: "",
                status: "Not Started",
                notApplicable: false,
                remarks: "",
                revisions: [],
              };
            });

      const currentStageObj =
        roadmap.find(
          (st: any) => st.status === "In Progress" || st.status === "Delayed",
        ) ||
        roadmap.find((st: any) => st.status === "Not Started") ||
        roadmap[0];

      const createdByName =
        a.creator?.displayName ||
        a.creator?.name ||
        a.createdByName ||
        undefined;
      const updatedByName =
        a.updatedByUser?.displayName ||
        a.updatedByUser?.name ||
        a.updatedByName ||
        undefined;

      return {
        id: a.id,
        activityId: a.id,
        planId: backendPlan.id,
        isActive: a.isActive !== false,
        projectId: backendPlan.projectId || backendPlan.project?.id,
        version:
          backendPlan.status === "RETURNED_FOR_REVISION"
            ? backendPlan.version || Number(a.version) || 1
            : Number(a.version || backendPlan.version) || 1,
        returnedForRevision: backendPlan.status === "RETURNED_FOR_REVISION",
        reference: a.reference || a.id,
        description: a.description || "Procurement activity package",
        category: activityCategory,
        method:
          a.procurementMethod?.label ||
          a.procurementMethod?.code ||
          "RFB - National",
        estimatedAmount: Number(a.estimatedBudget || 0),
        currentStage: currentStageObj?.name || "Not Started",
        status:
          backendPlan.status === "RETURNED_FOR_REVISION"
            ? "Draft"
            : backendPlan.status === "SUBMITTED"
              ? "Submitted to Director"
              : a.status === "DRAFT" ||
                  (a.status === "PLANNED" && backendPlan.status === "DRAFT")
                ? "Draft"
                : a.status === "COMPLETED"
                  ? "Completed"
                  : a.status === "IN_PROGRESS" || a.status === "IN_EXECUTION"
                    ? "In Progress"
                    : a.status === "DELAYED"
                      ? "Delayed"
                      : "Not Started",
        createdById: a.createdById || a.creator?.id,
        createdByName,
        updatedById: a.updatedById || a.updatedByUser?.id,
        updatedByName,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
        details: {
          lots: a.lots || [],
          componentAllocations: (a.components || []).map((c: any) => ({
            id: c.component || "Component 1",
            label: c.component || "Component 1",
            percentage: c.allocationPct || 100,
          })),
          financingAllocations: (a.fundings || []).map((f: any) => ({
            id: f.loanGrantNumber || "Financing 1",
            label: f.fundingSource || "Financing 1",
            percentage: f.allocationPct || 100,
          })),
          form: {
            category: activityCategory,
            method:
              a.procurementMethod?.label ||
              a.procurementMethod?.code ||
              "RFB - National",
            activityDescription: a.description || "",
            estimatedAmount: String(a.estimatedBudget || 0),
            currency: a.currency || "ETB",
            fundingSource:
              a.fundings?.[0]?.fundingSource ||
              "African Development Bank (AfDB)",
            loanGrantNumber: a.fundings?.[0]?.loanGrantNumber || "",
            fundingAllocationPercent: a.fundings?.[0]?.allocationPct || 100,
            component: a.components?.[0]?.component || "",
            classificationCode: a.classificationCode || "42100000",
            classificationDescription: a.classificationDescription || "",
            locationRegion: a.locationRegion || "",
            inProcess: a.status === "IN_PROGRESS",
          },
          roadmap,
        } as any,
      };
    });

  const gpnIso = (() => {
    if (!backendPlan.gpnDate) return "";
    const d = new Date(backendPlan.gpnDate);
    return !isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "";
  })();

  const contractAwardDateIso = (() => {
    if (!backendPlan.contractAwardDate) return "";
    const d = new Date(backendPlan.contractAwardDate);
    return !isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "";
  })();

  const startIso = (() => {
    const raw =
      backendPlan.periodStart ||
      (backendPlan as any).planPeriodFrom ||
      (backendPlan as any).periodFrom;
    if (!raw) return "";
    const d = new Date(raw);
    return !isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "";
  })();

  const endIso = (() => {
    const raw =
      backendPlan.periodEnd ||
      (backendPlan as any).planPeriodTo ||
      (backendPlan as any).periodTo;
    if (!raw) return "";
    const d = new Date(raw);
    return !isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "";
  })();

  const parentActivities = backendPlan.parentPlan?.activities || [];
  const existingRefs = new Set(
    planActivities
      .map((a) => (a.reference || a.id || "").toLowerCase().trim())
      .filter(Boolean),
  );
  const mappedParentActivities: import("@/features/projects/data/officerActivityDrafts").ProcurementActivitySummary[] =
    parentActivities
      .filter(
        (pa: any) =>
          !existingRefs.has((pa.reference || pa.id || "").toLowerCase().trim()),
      )
      .map((pa: any) => {
        const summary = mapBackendActivityToProcurementActivitySummary(pa);
        summary.isInheritedFromParentPlan = true;
        const parentPlanStatus = normalizePlanStatus(
          backendPlan.parentPlan?.status,
        );
        if (parentPlanStatus) {
          summary.status = activityStatusForPlanStatus(parentPlanStatus);
        }
        return summary;
      });

  const allPlanActivities = [...planActivities, ...mappedParentActivities];
  const totalPlanEstimatedValue = allPlanActivities.reduce(
    (sum, a) => sum + (Number(a.estimatedAmount) || 0),
    0,
  );

  return {
    reference: backendPlan.id,
    id: backendPlan.id,
    name: backendPlan.title || "Untitled Plan",
    budgetYear: backendPlan.budgetYear || "",
    category,
    status,
    version: backendPlan.version || 1,
    returnedForRevision: backendPlan.status === "RETURNED_FOR_REVISION",
    rejectionReason: backendPlan.rejectionReason || undefined,
    directorRevisionComment: backendPlan.directorRevisionComment || undefined,
    managementComment: backendPlan.managementComment || undefined,
    activities: allPlanActivities.length,
    activitiesCount: allPlanActivities.length,
    completedActivities: allPlanActivities.filter(
      (a) => a.status === "Completed",
    ).length,
    inProgressActivities: allPlanActivities.filter(
      (a) => a.status === "In Progress",
    ).length,
    delayedActivities: allPlanActivities.filter((a) => a.status === "Delayed")
      .length,
    currency: "ETB",
    estimatedValue:
      totalPlanEstimatedValue > 0 ? totalPlanEstimatedValue : estimatedValue,
    organizationRegion: backendPlan.organization || "",
    description: backendPlan.description || undefined,
    planActivities: allPlanActivities,
    parentActivities: mappedParentActivities,
    createdById: backendPlan.createdBy,
    createdByName:
      backendPlan.creator?.displayName || backendPlan.creator?.name || "",
    updatedById: backendPlan.updatedById || undefined,
    updatedByName:
      backendPlan.updatedByUser?.displayName ||
      backendPlan.updatedByUser?.name ||
      undefined,
    createdAt: backendPlan.createdAt,
    updatedAt: backendPlan.updatedAt,
    generalProcurementNoticeDate: gpnIso
      ? {
          gregorian: gpnIso,
          ethiopian: toEthiopianDateString(gpnIso),
        }
      : undefined,
    contractAwardDate: contractAwardDateIso
      ? {
          gregorian: contractAwardDateIso,
          ethiopian: toEthiopianDateString(contractAwardDateIso),
        }
      : undefined,
    planPeriod:
      startIso || endIso
        ? {
            from: {
              ethiopian: startIso ? toEthiopianDateString(startIso) : "",
              gregorian: startIso,
            },
            to: {
              ethiopian: endIso ? toEthiopianDateString(endIso) : "",
              gregorian: endIso,
            },
          }
        : undefined,
    cancellationReason: backendPlan.cancellationReason || undefined,
    cancellationRequestedAt: backendPlan.cancellationRequestedAt || undefined,
    cancellationApprovedAt: backendPlan.cancellationApprovedAt || undefined,
  };
}

function mapBackendActivityCategory(
  rawCategory: unknown,
  fallback: PlanCategory,
): PlanCategory {
  const raw = String(rawCategory || "").toUpperCase();
  if (raw.includes("WORK")) return "Works";
  if (raw.includes("NON_CONSULT")) return "Non-Consulting Services";
  if (raw.includes("CONSULT")) return "Consultancy Services";
  if (raw.includes("GOOD")) return "Goods";
  return fallback === "Per Activity" ? "Goods" : fallback;
}

export async function requestPlanCancellation(
  id: string,
  reason: string,
): Promise<BackendPlan> {
  return apiClient.post<BackendPlan>(`/plans/${id}/request-cancellation`, {
    reason,
  });
}

export async function approvePlanCancellation(
  id: string,
  comment?: string,
): Promise<BackendPlan> {
  return apiClient.post<BackendPlan>(`/plans/${id}/approve-cancellation`, {
    comment,
  });
}

export async function rejectPlanCancellation(
  id: string,
  comment?: string,
): Promise<BackendPlan> {
  return apiClient.post<BackendPlan>(`/plans/${id}/reject-cancellation`, {
    comment,
  });
}
