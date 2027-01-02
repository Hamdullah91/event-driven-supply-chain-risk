import { afterEach, describe, expect, it } from "vitest";
import { useUiStore } from "./uiStore";

function resetStore() {
  useUiStore.setState({
    inspectorRef: null,
    highlightedPathId: null,
    selectedGraphObjectId: null,
    newRiskNotification: null,
  });
}

afterEach(resetStore);

describe("Phase 3 ephemeral UI state", () => {
  it("does not let a real-time notification hijack active investigation selection", () => {
    useUiStore.getState().setInspectorRef({ kind: "entity", id: "nvidia", entityType: "Company", name: "NVIDIA" });
    useUiStore.getState().setSelectedGraphObjectId("company:nvidia");
    useUiStore.getState().setHighlightedPathId("path:nvidia");

    useUiStore.getState().setNewRiskNotification({ companyId: "amd", eventId: "evt-2", timestamp: "2026-09-25T01:00:00Z" });

    expect(useUiStore.getState().inspectorRef?.id).toBe("nvidia");
    expect(useUiStore.getState().selectedGraphObjectId).toBe("company:nvidia");
    expect(useUiStore.getState().highlightedPathId).toBe("path:nvidia");
    expect(useUiStore.getState().newRiskNotification?.companyId).toBe("amd");
  });

  it("clearSelection clears the visible selection, Inspector, and path together without discarding update state", () => {
    useUiStore.getState().setInspectorRef({ kind: "event", id: "evt-1", entityType: "Event" });
    useUiStore.getState().setSelectedGraphObjectId("evt-1");
    useUiStore.getState().setHighlightedPathId("path-1");
    useUiStore.getState().setNewRiskNotification({ companyId: "nvidia", timestamp: "2026-09-25T01:00:00Z" });

    useUiStore.getState().clearSelection();

    expect(useUiStore.getState().inspectorRef).toBeNull();
    expect(useUiStore.getState().selectedGraphObjectId).toBeNull();
    expect(useUiStore.getState().highlightedPathId).toBeNull();
    expect(useUiStore.getState().newRiskNotification?.companyId).toBe("nvidia");
  });
});

it("retains distinct update scopes until refresh or dismissal", () => {
  const store = useUiStore.getState();
  store.setNewRiskNotification({ companyId: "nvidia", eventId: "evt-1", timestamp: "1" });
  store.setNewRiskNotification({ companyId: "tsmc", eventId: "evt-1", timestamp: "2" });
  store.setNewRiskNotification({ companyId: "nvidia", eventId: "evt-1", timestamp: "3" });
  expect(useUiStore.getState().newRiskNotification?.pendingUpdates).toEqual([
    { companyId: "tsmc", eventId: "evt-1" }, { companyId: "nvidia", eventId: "evt-1" },
  ]);
  store.setNewRiskNotification(null);
  expect(useUiStore.getState().newRiskNotification).toBeNull();
});

it("bounds pending update identities and preserves the need for reconciliation",()=>{
  for(let i=0;i<105;i++)useUiStore.getState().setNewRiskNotification({companyId:"c"+i,eventId:"e",timestamp:String(i)});
  expect(useUiStore.getState().newRiskNotification?.pendingUpdates).toHaveLength(100);
  expect(useUiStore.getState().newRiskNotification?.requiresReconciliation).toBe(true);
  useUiStore.getState().setNewRiskNotification({companyId:"c104",eventId:"e",timestamp:"106"});
  expect(useUiStore.getState().newRiskNotification?.pendingUpdates).toHaveLength(100);
  expect(useUiStore.getState().newRiskNotification?.requiresReconciliation).toBe(true);
});

it("stores investigation context and brief drafts independently keyed by event ID", () => {
  const store = useUiStore.getState();
  store.setInvestigation({ eventId: "evt-1", companyId: "nvidia", maxHops: 2 });
  store.setBriefDraft("evt-1", {
    sourceChecked: "Checked Reuters",
    unknowns: "Missing contract weight",
    conclusion: "Verify",
    nextCheck: "Supply manager",
  });
  expect(useUiStore.getState().investigation).toEqual({
    eventId: "evt-1",
    companyId: "nvidia",
    maxHops: 2,
  });
  expect(useUiStore.getState().briefDrafts?.["evt-1"]?.conclusion).toBe("Verify");
  store.clearBriefDraft("evt-1");
  expect(useUiStore.getState().briefDrafts?.["evt-1"]).toBeUndefined();
});
