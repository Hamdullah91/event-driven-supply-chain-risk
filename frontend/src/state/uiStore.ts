import { create } from "zustand";
import type { EntityType, HopDepth } from "../domain/types";

export type InspectorRef = {
  kind: "entity" | "relationship" | "event" | "risk" | "exposure";
  id: string;
  entityType?: EntityType;
  name?: string;
  context?: {
    relatedCompanyId?: string;
    geography?: true;
    directory?: true;
    eventId?: string;
    graphFocusId?: string;
    graphDepth?: HopDepth;
    relationshipId?: string;
    impactOriginId?: string;
    impactOriginType?: "Company" | "Event";
    impactMaxHops?: HopDepth;
    impactPathId?: string;
  };
};

export type RiskNotification = { companyId: string; eventId?: string; timestamp: string; requiresReconciliation?: boolean; dismissed?: boolean; pendingUpdates?: Array<{ companyId: string; eventId?: string }> };

type UiState = {
  inspectorRef: InspectorRef | null;
  highlightedPathId: string | null;
  selectedGraphObjectId: string | null;
  newRiskNotification: RiskNotification | null;
  setInspectorRef: (value: InspectorRef | null) => void;
  setHighlightedPathId: (value: string | null) => void;
  setSelectedGraphObjectId: (value: string | null) => void;
  setNewRiskNotification: (value: RiskNotification | null) => void;
  clearSelection: () => void;
};

export const useUiStore = create<UiState>((set) => ({
  inspectorRef: null,
  highlightedPathId: null,
  selectedGraphObjectId: null,
  newRiskNotification: null,
  setInspectorRef: (inspectorRef) => set({ inspectorRef }),
  setHighlightedPathId: (highlightedPathId) => set({ highlightedPathId }),
  setSelectedGraphObjectId: (selectedGraphObjectId) => set({ selectedGraphObjectId }),
  setNewRiskNotification: (value) => set((state) => {
    if (!value) return { newRiskNotification: null };
    const pending = state.newRiskNotification?.pendingUpdates
      ?? (state.newRiskNotification ? [state.newRiskNotification] : []);
    const updates = [...pending.filter((item) => item.companyId !== value.companyId || item.eventId !== value.eventId),
      { companyId: value.companyId, ...(value.eventId ? { eventId: value.eventId } : {}) }];
    return { newRiskNotification: { ...value, dismissed:false, requiresReconciliation: state.newRiskNotification?.requiresReconciliation || updates.length > 100, pendingUpdates: updates.slice(-100) } };
  }),
  clearSelection: () => set({ inspectorRef: null, highlightedPathId: null, selectedGraphObjectId: null }),
}));
