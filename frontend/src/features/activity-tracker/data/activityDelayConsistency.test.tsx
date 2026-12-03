import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  trackerCurrentStage as directorCurrentStage,
  trackerDisplayStatus as directorDisplayStatus,
  trackerMaximumActiveDelay as directorMaxActiveDelay,
  type DirectorTrackedActivityItem,
} from "../components/DirectorActivityTrackerView";
import {
  trackerActivityStatusLabel as officerActivityStatusLabel,
  trackerCurrentStage as officerCurrentStage,
  trackerDisplayStatus as officerDisplayStatus,
  trackerIsDueSoon as officerIsDueSoon,
  type OfficerTrackedActivityItem,
} from "../components/OfficerActivityTrackerView";
import { ActivityTrackingDetailView } from "../components/ActivityTrackingDetailView";
import {
  createInitialActivityTrackingRecord,
  resolveRoadmapStageDelays,
} from "./officerActivityTracking";
import { mapBackendActivityToProcurementActivitySummary } from "../../projects/data/officerActivityDrafts";
import type {
  OfficerProject,
  ProcurementPlanSummary,
} from "../../projects/data/officerProjects";

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => React.createElement("a", { href }, children),
}));

afterEach(() => {
  vi.useRealTimers();
});

const basePlan: ProcurementPlanSummary = {
  activities: 1,
  budgetYear: "2017 EFY",
  category: "Goods",
  completedActivities: 0,
  currency: "ETB",
  delayedActivities: 0,
  estimatedValue: 1200000,
  inProgressActivities: 1,
  name: "AGP-II Emergency Seed & Fertilizer Supply Supplementary Plan",
  reference: "PLAN-2017",
  status: "Approved",
};

const baseProject: OfficerProject = {
  activePlans: 1,
  assignedOfficers: ["Abebe Updated Officer"],
  baseCurrency: "ETB",
  code: "ETH-AGP2-2024",
  countryOrganisation: "Ethiopia",
  executingAgency: "Ministry of Agriculture",
  fundingSource: "World Bank",
  fundingType: "Grant",
  name: "Agricultural Growth Program II",
  plans: [basePlan],
  shortName: "ETH-AGP2-2024",
  status: "Active",
};

function buildSupp03Activity() {
  return mapBackendActivityToProcurementActivitySummary({
    id: "act-supp-03",
    reference: "MOA/AGP2/RFQ/G-SUPP-03/2024",
    description:
      "Procurement of Portable Digital Grain Moisture Meters and Sampling Probes (120 Sets)",
    procurementCategory: "GOODS",
    procurementMethod: "REQUEST_FOR_QUOTATIONS",
    status: "IN_PROGRESS",
    estimatedBudget: 1200000,
    stages: [
      {
        id: "s1",
        sequence: 1,
        status: "NOT_STARTED",
        plannedDays: 6,
        plannedStartDate: "2026-07-18T00:00:00.000Z",
        plannedEndDate: "2026-07-24T00:00:00.000Z",
        currentTargetStartDate: "2026-07-18T00:00:00.000Z",
        currentTargetEndDate: "2026-07-24T00:00:00.000Z",
        stageType: { label: "Draft Request for Quotations" },
      },
      {
        id: "s2",
        sequence: 2,
        status: "NOT_APPLICABLE",
        plannedDays: 0,
        stageType: { label: "Specific Procurement Notice" },
      },
      {
        id: "s3",
        sequence: 3,
        status: "NOT_APPLICABLE",
        plannedDays: 0,
        stageType: { label: "Invitation to Supplier / Contractor" },
      },
      {
        id: "s4",
        sequence: 4,
        status: "NOT_STARTED",
        plannedDays: 12,
        plannedStartDate: "2026-07-24T00:00:00.000Z",
        plannedEndDate: "2026-08-05T00:00:00.000Z",
        currentTargetStartDate: "2026-07-24T00:00:00.000Z",
        currentTargetEndDate: "2026-08-05T00:00:00.000Z",
        stageType: { label: "Amendments to Request for Quotations" },
      },
      {
        id: "s5",
        sequence: 5,
        status: "NOT_STARTED",
        plannedDays: 12,
        plannedStartDate: "2026-08-05T00:00:00.000Z",
        plannedEndDate: "2026-08-17T00:00:00.000Z",
        currentTargetStartDate: "2026-08-05T00:00:00.000Z",
        currentTargetEndDate: "2026-08-17T00:00:00.000Z",
        stageType: { label: "Receive Quotations" },
      },
    ],
  });
}

