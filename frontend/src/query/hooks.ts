import { useMutation, useQuery } from "@tanstack/react-query";
import { api, type CompanyFilters, type RankingFilters } from "../api/endpoints";
import {
  adaptAgentAnswer,
  adaptCompany,
  adaptCompanyBlastRadius,
  adaptCompanyExposure,
  adaptCompanyExposureResult,
  adaptCompanyNetwork,
  adaptCompanyRisk,
  adaptCompanySummary,
  adaptEvent,
  adaptEventBlastRadius,
  adaptRiskHistory,
  adaptRiskRanking,
  adaptSearchResult,
  adaptSystemHealth,
} from "../api/adapters";
import { queryKeys } from "./queryKeys";
import { adaptGeography } from "../geography/geoModel";

export function useCompanies(filters: CompanyFilters = {}) {
  return useQuery({
    queryKey: queryKeys.companies(filters),
    queryFn: async ({ signal }) => {
      const dto = await api.listCompanies(filters, signal);
      return { companies: dto.companies.map(adaptCompanySummary), count: dto.count, limit: dto.limit, offset: dto.offset };
    },
  });
}

export function useCompany(companyId: string | undefined) {
  return useQuery({ queryKey: queryKeys.company(companyId ?? ""), queryFn: ({ signal }) => api.getCompany(companyId!, signal).then(adaptCompany), enabled: Boolean(companyId) });
}

export function useCompanyNetwork(companyId: string | undefined, depth: 1 | 2 | 3, keepSameFocus = false) {
  return useQuery({
    queryKey: queryKeys.companyNetwork(companyId ?? "", depth),
    queryFn: ({ signal }) => api.getCompanyNetwork(companyId!, depth, signal).then(adaptCompanyNetwork),
    enabled: Boolean(companyId),
    placeholderData: keepSameFocus ? previous => previous?.focus.id === companyId && previous?.focus.type === "Company" ? previous : undefined : undefined,
  });
}

export function useEntitySearch(query: string, limit = 25) {
  const normalized = query.trim();
  return useQuery({
    queryKey: queryKeys.search(normalized, limit),
    queryFn: async ({ signal }) => (await api.search(normalized, limit, signal)).results.map(adaptSearchResult),
    enabled: normalized.length >= 2,
    staleTime: 60_000,
  });
}

export function useEvents(limit = 100, offset = 0) {
  return useQuery({ queryKey: queryKeys.events(limit, offset), queryFn: async ({ signal }) => { const dto = await api.listEvents(limit, offset, signal); return { events: dto.events.map(adaptEvent), count: dto.count, limit: dto.limit, offset: dto.offset }; } });
}

export function useEvent(eventId: string | undefined) {
  return useQuery({ queryKey: queryKeys.event(eventId ?? ""), queryFn: ({ signal }) => api.getEvent(eventId!, signal).then(adaptEvent), enabled: Boolean(eventId) });
}

export function useEventImpact(eventId: string | undefined, maxHops: 1 | 2 | 3, keepSameOrigin = false) {
  return useQuery({ queryKey: queryKeys.eventBlastRadius(eventId ?? "", maxHops), queryFn: ({ signal }) => api.getEventBlastRadius(eventId!, maxHops, signal).then(adaptEventBlastRadius), enabled: Boolean(eventId), placeholderData: keepSameOrigin ? previous => previous && previous.origin.id === eventId && previous.origin.kind === "Event" ? previous : undefined : undefined });
}

export function useCompanyRisk(companyId: string | undefined, maxHops: 1 | 2 | 3) {
  return useQuery({ queryKey: queryKeys.companyRisk(companyId ?? "", maxHops), queryFn: ({ signal }) => api.getCompanyRisk(companyId!, maxHops, signal).then(adaptCompanyRisk), enabled: Boolean(companyId) });
}

export function useCompanyExposure(companyId: string | undefined, maxHops: 1 | 2 | 3) {
  return useQuery({ queryKey: queryKeys.companyExposure(companyId ?? "", maxHops), queryFn: ({ signal }) => api.getCompanyExposure(companyId!, maxHops, signal).then(adaptCompanyExposure), enabled: Boolean(companyId) });
}

export function useCompanyExposureResult(companyId: string | undefined, maxHops: 1 | 2 | 3) {
  return useQuery({
    queryKey: queryKeys.companyExposureResult(companyId ?? "", maxHops),
    queryFn: ({ signal }) => api.getCompanyExposure(companyId!, maxHops, signal).then((dto) => adaptCompanyExposureResult(dto, maxHops)),
    enabled: Boolean(companyId),
  });
}

export function useCompanyImpact(companyId: string | undefined, maxHops: 1 | 2 | 3, keepSameOrigin = false) {
  return useQuery({ queryKey: queryKeys.companyBlastRadius(companyId ?? "", maxHops), queryFn: ({ signal }) => api.getCompanyBlastRadius(companyId!, maxHops, signal).then(adaptCompanyBlastRadius), enabled: Boolean(companyId), placeholderData: keepSameOrigin ? previous => previous && previous.origin.id === companyId && previous.origin.kind === "Company" ? previous : undefined : undefined });
}

export function useRiskHistory(companyId: string | undefined, maxHops: 1 | 2 | 3, limit = 100) {
  return useQuery({ queryKey: queryKeys.riskHistory(companyId ?? "", maxHops, limit), queryFn: ({ signal }) => api.getRiskHistory(companyId!, maxHops, limit, signal).then(adaptRiskHistory), enabled: Boolean(companyId) });
}

export function useDetailedHealth() {
  return useQuery({ queryKey: queryKeys.health(), queryFn: ({ signal }) => api.getDetailedHealth(signal).then(adaptSystemHealth), refetchInterval: 60_000 });
}

export function useAgentQuery() {
  return useMutation({ mutationFn: (question: string) => api.queryAgent(question).then(adaptAgentAnswer) });
}

export function useRiskRanking(filters: RankingFilters, enabled = true) {
  return useQuery({queryKey:queryKeys.riskRanking(filters),queryFn:({signal})=>api.getRiskRanking(filters,signal).then(adaptRiskRanking),enabled,staleTime:60_000,retry:false});
}

export function useGeography(enabled=true) {
  return useQuery({queryKey:queryKeys.geography(),queryFn:({signal})=>api.getGeography(signal).then(adaptGeography),enabled,staleTime:60_000,retry:false});
}
