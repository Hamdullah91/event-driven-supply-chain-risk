import type { QueryClient } from "@tanstack/react-query";
import type { RiskStreamMessage } from "../domain/types";

export type RiskUpdateIdentity = {
  companyId: string;
  eventId?: string;
};

function riskUpdateQueryPrefixes(update: RiskUpdateIdentity): readonly (readonly string[])[] {
  const prefixes: Array<readonly string[]> = [
    ["company-risk", update.companyId],
    ["company-exposure", update.companyId],
    ["company-blast-radius", update.companyId],
    ["risk-history", update.companyId],
    ["risk-ranking"],
  ];

  if (update.eventId) {
    prefixes.push(
      ["event", update.eventId],
      ["event-blast-radius", update.eventId],
      ["events"],
      ["geography"],
    );
  }

  return prefixes;
}

export async function invalidateForRiskUpdate(
  queryClient: QueryClient,
  message: Extract<RiskStreamMessage, { type: "risk.updated" }>,
): Promise<void> {
  await Promise.all(
    riskUpdateQueryPrefixes(message).map((queryKey) => queryClient.invalidateQueries({ queryKey, refetchType: "none" })),
  );
}

export async function refetchForRiskUpdate(queryClient: QueryClient, update: RiskUpdateIdentity & { pendingUpdates?: RiskUpdateIdentity[] }): Promise<void> {
  const prefixes = new Map<string, readonly string[]>();
  for (const item of update.pendingUpdates ?? [update]) {
    for (const key of riskUpdateQueryPrefixes(item)) prefixes.set(JSON.stringify(key), key);
  }
  await Promise.all(
    [...prefixes.values()].map((queryKey) => queryClient.refetchQueries({ queryKey, type: "active" }, {throwOnError:true})),
  );
}

const riskFamilies = new Set(["company-risk","company-exposure","company-blast-radius","risk-history","risk-ranking","event","event-blast-radius","events","geography"]);
const riskFamily = (query:{queryKey:readonly unknown[]})=>typeof query.queryKey[0]==="string"&&riskFamilies.has(query.queryKey[0]);
export function invalidateAfterDeliveryGap(client:QueryClient){
  return client.invalidateQueries({predicate:riskFamily,refetchType:"none"});
}
export function reconcileDeliveryGap(client:QueryClient){
  return client.refetchQueries({predicate:riskFamily,type:"active"},{throwOnError:true});
}
