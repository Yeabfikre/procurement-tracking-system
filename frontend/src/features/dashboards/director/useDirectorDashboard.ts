"use client";

import { useState, useEffect, useMemo } from "react";
import {
  fetchProjects,
  getCachedProjects,
  type BackendProject,
} from "@/lib/projectsApi";
import { fetchPlans, getCachedPlans, type BackendPlan } from "@/lib/plansApi";
import { fetchContracts, type BackendContract } from "@/lib/contractsApi";
import {
  filterPlans,
  filterProjects,
  extractAvailableSectors,
  extractAvailableFiscalYears,
  getCurrentEthiopianYear,
  computePendingPlans,
  computeCommitteePlansCount,
  computeCriticalDelays,
  computeFinancialSummary,
  computePipelineStages,
  computeDirectorHealthMetrics,
  computeSpendPercentages,
} from "./directorCalculations";
import type { UserRole } from "@/types";

import { fetchActivities } from "@/lib/activitiesApi";
import {
  readLocalActivityTrackingRecords,
  type OfficerActivityTrackingRecord,
} from "@/features/activity-tracker/data/officerActivityTracking";

// Module-level cache to avoid redundant API calls on sidebar navigation
interface DashboardCache {
  projects: BackendProject[];
  plans: BackendPlan[];
  contracts: BackendContract[];
  timestamp: number;
}
let _dashboardCache: DashboardCache | null = null;
const DASHBOARD_CACHE_TTL_MS = 10 * 1000; // 10 seconds

export function invalidateDirectorDashboardCache() {
  _dashboardCache = null;
}

