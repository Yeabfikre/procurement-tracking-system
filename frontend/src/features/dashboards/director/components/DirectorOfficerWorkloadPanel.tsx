"use client";

import { useState, useEffect } from "react";
import {
  Users,
  AlertTriangle,
  Clock,
  ChevronRight,
  UserCheck,
  Building,
  ArrowUpDown,
  Search,
} from "lucide-react";
import Link from "next/link";
import { fetchProjects } from "@/lib/projectsApi";
import { fetchPlans } from "@/lib/plansApi";
import { fetchActivities } from "@/lib/activitiesApi";
import { fetchOfficers } from "@/lib/lookupsApi";
import {
  PhaseDelayBreakdownModal,
} from "@/features/projects/components/PhaseDelayBreakdownModal";
import {
  readLocalActivityTrackingRecords,
  resolveBackendActivityDelaySummary,
} from "@/features/activity-tracker/data/officerActivityTracking";

// Module-level cache to avoid redundant API calls on sidebar navigation
let _cachedWorkloadData: OfficerWorkloadSummary[] | null = null;
let _cacheTimestamp = 0;
const CACHE_TTL_MS = 10 * 1000; // 10 seconds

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

export function invalidateOfficerWorkloadCache() {
  _cachedWorkloadData = null;
  _cacheTimestamp = 0;
}

interface OfficerWorkloadSummary {
  officerId: string;
  officerName: string;
  officerEmail: string;
  projectCount: number;
  projectCodes: string[];
  totalActivitiesCount: number;
  delayedActivitiesCount: number;
  totalDelayDays: number;
  delayedItems: Array<{
    activityRef: string;
    description: string;
    stageName: string;
    delayDays: number;
    delayReason: string;
    stages: any[];
    category?: string;
    method?: string;
  }>;
}

// Delays shown per officer before "Show more", so one officer with many
// delays does not stretch the whole table.
const VISIBLE_DELAYS = 2;

