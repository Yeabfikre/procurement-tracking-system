import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  OfficerDashboard,
  formatPlanReference,
  formatReturnedPlanDetail,
  formatDelayedActivityAlert,
  formatDirectorNote,
  formatTimeAgo,
  mapOfficerProjectsList,
  extractLiveDelayedActivities,
  calculateOverviewStatusItems,
  generateDynamicAlerts,
} from "./OfficerDashboard";
import type { AuthUser } from "@/lib/authTypes";
import { OfficerOverviewStatusBarChart } from "./components/OfficerOverviewStatusBarChart";

const mockOfficerUser: AuthUser = {
  id: "user-123",
  email: "officer@example.com",
  username: "abel_officer",
  displayName: "Abel Officer",
  role: "OFFICER",
};

describe("OfficerDashboard - Alerts Center & UI Layout", () => {
  it("renders Alerts Center with min-height and overflow protection classes", () => {
    const html = renderToStaticMarkup(
      <OfficerDashboard user={mockOfficerUser} />,
    );

    // Alerts Center aside exists
    expect(html).toContain("Alerts Center");
    expect(html).toContain("xl:grid-rows-[auto_auto]");
    expect(html).toContain("xl:col-start-2 xl:row-span-2 xl:row-start-1");

    // Container has minimum height and scroll classes
    expect(html).toContain("min-h-[380px]");
    expect(html).toContain("xl:min-h-[415px]");
    expect(html).toContain("overflow-y-auto");

    // Aside has overflow protection
    expect(html).toContain("min-w-0");
  });

  it("does not render the removed Requiring My Action section", () => {
    const html = renderToStaticMarkup(
      <OfficerDashboard user={mockOfficerUser} />,
    );

    // Requiring My Action has been removed
    expect(html).not.toContain("Requiring My Action");
    expect(html).not.toContain(
      "Plans and activities requiring my action table",
    );
  });

  it("includes UI overflow protection classes on alert cards and text", () => {
    const html = renderToStaticMarkup(
      <OfficerDashboard user={mockOfficerUser} />,
    );

    expect(html).toContain("truncate");
  });
});

describe("Delayed Activities in Alerts Center", () => {
  it("formats delayed activity alert matching the reference card design", () => {
    // Reference card example from user:
    // Line 1: 1488 Day(s) Overdue
    // Line 2: ET-MOLF-152395-CW-RFB
    // Line 3: Notification of Award
    const now = new Date("2026-09-04T08:00:00Z").getTime();
    const mockActivity = {
      id: "act-1",
      reference: "ET-MOLF-152395-CW-RFB",
      stages: [
        {
          id: "st-1",
          status: "DELAYED",
          stageType: {
            id: "st-t1",
            code: "NOA",
            label: "Notification of Award",
          },
          currentTargetEndDate: new Date(
            now - 1488 * 24 * 60 * 60 * 1000,
          ).toISOString(),
        },
      ],
    };

    const alert = formatDelayedActivityAlert(mockActivity, "ET-MOLF", now);

    expect(alert.statusLine).toBe("1488 Day(s) Overdue");
    expect(alert.referenceLine).toBe("ET-MOLF-152395-CW-RFB");
    expect(alert.detailLine).toBe("Notification of Award");
    expect(alert.tone).toBe("delayed");
    expect(alert.href).toBe(
      "/workspace/activity-tracker?activity=ET-MOLF-152395-CW-RFB",
    );
  });

  it("formats delayed activity with stage contract and fallback reference cleanly", () => {
    // Second reference card example from user:
    // Line 1: 1198 Day(s) Overdue
    // Line 2: ET-MOLF-270921-GO-DIR
    // Line 3: Draft Contract
    const now = new Date("2026-09-04T08:00:00Z").getTime();
    const mockActivity = {
      id: "act-2",
      reference: "ET-MOLF-270921-GO-DIR",
      stages: [
        {
          id: "st-2",
          status: "DELAYED",
          stageType: { id: "st-t2", code: "DC", label: "Draft Contract" },
          plannedEndDate: new Date(
            now - 1198 * 24 * 60 * 60 * 1000,
          ).toISOString(),
        },
      ],
    };

    const alert = formatDelayedActivityAlert(mockActivity, "ET-MOLF", now);

    expect(alert.statusLine).toBe("1198 Day(s) Overdue");
    expect(alert.referenceLine).toBe("ET-MOLF-270921-GO-DIR");
    expect(alert.detailLine).toBe("Draft Contract");
    expect(alert.tone).toBe("delayed");
    expect(alert.href).toBe(
      "/workspace/activity-tracker?activity=ET-MOLF-270921-GO-DIR",
    );
  });

  it("handles fallback to 'Delayed Activity' if days cannot be computed", () => {
    const mockActivity = {
      id: "act-3",
      reference: "ACT-NO-DATE",
      stages: [
        {
          id: "st-3",
          status: "DELAYED",
          stageType: { id: "st-t3", code: "BE", label: "Bid Evaluation" },
        },
      ],
    };

    const alert = formatDelayedActivityAlert(mockActivity, "PRJ-1", null);

    expect(alert.statusLine).toBe("Delayed Activity");
    expect(alert.referenceLine).toBe("ACT-NO-DATE");
    expect(alert.detailLine).toBe("Bid Evaluation");
    expect(alert.tone).toBe("delayed");
  });
});

