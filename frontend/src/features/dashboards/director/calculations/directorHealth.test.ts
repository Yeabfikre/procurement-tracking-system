import { describe, expect, it } from "vitest";
import type { BackendPlan } from "@/lib/plansApi";
import { computeCriticalDelays } from "./directorHealth";

const now = new Date("2026-10-28T08:00:00Z").getTime();

function plan(status: string, activities: any[]): BackendPlan {
  return {
    id: `plan-${status}`,
    projectId: "project-1",
    status,
    title: "Plan",
    activities,
  } as unknown as BackendPlan;
}

function activity(id: string, endDate: string, extra: any = {}) {
  return {
    id,
    description: id,
    status: "IN_PROGRESS",
    stages: [
      {
        status: "IN_PROGRESS",
        currentTargetEndDate: endDate,
        stageType: { label: "Bid Evaluation" },
      },
    ],
    ...extra,
  };
}

describe("computeCriticalDelays", () => {
  it("only counts activities in plans that are being executed", () => {
    const overdue = "2026-09-01T00:00:00Z";
    const delays = computeCriticalDelays(
      [
        plan("APPROVED", [activity("approved", overdue)]),
        plan("MANAGEMENT_APPROVED", [activity("mgmt", overdue)]),
        plan("DRAFT", [activity("draft", overdue)]),
        plan("SUBMITTED", [activity("submitted", overdue)]),
        plan("WITH_COMMITTEE", [activity("committee", overdue)]),
      ],
      now,
    );

    expect(delays.map((d) => d.id).sort()).toEqual(["approved", "mgmt"]);
  });

  it("only reports delays of more than seven days", () => {
    const delays = computeCriticalDelays(
      [
        plan("APPROVED", [
          activity("five-days", "2026-10-23T00:00:00Z"),
          activity("ten-days", "2026-10-18T00:00:00Z"),
        ]),
      ],
      now,
    );

    expect(delays.map((d) => d.id)).toEqual(["ten-days"]);
  });

  it("skips completed and cancelled activities", () => {
    const overdue = "2026-09-01T00:00:00Z";
    const delays = computeCriticalDelays(
      [
        plan("APPROVED", [
          activity("done", overdue, { status: "COMPLETED" }),
          activity("cancelled", overdue, { status: "CANCELLED" }),
          activity("open", overdue),
        ]),
      ],
      now,
    );

    expect(delays.map((d) => d.id)).toEqual(["open"]);
  });

  it("matches Activity Tracker effective target delay on overdue blocking stages instead of lagging plannedEndDate", () => {
    const dec03 = new Date("2026-12-03T12:00:00Z").getTime();
    const delays = computeCriticalDelays(
      [
        plan("UPDATE_REQUESTED", [
          {
            id: "act-supp-03",
            reference: "MOA/AGP2/RFQ/G-SUPP-03/2024",
            description:
              "Procurement of Portable Digital Grain Moisture Meters and Sampling Probes (120 Sets)",
            status: "PLANNED",
            stages: [
              {
                sequence: 1,
                status: "NOT_STARTED",
                isNotApplicable: false,
                plannedStartDate: "2026-07-18T00:00:00.000Z",
                plannedEndDate: "2026-08-01T00:00:00.000Z",
                currentTargetStartDate: "2026-07-18T00:00:00.000Z",
                currentTargetEndDate: "2026-08-01T00:00:00.000Z",
                stageType: { label: "Draft Request for Quotations" },
              },
              {
                sequence: 2,
                status: "NOT_APPLICABLE",
                isNotApplicable: true,
                stageType: { label: "Specific Procurement Notice" },
              },
            ],
          },
        ]),
      ],
      dec03,
    );

    expect(delays).toHaveLength(1);
    expect(delays[0].daysOverdue).toBe(138);
    expect(delays[0].stageName).toBe("Draft Request for Quotations");
  });

  it("uses updated currentTargetStartDate revisions and skips closed activities", () => {
    const dec03 = new Date("2026-12-03T12:00:00Z").getTime();
    const delays = computeCriticalDelays(
      [
        plan("APPROVED", [
          {
            id: "act-replanned-start",
            reference: "MOA/AGP2/QCBS/C-SUPP-04/2024",
            status: "IN_PROGRESS",
            stages: [
              {
                sequence: 1,
                status: "IN_PROGRESS",
                isNotApplicable: false,
                plannedStartDate: "2026-06-18T00:00:00.000Z",
                plannedEndDate: "2026-07-03T00:00:00.000Z",
                currentTargetStartDate: "2026-12-01T00:00:00.000Z",
                currentTargetEndDate: null,
                stageType: { label: "Terms of Reference" },
                revisions: [
                  {
                    revisionNo: 1,
                    revisedStartDate: "2026-12-01T00:00:00.000Z",
                    reason: "Schedule revised",
                    createdAt: "2026-11-25T00:00:00.000Z",
                  },
                ],
              },
            ],
          },
          {
            id: "act-all-stages-done",
            reference: "MOA/AGP2/DIR/G-05/2024",
            status: "APPROVED",
            stages: [
              {
                sequence: 1,
                status: "COMPLETED",
                isNotApplicable: false,
                plannedStartDate: "2026-04-15T00:00:00.000Z",
                plannedEndDate: "2026-04-23T00:00:00.000Z",
                actualEndDate: "2026-04-23T00:00:00.000Z",
                stageType: { label: "Contract Completion" },
              },
            ],
          },
        ]),
      ],
      dec03,
    );

    // 2 days overdue (< 7 critical threshold) after replanning, and completed skipped
    expect(delays).toHaveLength(0);
  });
});