describe("Outside and inside delay consistency", () => {
  it("keeps Director, Officer, Overview, and Roadmap delays consistent for overdue Stage 1 with unreached Not Started stages", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));

    const activity = buildSupp03Activity();
    const tracking = createInitialActivityTrackingRecord(
      baseProject.code,
      basePlan.reference,
      activity,
    );
    const item: OfficerTrackedActivityItem & DirectorTrackedActivityItem = {
      activity,
      plan: basePlan,
      project: baseProject,
      tracking,
    };

    const todayIso = "2026-12-03";
    const dirStage = directorCurrentStage(item, todayIso);
    const offStage = officerCurrentStage(item, todayIso);
    const dirMaxDelay = directorMaxActiveDelay(item, todayIso);

    expect(dirStage.name).toBe("Draft Request for Quotations");
    expect(offStage.name).toBe("Draft Request for Quotations");
    expect(dirStage.delayDays).toBe(138);
    expect(offStage.delayDays).toBe(138);
    expect(dirMaxDelay).toBe(138);
    expect(directorDisplayStatus(item, todayIso)).toBe("Delayed");
    expect(officerDisplayStatus(item, todayIso)).toBe("Delayed");
    expect(officerIsDueSoon(item, todayIso)).toBe(false);

    const html = renderToStaticMarkup(
      React.createElement(ActivityTrackingDetailView, {
        item,
        onSave: () => undefined,
      }),
    );

    expect(html).toContain("Delay Status");
    expect(html).toContain("138d delayed");
    expect(html).toContain("138d");
    expect(html).not.toContain("132d");
    expect(html).not.toContain("120d");
  });

  it("keeps Director and Officer outside stage & delay consistent when Stage 1 is completed and Stage 2 is overdue Not Started", () => {
    const activity = mapBackendActivityToProcurementActivitySummary({
      id: "act-stage2-overdue",
      reference: "MOA/AGP2/NCB/G-02/2024",
      description: "Supply of Laboratory Equipment",
      procurementCategory: "GOODS",
      procurementMethod: "NATIONAL_COMPETITIVE_BIDDING",
      status: "IN_PROGRESS",
      estimatedBudget: 500000,
      stages: [
        {
          id: "s1",
          sequence: 1,
          status: "COMPLETED",
          plannedDays: 10,
          plannedStartDate: "2026-09-01T00:00:00.000Z",
          plannedEndDate: "2026-09-11T00:00:00.000Z",
          currentTargetStartDate: "2026-09-01T00:00:00.000Z",
          currentTargetEndDate: "2026-09-11T00:00:00.000Z",
          actualStartDate: "2026-09-01T00:00:00.000Z",
          actualEndDate: "2026-09-11T00:00:00.000Z",
          stageType: { label: "Prepare Bidding Document" },
        },
        {
          id: "s2",
          sequence: 2,
          status: "NOT_STARTED",
          plannedDays: 14,
          plannedStartDate: "2026-10-19T00:00:00.000Z",
          plannedEndDate: "2026-11-02T00:00:00.000Z",
          currentTargetStartDate: "2026-10-19T00:00:00.000Z",
          currentTargetEndDate: "2026-11-02T00:00:00.000Z",
          stageType: { label: "Bid Opening" },
        },
        {
          id: "s3",
          sequence: 3,
          status: "NOT_STARTED",
          plannedDays: 14,
          plannedStartDate: "2026-11-10T00:00:00.000Z",
          plannedEndDate: "2026-11-24T00:00:00.000Z",
          currentTargetStartDate: "2026-11-10T00:00:00.000Z",
          currentTargetEndDate: "2026-11-24T00:00:00.000Z",
          stageType: { label: "Bid Evaluation" },
        },
      ],
    });
    const tracking = createInitialActivityTrackingRecord(
      baseProject.code,
      basePlan.reference,
      activity,
    );
    const approvedItem: OfficerTrackedActivityItem &
      DirectorTrackedActivityItem = {
      activity,
      plan: { ...basePlan, status: "Finally Approved" },
      project: baseProject,
      tracking,
    };

    const todayIso = "2026-12-03";
    const dirStage = directorCurrentStage(approvedItem, todayIso);
    const offStage = officerCurrentStage(approvedItem, todayIso);

    expect(dirStage.name).toBe("Bid Opening");
    expect(offStage.name).toBe("Bid Opening");
    expect(dirStage.delayDays).toBe(45);
    expect(offStage.delayDays).toBe(45);
    expect(directorDisplayStatus(approvedItem, todayIso)).toBe("Delayed");
    expect(officerDisplayStatus(approvedItem, todayIso)).toBe("Delayed");
    expect(officerActivityStatusLabel(approvedItem, todayIso)).toBe(
      "Prepare Bidding Document",
    );

    const roadmap = approvedItem.activity.details?.roadmap ?? [];
    const resolved = resolveRoadmapStageDelays(
      roadmap,
      (stage) =>
        approvedItem.tracking.stages.find((s) => s.stageName === stage.name)!,
      todayIso,
    );
    expect(resolved.stages[0].delayDays).toBe(0);
    expect(resolved.stages[1].delayDays).toBe(45);
    expect(resolved.stages[2].delayDays).toBeNull();
  });

  it("reports zero delay outside and inside when all completed stages finish on plannedEndDate", () => {
    const activity = mapBackendActivityToProcurementActivitySummary({
      id: "act-dir-g05",
      reference: "MOA/AGP2/DIR/G-05/2024",
      description: "Direct Procurement of Certified Wheat Seed",
      procurementCategory: "GOODS",
      procurementMethod: "DIRECT_PROCUREMENT",
      status: "COMPLETED",
      estimatedBudget: 300000,
      stages: [
        {
          id: "s1",
          sequence: 1,
          status: "COMPLETED",
          plannedDays: 8,
          plannedStartDate: "2026-04-15T00:00:00.000Z",
          plannedEndDate: "2026-04-23T00:00:00.000Z",
          currentTargetStartDate: "2026-04-15T00:00:00.000Z",
          currentTargetEndDate: "2026-04-23T00:00:00.000Z",
          actualStartDate: "2026-04-15T00:00:00.000Z",
          actualEndDate: "2026-04-23T00:00:00.000Z",
          stageType: { label: "Contract Completion" },
        },
      ],
    });
    const tracking = createInitialActivityTrackingRecord(
      baseProject.code,
      basePlan.reference,
      activity,
    );
    const completedItem: OfficerTrackedActivityItem &
      DirectorTrackedActivityItem = {
      activity,
      plan: basePlan,
      project: baseProject,
      tracking,
    };

    const todayIso = "2026-12-03";
    expect(directorMaxActiveDelay(completedItem, todayIso)).toBeNull();
    expect(directorCurrentStage(completedItem, todayIso).delayDays).toBe(0);
    expect(officerCurrentStage(completedItem, todayIso).delayDays).toBe(0);
    expect(directorDisplayStatus(completedItem, todayIso)).toBe("Completed");
    expect(officerDisplayStatus(completedItem, todayIso)).toBe("Completed");
  });
});