describe("Alerts formatting helpers - relevance & anti-repetition", () => {
  it("formatPlanReference avoids duplicating project code when present in title", () => {
    // Exact case from user screenshot: title contains the project code string
    const result = formatPlanReference("vvvvvvvvvv", "vvvvvvvvvv_plan");
    expect(result).toBe("vvvvvvvvvv_plan");
    expect(result).not.toBe("vvvvvvvvvv - vvvvvvvvvv_plan");

    // Normal case with distinct project code and title
    const normal = formatPlanReference(
      "PRJ-24-001",
      "2016 EFY Annual Procurement Plan",
    );
    expect(normal).toBe("PRJ-24-001 • 2016 EFY Annual Procurement Plan");
  });

  it("formatReturnedPlanDetail strips boilerplate repetition and provides relevant action", () => {
    // User screenshot case: "Returned by Director: Returned by Director for revisions."
    const boilerplate = formatReturnedPlanDetail(
      "Returned by Director for revisions.",
      2,
    );
    expect(boilerplate).toBe("2 activities to review & resubmit");
    expect(boilerplate).not.toContain("Returned by Director");

    // Default with no activities count
    const defaultMsg = formatReturnedPlanDetail(
      "Returned by Director for revisions.",
      0,
    );
    expect(defaultMsg).toBe("Review comments and resubmit for approval");

    // Real director feedback
    const customFeedback = formatReturnedPlanDetail(
      "Returned by Director: Please adjust the delivery period for lot 3.",
    );
    expect(customFeedback).toBe(
      "Feedback: Please adjust the delivery period for lot 3.",
    );
  });

  it("formatDirectorNote extracts clean director comments for the callout box", () => {
    // Exact case from user screenshot:
    // "Director note: Adjust BOQ contingency & verify IDA credit ratio."
    const customNote = formatDirectorNote(
      "Adjust BOQ contingency & verify IDA credit ratio.",
    );
    expect(customNote).toBe(
      "Adjust BOQ contingency & verify IDA credit ratio.",
    );

    // Strips repetitive prefix if present in the director input
    const withPrefix = formatDirectorNote(
      "Director note: Adjust BOQ contingency & verify IDA credit ratio.",
    );
    expect(withPrefix).toBe(
      "Adjust BOQ contingency & verify IDA credit ratio.",
    );

    // Fallback when boilerplate or empty
    const fallback = formatDirectorNote(
      "Returned by Director for revisions.",
      1,
    );
    expect(fallback).toBe("Review 1 activity and resubmit for approval.");
  });

  it("formatTimeAgo computes relative time cleanly", () => {
    const now = new Date("2026-09-04T12:00:00Z").getTime();
    // 2 hours ago (matches user screenshot "2h ago")
    const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
    expect(formatTimeAgo(twoHoursAgo, now)).toBe("2h ago");

    // 15 minutes ago
    const fifteenMinAgo = new Date(now - 15 * 60 * 1000).toISOString();
    expect(formatTimeAgo(fifteenMinAgo, now)).toBe("15m ago");

    // Null timestamp or null currentTime
    expect(formatTimeAgo(null, now)).toBe("");
    expect(formatTimeAgo(twoHoursAgo, null)).toBe("");
  });
});

