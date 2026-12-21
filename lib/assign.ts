import type { Agent, Request, UnassignedReason } from "./types";

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function compareRequests(left: Request, right: Request): number {
  const priorityOrder = left.priority - right.priority;
  if (priorityOrder !== 0) return priorityOrder;

  const leftTime = Date.parse(left.createdAt);
  const rightTime = Date.parse(right.createdAt);
  const createdAtOrder =
    Number.isNaN(leftTime) || Number.isNaN(rightTime)
      ? compareText(left.createdAt, right.createdAt)
      : leftTime - rightTime;

  return createdAtOrder || compareText(left.id, right.id);
}

function getRemainingCapacity(agents: Agent[], requests: Request[]) {
  const remainingCapacity = new Map(
    agents.map((agent) => [agent.id, agent.capacity]),
  );

  // Existing work uses capacity before any new requests are assigned.
  for (const request of requests) {
    if (request.agentId === null) continue;

    const currentCapacity = remainingCapacity.get(request.agentId);
    if (currentCapacity !== undefined) {
      remainingCapacity.set(
        request.agentId,
        currentCapacity - request.effortPoints,
      );
    }
  }

  return remainingCapacity;
}

function findBestAgent(
  agents: Agent[],
  remainingCapacity: Map<string, number>,
  effortPoints: number,
): Agent | undefined {
  let bestAgent: Agent | undefined;
  let bestRemainingCapacity = -1;

  for (const agent of agents) {
    const capacity = remainingCapacity.get(agent.id) ?? 0;
    if (capacity < effortPoints) continue;

    const hasMoreCapacity = capacity > bestRemainingCapacity;
    const hasLowerIdOnTie =
      capacity === bestRemainingCapacity &&
      bestAgent !== undefined &&
      compareText(agent.id, bestAgent.id) < 0;

    if (bestAgent === undefined || hasMoreCapacity || hasLowerIdOnTie) {
      bestAgent = agent;
      bestRemainingCapacity = capacity;
    }
  }

  return bestAgent;
}

function getUnassignedReason(agentsWithSkill: Agent[]): UnassignedReason {
  return agentsWithSkill.length === 0 ? "no_matching_skill" : "no_capacity";
}

export function assign(agents: Agent[], requests: Request[]): Request[] {
  const remainingCapacity = getRemainingCapacity(agents, requests);

  // Work on copies so the caller's requests stay unchanged.
  const updatedRequests = requests.map((request) => ({ ...request }));

  // Keep each request's original position so the returned list stays in input order.
  const pendingRequests: { request: Request; originalIndex: number }[] = [];
  requests.forEach((request, originalIndex) => {
    if (request.agentId === null) {
      pendingRequests.push({ request, originalIndex });
    }
  });
  pendingRequests.sort((left, right) =>
    compareRequests(left.request, right.request),
  );

  for (const { request, originalIndex } of pendingRequests) {
    const agentsWithSkill = agents.filter((agent) =>
      agent.skills.includes(request.skill),
    );
    const selectedAgent = findBestAgent(
      agentsWithSkill,
      remainingCapacity,
      request.effortPoints,
    );

    if (selectedAgent === undefined) {
      updatedRequests[originalIndex].unassignedReason =
        getUnassignedReason(agentsWithSkill);
      continue;
    }

    updatedRequests[originalIndex].agentId = selectedAgent.id;
    updatedRequests[originalIndex].unassignedReason = null;
    remainingCapacity.set(
      selectedAgent.id,
      (remainingCapacity.get(selectedAgent.id) ?? 0) - request.effortPoints,
    );
  }

  return updatedRequests;
}