export function DirectorOfficerWorkloadPanel() {
  const [loading, setLoading] = useState(true);
  const [workloadData, setWorkloadData] = useState<OfficerWorkloadSummary[]>(
    [],
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDelayActivity, setSelectedDelayActivity] = useState<{
    reference: string;
    title: string;
    totalDelayDays: number;
    stages: any[];
    reason?: string;
    category?: string;
    method?: string;
    activityHref?: string;
  } | null>(null);
  const [expandedOfficers, setExpandedOfficers] = useState<Set<string>>(
    () => new Set(),
  );

  function toggleOfficer(officerId: string) {
    setExpandedOfficers((current) => {
      const next = new Set(current);
      if (next.has(officerId)) next.delete(officerId);
      else next.add(officerId);
      return next;
    });
  }

  useEffect(() => {
    let isMounted = true;

    const handleInvalidated = () => {
      invalidateOfficerWorkloadCache();
    };
    window.addEventListener("moa-pts:plans-invalidated", handleInvalidated);
    window.addEventListener("storage", handleInvalidated);

    // Use cache if fresh enough to avoid redundant API calls on navigation
    if (_cachedWorkloadData && Date.now() - _cacheTimestamp < CACHE_TTL_MS) {
      setWorkloadData(_cachedWorkloadData);
      setLoading(false);
      return () => {
        isMounted = false;
        window.removeEventListener(
          "moa-pts:plans-invalidated",
          handleInvalidated,
        );
        window.removeEventListener("storage", handleInvalidated);
      };
    }

    async function loadData() {
      try {
        const [projectsRes, plansRes, activitiesRes, officersRes] =
          await Promise.allSettled([
            fetchProjects(),
            fetchPlans(),
            fetchActivities(),
            fetchOfficers(),
          ]);

        const projects =
          projectsRes.status === "fulfilled" ? projectsRes.value : [];
        const plans = plansRes.status === "fulfilled" ? plansRes.value : [];
        const activities =
          activitiesRes.status === "fulfilled" ? activitiesRes.value : [];
        const realOfficers =
          officersRes.status === "fulfilled" ? officersRes.value : [];

        // Build mapping of officer workload — seeded from real DB officers
        const officerMap = new Map<string, OfficerWorkloadSummary>();

        realOfficers.forEach((off) => {
          officerMap.set(off.id, {
            officerId: off.id,
            officerName: off.name,
            officerEmail: off.email,
            projectCount: 0,
            projectCodes: [],
            totalActivitiesCount: 0,
            delayedActivitiesCount: 0,
            totalDelayDays: 0,
            delayedItems: [],
          });
        });

        // Map projects to officers via proj.members (Prisma ProjectMember[])
        projects.forEach((proj: any) => {
          const memberUsers: Array<{
            id: string;
            name: string;
            email: string;
          }> = [];

          // Primary: proj.members (ProjectMember with nested user)
          if (Array.isArray(proj.members)) {
            proj.members.forEach((m: any) => {
              const u = m.user || m;
              if (u?.id)
                memberUsers.push({
                  id: u.id,
                  name: u.name || u.email,
                  email: u.email,
                });
            });
          }
          // Fallback: proj.officers
          if (memberUsers.length === 0 && Array.isArray(proj.officers)) {
            proj.officers.forEach((o: any) => {
              const u = o.user || o;
              if (u?.id)
                memberUsers.push({
                  id: u.id,
                  name: u.name || u.email,
                  email: u.email,
                });
            });
          }
          // Fallback: proj.assignedOfficers
          if (
            memberUsers.length === 0 &&
            Array.isArray(proj.assignedOfficers)
          ) {
            proj.assignedOfficers.forEach((o: any) => {
              if (o?.id)
                memberUsers.push({
                  id: o.id,
                  name: o.name || o.email,
                  email: o.email || "",
                });
            });
          }

          memberUsers.forEach((u) => {
            let summary = officerMap.get(u.id);
            if (!summary) {
              // Members who are not procurement officers (e.g. the director)
              // do not belong in this table when the officer list is known.
              if (realOfficers.length > 0) return;
              summary = {
                officerId: u.id,
                officerName: u.name,
                officerEmail: u.email,
                projectCount: 0,
                projectCodes: [],
                totalActivitiesCount: 0,
                delayedActivitiesCount: 0,
                totalDelayDays: 0,
                delayedItems: [],
              };
              officerMap.set(u.id, summary);
            }
            if (!summary.projectCodes.includes(proj.code)) {
              summary.projectCount += 1;
              summary.projectCodes.push(proj.code);
            }
          });
        });

        // Map activities to officers and calculate real delays
        const projectOfficersMap = new Map<string, string[]>();
        projects.forEach((proj: any) => {
          const code = (proj.code || "").toUpperCase();
          if (!code) return;
          const userIds: string[] = [];
          if (Array.isArray(proj.members)) {
            proj.members.forEach((m: any) => {
              const u = m.user || m;
              if (u?.id) userIds.push(u.id);
            });
          }
          if (userIds.length === 0 && Array.isArray(proj.officers)) {
            proj.officers.forEach((o: any) => {
              const u = o.user || o;
              if (u?.id) userIds.push(u.id);
            });
          }
          if (userIds.length === 0 && Array.isArray(proj.assignedOfficers)) {
            proj.assignedOfficers.forEach((o: any) => {
              if (o?.id) userIds.push(o.id);
            });
          }
          projectOfficersMap.set(code, userIds);
        });

        const planStatusById = new Map<string, string>(
          plans.map((plan: any) => [plan.id, String(plan.status || "")]),
        );
        const trackingRecords = readLocalActivityTrackingRecords();
        const todayIso = new Date().toISOString().slice(0, 10);

        activities.forEach((act: any) => {
          const projCode = (
            act.plan?.project?.code ||
            act.projectCode ||
            ""
          ).toUpperCase();
          const stages = act.stages || act.details?.roadmap || [];
          const rawPlanStatus =
            act.plan?.status ||
            (act.planId ? planStatusById.get(act.planId) : undefined);
          const isExecutionPlan =
            !rawPlanStatus || EXECUTION_PLAN_STATUSES.has(String(rawPlanStatus));
          const isFinishedActivity = FINISHED_ACTIVITY_STATUSES.has(
            String(act.status || "").toUpperCase(),
          );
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
          const delaySummary =
            isExecutionPlan && !isFinishedActivity
              ? resolveBackendActivityDelaySummary(act, todayIso, tracking)
              : null;
          const actDelay =
            delaySummary && !delaySummary.isClosed
              ? delaySummary.activeDelayDays
              : 0;
          // Credit the activity to its responsible officer (creator of the
          // activity, else of its plan). Crediting every project member made
          // all officers on a project show the same delays.
          const responsibleId = act.createdById || act.plan?.createdBy;
          const targetOfficerIds = new Set<string>(
            responsibleId && officerMap.has(responsibleId)
              ? [responsibleId]
              : projectOfficersMap.get(projCode) || [],
          );

          targetOfficerIds.forEach((offId) => {
            const summary = officerMap.get(offId);
            if (!summary) return;
            summary.totalActivitiesCount += 1;
            if (actDelay > 0 && delaySummary) {
              summary.delayedActivitiesCount += 1;
              summary.totalDelayDays += actDelay;
              summary.delayedItems.push({
                activityRef: act.reference || act.id,
                description: act.description || act.reference,
                delayDays: actDelay,
                stageName: delaySummary.blockingStageName,
                delayReason:
                  delaySummary.blockingStageRemarks ||
                  "Milestone target date exceeded",
                stages,
                category: act.category || act.plan?.category,
                method:
                  act.method ||
                  (act as any).procurementMethod?.label ||
                  (act as any).procurementMethod,
              });
            }
          });
        });

        officerMap.forEach((summary) => {
          summary.delayedItems.sort((a, b) => b.delayDays - a.delayDays);
        });

        // Build summaries from real mapped projects and activities
        const summaries = Array.from(officerMap.values());

        // Cache the result
        _cachedWorkloadData = summaries;
        _cacheTimestamp = Date.now();

        if (isMounted) {
          setWorkloadData(summaries);
          setLoading(false);
        }
      } catch {
        if (isMounted) setLoading(false);
      }
    }

    loadData();
    return () => {
      isMounted = false;
      window.removeEventListener(
        "moa-pts:plans-invalidated",
        handleInvalidated,
      );
      window.removeEventListener("storage", handleInvalidated);
    };
  }, []);

  const filtered = workloadData.filter(
    (w) =>
      w.officerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      w.officerEmail.toLowerCase().includes(searchTerm.toLowerCase()) ||
      w.projectCodes.some((c) =>
        c.toLowerCase().includes(searchTerm.toLowerCase()),
      ),
  );

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-[#00843D] border border-emerald-200">
              <Users className="h-4 w-4" />
            </div>
            <h3 className="text-base sm:text-lg font-sans font-medium text-slate-900 tracking-tight leading-tight">
              Procurement Officer Workload & Delay Breakdown
            </h3>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search officer or project..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-8 pr-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#00843D] focus:bg-white focus:ring-1 focus:ring-[#00843D]"
          />
        </div>
      </div>

      {/* Table of Officers */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-[13px] border-collapse">
          <thead className="table-head bg-slate-100 border-b border-slate-200 text-left text-slate-600">
            <tr className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
              <th className="py-3 px-4">Procurement Officer</th>
              <th className="py-3 px-4 text-center">Projects Assigned</th>
              <th className="py-3 px-4 text-center">Delayed Activities</th>
              <th className="py-3 px-4">Where & Why Delay Happened</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-800 font-medium">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-400">
                  No officers found matching search criteria.
                </td>
              </tr>
            ) : (
              filtered.map((officer) => (
                <tr
                  key={officer.officerId}
                  className="align-top hover:bg-slate-50 transition-colors"
                >
                  {/* Officer Info */}
                  <td className="py-3.5 px-4 min-w-[180px]">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100/70 text-[#00843D] font-semibold text-xs shrink-0">
                        {officer.officerName
                          .split(" ")
                          .map((n) => n[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900 text-xs">
                          {officer.officerName}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {officer.officerEmail}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* Project Count */}
                  <td className="py-3.5 px-4 text-center whitespace-nowrap">
                    <span className="font-semibold text-xs text-slate-800 tabular-nums">
                      {officer.projectCount}
                    </span>
                  </td>

                  {/* Delay Status per Officer (Req 8) */}
                  <td className="py-3.5 px-4 text-center whitespace-nowrap">
                    {officer.delayedActivitiesCount > 0 ? (
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          <AlertTriangle className="h-3 w-3 text-rose-600" />
                          {officer.delayedActivitiesCount} Delayed
                        </span>
                        <span className="text-[10px] font-semibold text-rose-600">
                          +{officer.totalDelayDays} days total
                        </span>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        On Schedule
                      </span>
                    )}
                  </td>

                  {/* Where & Why Delay Happened (Req 11) */}
                  <td className="py-3.5 px-4 min-w-[280px]">
                    {officer.delayedItems.length > 0 ? (
                      <div className="space-y-1.5">
                        {(expandedOfficers.has(officer.officerId)
                          ? officer.delayedItems
                          : officer.delayedItems.slice(0, VISIBLE_DELAYS)
                        ).map((d, i) => (
                          <div
                            key={i}
                            className="rounded-lg bg-rose-50/60 p-2 text-[10px] border border-rose-200/60"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono font-semibold text-rose-900">
                                {d.activityRef}
                              </span>
                              <span className="font-semibold text-rose-700">
                                +{d.delayDays}d
                              </span>
                            </div>
                            <p className="font-semibold text-slate-800 mt-0.5">
                              Where:{" "}
                              <span className="font-semibold text-rose-800">
                                {d.stageName}
                              </span>
                            </p>
                            <p className="text-slate-600 mt-0.5 leading-tight">
                              Reason:{" "}
                              <span className="italic text-slate-700">
                                {d.delayReason}
                              </span>
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedDelayActivity({
                                  reference: d.activityRef,
                                  title: d.description,
                                  totalDelayDays: d.delayDays,
                                  stages: d.stages,
                                  reason: d.delayReason,
                                  category: d.category,
                                  method: d.method,
                                  activityHref: `/workspace/activity-tracker?activity=${encodeURIComponent(d.activityRef)}`,
                                })
                              }
                              className="mt-1 inline-flex items-center gap-1 text-[9px] font-semibold text-rose-700 hover:underline cursor-pointer"
                            >
                              <Clock className="h-2.5 w-2.5" />
                              View Phase Delay Breakdown
                            </button>
                          </div>
                        ))}
                        {officer.delayedItems.length > VISIBLE_DELAYS ? (
                          <button
                            type="button"
                            onClick={() => toggleOfficer(officer.officerId)}
                            className="text-[10px] font-semibold text-[#00843D] hover:underline cursor-pointer"
                          >
                            {expandedOfficers.has(officer.officerId)
                              ? "Show less"
                              : `Show ${officer.delayedItems.length - VISIBLE_DELAYS} more`}
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-slate-400 italic text-[11px]">
                        No active delays reported
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal for Phase Delay Breakdown */}
      {selectedDelayActivity && (
        <PhaseDelayBreakdownModal
          isOpen={Boolean(selectedDelayActivity)}
          onClose={() => setSelectedDelayActivity(null)}
          data={{
            reference: selectedDelayActivity.reference,
            title: selectedDelayActivity.title,
            category: selectedDelayActivity.category,
            method: selectedDelayActivity.method,
            totalDelayDays: selectedDelayActivity.totalDelayDays,
            stages: selectedDelayActivity.stages,
            activityHref: selectedDelayActivity.activityHref,
          }}
        />
      )}
    </section>
  );
}
