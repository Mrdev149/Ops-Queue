export type Skill = "api" | "ui" | "data" | "security";

export type Priority = 1 | 2 | 3;

export type UnassignedReason = "no_matching_skill" | "no_capacity";

export interface Agent {
  id: string;
  name: string;
  skills: Skill[];
  capacity: number;
}

export interface Request {
  id: string;
  title: string;
  priority: Priority;
  createdAt: string;
  skill: Skill;
  effortPoints: number;
  agentId: string | null;
  unassignedReason: UnassignedReason | null;
}

export type NewRequestInput = Pick<
  Request,
  "title" | "priority" | "skill" | "effortPoints"
>;