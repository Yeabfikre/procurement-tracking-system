import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchPlans,
  invalidatePlansCache,
  mapBackendPlanToOfficerPlanSummary,
  type BackendPlan,
} from "./plansApi";

beforeEach(() => {
  vi.restoreAllMocks();
  invalidatePlansCache();
});

describe("fetchPlans", () => {
  it("fetches every plan across paginated API responses", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const requestUrl = new URL(String(input));
      const page = Number(requestUrl.searchParams.get("page"));
      return new Response(
        JSON.stringify({
          items: [{ id: `plan-${page}` }],
          pagination: { totalPages: 2 },
        }),
        { status: 200 },
      );
    });

    const plans = await fetchPlans(true);

    expect(plans.map((plan) => plan.id)).toEqual(["plan-1", "plan-2"]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("mapBackendPlanToOfficerPlanSummary", () => {
  it("maps a returned plan and its activities to editable draft version", () => {
    const plan = mapBackendPlanToOfficerPlanSummary({
      id: "plan-1",
      projectId: "project-1",
      status: "RETURNED_FOR_REVISION",
      version: 2,
      title: "Annual Procurement Plan",
      periodStart: "2026-01-01T00:00:00.000Z",
      periodEnd: "2026-12-31T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      directorRevisionComment: "Please correct the budget estimate.",
      activities: [
        {
          id: "activity-1",
          reference: "ACT-001",
          status: "DRAFT",
          version: 2,
          estimatedBudget: 100,
        },
      ],
    } as BackendPlan);

    expect(plan.status).toBe("Draft");
    expect(plan.returnedForRevision).toBe(true);
    expect(plan.version).toBe(2);
    expect(plan.directorRevisionComment).toBe(
      "Please correct the budget estimate.",
    );
    expect(plan.planActivities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reference: "ACT-001",
          status: "Draft",
          returnedForRevision: true,
          version: 2,
        }),
      ]),
    );
  });

  it("marks inherited parent-plan activities as read-only", () => {
    const plan = mapBackendPlanToOfficerPlanSummary({
      id: "additional-plan",
      projectId: "project-1",
      status: "DRAFT",
      title: "Additional Procurement Plan",
      periodStart: "2026-01-01T00:00:00.000Z",
      periodEnd: "2026-12-31T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      activities: [],
      parentPlan: {
        id: "parent-plan",
        title: "Annual Procurement Plan",
        status: "AWAITING_MANAGEMENT_APPROVAL",
        activities: [
          {
            id: "parent-activity",
            reference: "ET-MoA-000003-GO-RFB",
            status: "DRAFT",
            createdById: "officer-1",
            estimatedBudget: 100,
          },
        ],
      },
    } as BackendPlan);

    expect(plan.planActivities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "parent-activity",
          isInheritedFromParentPlan: true,
          status: "Not Started",
        }),
      ]),
    );
  });

  it("counts and preserves soft-deleted activities returned with the plan", () => {
    const plan = mapBackendPlanToOfficerPlanSummary({
      id: "plan-with-inactive-activity",
      projectId: "project-1",
      status: "DRAFT",
      title: "Plan with deleted activity",
      periodStart: "2026-01-01T00:00:00.000Z",
      periodEnd: "2026-12-31T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      activities: [
        {
          id: "inactive-activity",
          reference: "ACT-INACTIVE",
          isActive: false,
          status: "DRAFT",
          estimatedBudget: 100,
        },
      ],
    } as BackendPlan);

    expect(plan.activities).toBe(1);
    expect(plan.planActivities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "inactive-activity",
          isActive: false,
        }),
      ]),
    );
  });

  it("does not copy actualStartDate into actualDate and preserves planned baseline when revisions exist", () => {
    const plan = mapBackendPlanToOfficerPlanSummary({
      id: "plan-stage-dates",
      projectId: "project-1",
      status: "APPROVED",
      title: "Stage Dates Plan",
      periodStart: "2026-01-01T00:00:00.000Z",
      periodEnd: "2026-12-31T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      activities: [
        {
          id: "act-stage-dates",
          reference: "MOA/AGP2/RFQ/G-03/2024",
          status: "DELAYED",
          estimatedBudget: 100,
          stages: [
            {
              id: "stg-1",
              sequence: 1,
              status: "COMPLETED",
              plannedDays: 8,
              plannedStartDate: "2026-04-15T00:00:00.000Z",
              plannedEndDate: "2026-04-23T00:00:00.000Z",
              currentTargetStartDate: "2026-04-15T00:00:00.000Z",
              currentTargetEndDate: "2026-04-23T00:00:00.000Z",
              actualStartDate: "2026-04-15T00:00:00.000Z",
              actualEndDate: "2026-04-23T00:00:00.000Z",
              stageType: { label: "Prepare RFQ" },
              revisions: [],
            },
            {
              id: "stg-2",
              sequence: 2,
              status: "DELAYED",
              plannedDays: 10,
              plannedStartDate: "2026-06-10T00:00:00.000Z",
              plannedEndDate: "2026-06-20T00:00:00.000Z",
              currentTargetStartDate: "2026-06-21T00:00:00.000Z",
              currentTargetEndDate: "2026-07-01T00:00:00.000Z",
              actualStartDate: "2026-06-21T00:00:00.000Z",
              actualEndDate: null,
              stageType: { label: "Comparison of Quotations" },
              revisions: [
                {
                  revisionNo: 1,
                  revisedStartDate: "2026-06-21T00:00:00.000Z",
                  revisedEndDate: "2026-07-01T00:00:00.000Z",
                  reason: "Extended evaluation",
                  createdAt: "2026-06-12T00:00:00.000Z",
                },
              ],
            },
          ],
        },
      ],
    } as unknown as BackendPlan);

    const roadmap = plan.planActivities?.[0]?.details?.roadmap ?? [];
    expect(roadmap).toHaveLength(2);
    expect(roadmap[0]).toMatchObject({
      actualEndDate: "2026-04-23",
      actualDate: "2026-04-23",
      plannedEndDate: "2026-04-23",
      status: "Completed",
    });
    expect(roadmap[1]).toMatchObject({
      actualStartDate: "2026-06-21",
      actualEndDate: "",
      actualDate: "",
      gregorianDate: "2026-06-10",
      currentTargetStartDate: "2026-06-21",
    });
    expect(roadmap[1].revisions).toHaveLength(1);
    expect(roadmap[1].revisions?.[0]).toMatchObject({
      revisionNo: 1,
      revisedStartDate: "2026-06-21",
      revisedEndDate: "2026-07-01",
    });
  });
});