export function useDirectorDashboard(userRole: UserRole = "DIRECTOR") {
  const initialProjects =
    _dashboardCache?.projects || getCachedProjects() || [];
  const initialPlans = _dashboardCache?.plans || getCachedPlans() || [];

  const [projects, setProjects] = useState<BackendProject[]>(initialProjects);
  const [plans, setPlans] = useState<BackendPlan[]>(initialPlans);
  const [contracts, setContracts] = useState<BackendContract[]>(
    () => _dashboardCache?.contracts || [],
  );
  const [loading, setLoading] = useState(
    () => initialProjects.length === 0 && initialPlans.length === 0,
  );

  // Default Ethiopian Fiscal Year is All Fiscal Years
  const defaultFiscalYear = "All Fiscal Years";

  // Filter States matching mockup
  const [selectedFiscalYear, setSelectedFiscalYear] =
    useState<string>(defaultFiscalYear);
  const [selectedSector, setSelectedSector] = useState("All Sectors");
  const [selectedProject, setSelectedProject] = useState("ALL");
  const [selectedStatus, setSelectedStatus] = useState("ALL");
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [trackingRecords, setTrackingRecords] = useState<
    OfficerActivityTrackingRecord[]
  >([]);

  useEffect(() => {
    const syncTracking = () => {
      setCurrentTime(Date.now());
      setTrackingRecords(readLocalActivityTrackingRecords());
    };
    const timer = window.setTimeout(syncTracking, 0);
    const handleInvalidated = () => {
      invalidateDirectorDashboardCache();
      syncTracking();
    };
    window.addEventListener("moa-pts:plans-invalidated", handleInvalidated);
    window.addEventListener("storage", handleInvalidated);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(
        "moa-pts:plans-invalidated",
        handleInvalidated,
      );
      window.removeEventListener("storage", handleInvalidated);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    // Use cached data if still fresh to avoid redundant API calls
    if (
      _dashboardCache &&
      Date.now() - _dashboardCache.timestamp < DASHBOARD_CACHE_TTL_MS
    ) {
      setProjects(_dashboardCache.projects);
      setPlans(_dashboardCache.plans);
      setContracts(_dashboardCache.contracts);
      setLoading(false);
      return;
    }

    async function loadDashboardData() {
      try {
        const [projRes, planRes, contractRes, actRes] = await Promise.all([
          fetchProjects(),
          fetchPlans(),
          fetchContracts(),
          fetchActivities(),
        ]);
        if (isMounted) {
          const plansList = planRes || [];
          const activitiesList = actRes || [];
          const enrichedPlans = plansList.map((plan) => {
            if (plan.activities && plan.activities.length > 0) return plan;
            const planActs = activitiesList.filter(
              (a) => a.planId === plan.id || (a as any).plan?.id === plan.id,
            );
            return {
              ...plan,
              activities: planActs as any,
            };
          });

          let finalPlans = enrichedPlans;
          if (finalPlans.length === 0 && (projRes || []).length > 0) {
            const projectPlans = (projRes || []).flatMap((p) => p.plans || []);
            if (projectPlans.length > 0) {
              finalPlans = projectPlans.map((p) => {
                const planActs = activitiesList.filter(
                  (a) => a.planId === p.id,
                );
                return { ...p, activities: p.activities || planActs };
              });
            }
          }

          const cachedProjects = projRes || [];
          const cachedContracts = contractRes || [];

          // Cache the results
          _dashboardCache = {
            projects: cachedProjects,
            plans: finalPlans,
            contracts: cachedContracts,
            timestamp: Date.now(),
          };

          setProjects(cachedProjects);
          setPlans(finalPlans);
          setContracts(cachedContracts);
        }
      } catch (err) {
        console.warn("DirectorDashboard load error:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadDashboardData();
    return () => {
      isMounted = false;
    };
  }, []);

  // Available sectors from live projects
  const availableSectors = useMemo(
    () => extractAvailableSectors(projects),
    [projects],
  );

  // Project options list
  const availableProjects = useMemo(() => {
    if (projects.length > 0) {
      return projects.map((p) => ({
        id: p.id,
        name: p.name || (p as any).title || "Project",
      }));
    }
    return [];
  }, [projects]);

  // Filter projects based on sector
  const filteredProjects = useMemo(
    () => filterProjects(projects, selectedSector),
    [projects, selectedSector],
  );

  const totalProjectsCount = filteredProjects.length;

  // Filter plans based on selected fiscal year, sector, project, and status
  const filteredPlans = useMemo(
    () =>
      filterPlans(plans, {
        fiscalYear: selectedFiscalYear,
        sector: selectedSector,
        project: selectedProject,
        status: selectedStatus,
        availableProjects,
      }),
    [
      plans,
      selectedFiscalYear,
      selectedSector,
      selectedProject,
      selectedStatus,
      availableProjects,
    ],
  );

  // Top KPI Metric: Awaiting Review Plans
  const pendingPlansLive = useMemo(
    () => computePendingPlans(filteredPlans, userRole),
    [filteredPlans, userRole],
  );
  const awaitingReviewCount = pendingPlansLive.length;

  // Top KPI Metric: Committee Progress Plans
  const committeePlansCount = useMemo(
    () => computeCommitteePlansCount(filteredPlans, userRole),
    [filteredPlans, userRole],
  );

  // Critical Delays
  const criticalDelaysLive = useMemo(
    () => computeCriticalDelays(filteredPlans, currentTime, trackingRecords),
    [filteredPlans, currentTime, trackingRecords],
  );
  const criticalDelaysCount = criticalDelaysLive.length;

  // Displayed pending plans and critical delays
  const displayedPendingPlans = pendingPlansLive;
  const displayedCriticalDelays = criticalDelaysLive;

  // Procurement Financial Capital & Contract Summary Calculation
  const financialSummary = useMemo(
    () =>
      computeFinancialSummary(
        filteredPlans,
        contracts,
        selectedProject,
        selectedSector,
      ),
    [filteredPlans, contracts, selectedProject, selectedSector],
  );

  // Pipeline Stages
  const pipelineStages = useMemo(
    () =>
      computePipelineStages(
        filteredPlans,
        contracts,
        selectedProject,
        selectedSector,
        awaitingReviewCount,
        committeePlansCount,
      ),
    [
      filteredPlans,
      contracts,
      selectedProject,
      selectedSector,
      awaitingReviewCount,
      committeePlansCount,
    ],
  );

  // Health Metrics
  const healthMetrics = useMemo(
    () => computeDirectorHealthMetrics(financialSummary, criticalDelaysLive),
    [financialSummary, criticalDelaysLive],
  );

  // Spend composition bar percentages
  const spendPercentages = useMemo(
    () => computeSpendPercentages(financialSummary),
    [financialSummary],
  );

  // Available fiscal years dynamically computed from plans & current date
  const availableFiscalYears = useMemo(
    () => extractAvailableFiscalYears(plans),
    [plans],
  );

  const isFiltered = useMemo(() => {
    return (
      selectedFiscalYear !== defaultFiscalYear ||
      selectedSector !== "All Sectors" ||
      selectedProject !== "ALL" ||
      selectedStatus !== "ALL"
    );
  }, [
    selectedFiscalYear,
    defaultFiscalYear,
    selectedSector,
    selectedProject,
    selectedStatus,
  ]);

  const resetFilters = () => {
    setSelectedFiscalYear(defaultFiscalYear);
    setSelectedSector("All Sectors");
    setSelectedProject("ALL");
    setSelectedStatus("ALL");
  };

  const activeCurrency = useMemo(() => {
    if (selectedProject !== "ALL") {
      const proj = projects.find(
        (p) => p.id === selectedProject || p.code === selectedProject,
      );
      if (proj?.baseCurrency) return proj.baseCurrency.toUpperCase();
    }
    const planWithCurrency = filteredPlans.find(
      (p) => (p as any).project?.baseCurrency,
    );
    if (planWithCurrency && (planWithCurrency as any).project?.baseCurrency) {
      return (planWithCurrency as any).project.baseCurrency.toUpperCase();
    }
    return "ETB";
  }, [selectedProject, projects, filteredPlans]);

  return {
    loading,
    selectedFiscalYear,
    setSelectedFiscalYear,
    defaultFiscalYear,
    availableFiscalYears,
    selectedSector,
    setSelectedSector,
    availableSectors,
    selectedProject,
    setSelectedProject,
    availableProjects,
    totalProjectsCount,
    selectedStatus,
    setSelectedStatus,
    isFiltered,
    resetFilters,
    awaitingReviewCount,
    committeePlansCount,
    criticalDelaysCount,
    financialSummary,
    spendPercentages,
    pipelineStages,
    healthMetrics,
    displayedPendingPlans,
    displayedCriticalDelays,
    currency: activeCurrency,
  };
}