describe("Real Data Synchronization - Officer Dashboard & Alerts Center", () => {
  it("mapOfficerProjectsList accurately computes active plans from assignedPlans", () => {
    const mockProjects: any[] = [
      {
        id: "proj-1",
        code: "PRJ-24-001",
        name: "Livestock Feed Project",
        fundingSource: { label: "World Bank (IDA)", code: "FS_WB" },
      },
      {
        id: "proj-2",
        code: "PRJ-24-002",
        name: "Horticulture Development",
        fundingSource: { label: "AfDB", code: "FS_AFDB" },
      },
    ];

    const mockPlans: any[] = [
      { id: "plan-1", projectId: "proj-1", title: "Plan 1" },
      { id: "plan-2", projectId: "proj-1", title: "Plan 2" },
      { id: "plan-3", project: { code: "PRJ-24-002" }, title: "Plan 3" },
    ];

    const mapped = mapOfficerProjectsList(mockProjects, mockPlans);

    expect(mapped[0].activePlans).toBe(2);
    expect(mapped[1].activePlans).toBe(1);
  });

  it("extractLiveDelayedActivities extracts delayed activities and merges stage tracking", () => {
    const now = new Date("2026-09-04T08:00:00Z").getTime();
    const mockPlans: any[] = [
      {
        id: "plan-1",
        project: { code: "PRJ-24-001" },
        activities: [
          {
            id: "act-normal",
            reference: "ACT-ON-TRACK",
            status: "IN_PROGRESS",
            stages: [
              {
                id: "st-1",
                name: "Draft Specs",
                status: "COMPLETED",
                plannedEndDate: "2026-08-01",
                actualEndDate: "2026-08-01",
              },
            ],
          },
          {
            id: "act-delayed-by-date",
            reference: "ACT-OVERDUE-STAGE",
            status: "IN_PROGRESS",
            stages: [
              {
                id: "st-2",
                name: "Tender Floating",
                status: "IN_PROGRESS",
                currentTargetEndDate: "2026-08-20T00:00:00Z",
              },
            ],
          },
        ],
      },
    ];

    const extraActivities: any[] = [
      {
        id: "act-extra-delayed",
        reference: "ACT-SAVED-DRAFT-DELAYED",
        status: "Delayed",
        planReference: "plan-1",
        stages: [
          {
            id: "st-3",
            name: "Bid Evaluation",
            status: "DELAYED",
            remarks: "Pending technical committee quorum",
          },
        ],
      },
    ];

    const trackingRecords: any[] = [
      {
        activityReference: "ACT-OVERDUE-STAGE",
        stages: [
          {
            stageName: "Tender Floating",
            status: "In Progress",
            remarks: "Supplier request for deadline extension",
          },
        ],
      },
    ];

    const liveDelayed = extractLiveDelayedActivities(
      mockPlans,
      now,
      extraActivities,
      trackingRecords,
    );

    expect(liveDelayed.length).toBe(2);
    const refs = liveDelayed.map((d) => d.act.reference);
    expect(refs).toContain("ACT-OVERDUE-STAGE");
    expect(refs).toContain("ACT-SAVED-DRAFT-DELAYED");

    // Tracking remarks were merged into the overdue stage
    const overdueAct = liveDelayed.find(
      (d) => d.act.reference === "ACT-OVERDUE-STAGE",
    );
    expect(overdueAct?.act.stages[0].remarks).toBe(
      "Supplier request for deadline extension",
    );
  });

  it("extractLiveDelayedActivities ignores unapproved plans and on-track in-progress activities", () => {
    const now = new Date("2026-10-13T00:00:00Z").getTime();
    const mockPlans: any[] = [
      // 1. Plan still with committee (unapproved), activity status PLANNED with past dates
      {
        id: "plan-unapproved",
        status: "WITH_COMMITTEE",
        project: { code: "PRJ-DRAFT" },
        activities: [
          {
            id: "act-unapproved-plan",
            reference: "ACT-IN-DRAFT-PLAN",
            status: "PLANNED",
            stages: [
              {
                id: "st-draft-1",
                name: "Draft Stage",
                status: "NOT_STARTED",
                plannedStartDate: "2026-09-01T00:00:00Z",
                plannedEndDate: "2026-09-15T00:00:00Z",
              },
            ],
          },
        ],
      },
      // 2. Approved plan, activity in progress, started in past, but deadline in future
      {
        id: "plan-approved",
        status: "APPROVED",
        project: { code: "PRJ-ACTIVE" },
        activities: [
          {
            id: "act-on-track",
            reference: "ACT-ON-TRACK-FUTURE-DEADLINE",
            status: "IN_PROGRESS",
            stages: [
              {
                id: "st-on-track-1",
                name: "Tender Evaluation",
                status: "IN_PROGRESS",
                plannedStartDate: "2026-10-01T00:00:00Z",
                currentTargetStartDate: "2026-10-01T00:00:00Z",
                plannedEndDate: "2026-10-30T00:00:00Z",
                currentTargetEndDate: "2026-10-30T00:00:00Z",
              },
            ],
          },
        ],
      },
    ];

    const liveDelayed = extractLiveDelayedActivities(mockPlans, now, [], []);
    expect(liveDelayed).toHaveLength(0);
  });

  it("extractLiveDelayedActivities uses the revised target of a replanned stage", () => {
    const now = new Date("2026-09-04T08:00:00Z").getTime();
    const mockPlans: any[] = [
      {
        id: "plan-1",
        status: "APPROVED",
        project: { code: "PRJ-24-001" },
        activities: [
          {
            id: "act-replanned",
            reference: "ACT-REPLANNED",
            status: "IN_PROGRESS",
            stages: [
              {
                id: "st-1",
                name: "Bid Evaluation",
                status: "IN_PROGRESS",
                // Original end date has passed, but the stage was replanned
                plannedEndDate: "2026-08-01T00:00:00Z",
                currentTargetEndDate: "2026-09-30T00:00:00Z",
              },
            ],
          },
        ],
      },
    ];

    expect(extractLiveDelayedActivities(mockPlans, now, [], [])).toHaveLength(
      0,
    );
  });

  it("calculateOverviewStatusItems accurately tallies draft, submitted, returned, and approved plans", () => {
    const mockPlans: any[] = [
      { id: "p1", status: "DRAFT" },
      { id: "p2", status: "Draft" },
      { id: "p3", status: "SUBMITTED" },
      { id: "p4", status: "WITH_COMMITTEE" },
      { id: "p5", status: "REJECTED" },
      { id: "p6", status: "APPROVED" },
    ];

    const items = calculateOverviewStatusItems(3, mockPlans, 2);

    expect(items.find((i) => i.label === "Assigned projects")?.value).toBe(3);
    expect(items.find((i) => i.label === "Draft plans")?.value).toBe(2);
    expect(items.find((i) => i.label === "Submitted plans")?.value).toBe(2);
    expect(items.find((i) => i.label === "Returned plans")?.value).toBe(1);
    expect(items.find((i) => i.label === "Finally approved")?.value).toBe(1);
    expect(items.find((i) => i.label === "Delayed activities")?.value).toBe(2);
  });

  it("shows total plan count without adding projects and delayed activities", () => {
    const items = calculateOverviewStatusItems(
      1,
      [
        { id: "p1", status: "SUBMITTED_TO_DIRECTOR" },
        { id: "p2", status: "COMMITTEE_REVIEW" },
        { id: "p3", status: "DRAFT" },
        { id: "p4", status: "DRAFT" },
        { id: "p5", status: "FINALLY_APPROVED" },
      ] as any,
      3,
    );
    const html = renderToStaticMarkup(
      <OfficerOverviewStatusBarChart items={items} />,
    );

    expect(html).toContain("Total: 5");
  });

  it("counts Director-submitted and committee-review plans as submitted, not draft", () => {
    const mockPlans: any[] = [
      { id: "p1", status: "SUBMITTED_TO_DIRECTOR" },
      { id: "p2", status: "COMMITTEE_REVIEW" },
      { id: "p3", status: "DRAFT" },
      { id: "p4", status: "Draft" },
      { id: "p5", status: "FINALLY_APPROVED" },
    ];

    const items = calculateOverviewStatusItems(1, mockPlans, 0);

    expect(items.find((i) => i.label === "Submitted plans")?.value).toBe(2);
    expect(items.find((i) => i.label === "Draft plans")?.value).toBe(2);
    expect(items.find((i) => i.label === "Finally approved")?.value).toBe(1);
    expect(items.find((i) => i.label === "Returned plans")?.value).toBe(0);
  });

  it("generateDynamicAlerts includes live backend notifications alongside plan and activity alerts", () => {
    const mockPlans: any[] = [
      {
        id: "plan-ret",
        title: "Seed Procurement Plan",
        status: "REJECTED",
        rejectionReason: "Please adjust delivery timelines",
        updatedAt: "2026-09-04T10:00:00Z",
        project: { code: "PRJ-24-001" },
      },
    ];

    const mockDelayedActs: any[] = [
      {
        act: {
          id: "act-d1",
          reference: "MOA-GOODS-001",
          description: "Supply of Harvester Tractors",
          stages: [
            {
              name: "Bid Opening",
              status: "DELAYED",
              plannedEndDate: "2026-08-01",
            },
          ],
        },
        plan: { project: { code: "PRJ-24-001" } },
      },
    ];

    const mockNotifications: any[] = [
      {
        id: "notif-101",
        title: "Contract CON-MOA-2026-001 Signed",
        message: "Contract signed and active for implementation",
        type: "contract",
        priority: "normal",
        timestamp: "10m ago",
        link: "/workspace/contracts",
      },
    ];

    const alerts = generateDynamicAlerts(
      mockPlans,
      mockDelayedActs,
      new Date("2026-09-04T12:00:00Z").getTime(),
      mockNotifications,
    );

    expect(alerts.length).toBe(3);

    const tones = alerts.map((a) => a.tone);
    expect(tones).toContain("returned");
    expect(tones).toContain("delayed");
    expect(tones).toContain("upcoming");

    const contractAlert = alerts.find((a) => a.id === "notif-notif-101");
    expect(contractAlert?.referenceLine).toBe(
      "Contract CON-MOA-2026-001 Signed",
    );
    expect(contractAlert?.href).toBe("/workspace/contracts");
  });

  it("splits colon-delimited notifications to avoid duplicate statusLine and referenceLine", () => {
    const mockNotifications: any[] = [
      {
        id: "notif-dir-plan",
        title:
          "Plan Modified by Director: Climate Resilient Wheat Value Chain Development Project (CREW)",
        message:
          'Director John Doe made changes to procurement plan "Climate Resilient Wheat Value Chain Development Project (CREW)".',
        type: "plan",
        priority: "normal",
        timestamp: "Just now",
        link: "/workspace/projects",
      },
      {
        id: "notif-dir-act",
        title: "Activity Modified by Director: ET-MOA-44390",
        message:
          'Director John Doe made changes to activity "ET-MOA-44390" in plan "CREW".',
        type: "activity",
        priority: "normal",
        timestamp: "Just now",
        link: "/workspace/plan-management",
      },
    ];

    const alerts = generateDynamicAlerts(
      [],
      [],
      new Date("2026-09-04T12:00:00Z").getTime(),
      mockNotifications,
    );

    const planAlert = alerts.find((a) => a.id === "notif-notif-dir-plan");
    expect(planAlert?.statusLine).toBe("Plan Modified by Director");
    expect(planAlert?.referenceLine).toBe(
      "Climate Resilient Wheat Value Chain Development Project (CREW)",
    );
    expect(planAlert?.statusLine).not.toBe(planAlert?.referenceLine);

    const actAlert = alerts.find((a) => a.id === "notif-notif-dir-act");
    expect(actAlert?.statusLine).toBe("Activity Modified by Director");
    expect(actAlert?.referenceLine).toBe("ET-MOA-44390");
    expect(actAlert?.statusLine).not.toBe(actAlert?.referenceLine);
  });

  it("extracts blocking Not Started execution delays and syncs overdue days with Activity Tracker", () => {
    const dec03 = new Date("2026-12-03T12:00:00Z").getTime();
    const mockPlans: any[] = [
      {
        id: "plan-supp",
        status: "UPDATE_REQUESTED",
        project: { code: "ETH-AGP2-2024" },
        activities: [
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
            ],
          },
        ],
      },
    ];

    const liveDelayed = extractLiveDelayedActivities(mockPlans, dec03, [], []);
    expect(liveDelayed).toHaveLength(1);
    expect(liveDelayed[0].act.delayDays).toBe(138);

    const alert = formatDelayedActivityAlert(
      liveDelayed[0].act,
      "ETH-AGP2-2024",
      dec03,
    );
    expect(alert.statusLine).toBe("138 Day(s) Overdue");
    expect(alert.detailLine).toBe("Draft Request for Quotations");
  });
});
