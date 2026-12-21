"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type {
  Agent,
  Priority,
  Request as QueueRequest,
  Skill,
  UnassignedReason,
} from "../lib/types";

type AgentWithRemainingCapacity = Agent & { remainingCapacity: number };
type PriorityFilter = "all" | Priority;
type AssignmentFilter = "all" | "assigned" | "unassigned";

interface AssignmentResult {
  assignedCount: number;
  unassigned: { id: string; reason: UnassignedReason }[];
}

async function readApiResponse<T>(response: Response): Promise<T> {
  const body: unknown = await response.json();

  if (!response.ok) {
    const message =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : "The request could not be completed.";

    throw new Error(message);
  }

  return body as T;
}

async function fetchQueue() {
  const [requestsResponse, agentsResponse] = await Promise.all([
    fetch("/api/requests"),
    fetch("/api/agents"),
  ]);

  const [requests, agents] = await Promise.all([
    readApiResponse<QueueRequest[]>(requestsResponse),
    readApiResponse<AgentWithRemainingCapacity[]>(agentsResponse),
  ]);

  return { requests, agents };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function priorityLabel(priority: Priority): string {
  if (priority === 1) return "1 (High)";
  if (priority === 2) return "2 (Medium)";
  return "3 (Low)";
}

function unassignedLabel(reason: UnassignedReason | null): string {
  if (reason === "no_matching_skill") return "No agent has this skill";
  if (reason === "no_capacity") return "No agent has enough capacity";
  return "Not run yet";
}

export default function Home() {
  const [requests, setRequests] = useState<QueueRequest[]>([]);
  const [agents, setAgents] = useState<AgentWithRemainingCapacity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [assignmentFilter, setAssignmentFilter] =
    useState<AssignmentFilter>("all");
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>(2);
  const [skill, setSkill] = useState<Skill>("api");
  const [effortPoints, setEffortPoints] = useState(1);

  useEffect(() => {
    let isMounted = true;

    async function loadQueue() {
      try {
        const queue = await fetchQueue();
        if (isMounted) {
          setRequests(queue.requests);
          setAgents(queue.agents);
        }
      } catch (error) {
        if (isMounted) setErrorMessage(getErrorMessage(error));
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadQueue();
    return () => {
      isMounted = false;
    };
  }, []);

  const visibleRequests = requests.filter((request) => {
    const matchesPriority =
      priorityFilter === "all" || request.priority === priorityFilter;
    const matchesAssignment =
      assignmentFilter === "all" ||
      (assignmentFilter === "assigned" && request.agentId !== null) ||
      (assignmentFilter === "unassigned" && request.agentId === null);

    return matchesPriority && matchesAssignment;
  });

  async function updateQueue() {
    const queue = await fetchQueue();
    setRequests(queue.requests);
    setAgents(queue.agents);
  }

  async function handleCreateRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsWorking(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, priority, skill, effortPoints }),
      });

      await readApiResponse<QueueRequest>(response);
      await updateQueue();
      setTitle("");
      setSuccessMessage("Request added to the queue.");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsWorking(false);
    }
  }

  async function handleRunAssignment() {
    setIsWorking(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const response = await fetch("/api/assign", { method: "POST" });
      const result = await readApiResponse<AssignmentResult>(response);
      await updateQueue();

      const unassignedSummary = result.unassigned
        .map(({ id, reason }) => `${id}: ${unassignedLabel(reason)}`)
        .join("; ");
      const remainingMessage = unassignedSummary
        ? ` Still unassigned: ${unassignedSummary}.`
        : " All requests are assigned.";

      setSuccessMessage(
        `Assignment finished: ${result.assignedCount} assigned.${remainingMessage}`,
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <main className="queue-page">
      <header className="page-header">
        <h1>Ops Queue</h1>
        <p>Review requests and assign work to the team.</p>
      </header>

      <section className="section" aria-labelledby="new-request-heading">
        <h2 id="new-request-heading">Add a request</h2>
        <form className="request-form" onSubmit={handleCreateRequest}>
          <label className="title-field">
            Title
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              minLength={3}
              maxLength={120}
              required
              placeholder="What needs to be done?"
            />
          </label>

          <label>
            Priority
            <select
              value={priority}
              onChange={(event) =>
                setPriority(Number(event.target.value) as Priority)
              }
            >
              <option value={1}>1 (High)</option>
              <option value={2}>2 (Medium)</option>
              <option value={3}>3 (Low)</option>
            </select>
          </label>

          <label>
            Skill
            <select
              value={skill}
              onChange={(event) => setSkill(event.target.value as Skill)}
            >
              <option value="api">API</option>
              <option value="ui">UI</option>
              <option value="data">Data</option>
              <option value="security">Security</option>
            </select>
          </label>

          <label>
            Effort
            <select
              value={effortPoints}
              onChange={(event) => setEffortPoints(Number(event.target.value))}
            >
              {[1, 2, 3, 4, 5].map((points) => (
                <option key={points} value={points}>
                  {points} {points === 1 ? "point" : "points"}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" disabled={isLoading || isWorking}>
            Add request
          </button>
        </form>
      </section>

      <section className="section" aria-labelledby="queue-heading">
        <div className="queue-heading-row">
          <div>
            <h2 id="queue-heading">Requests</h2>
            <p>{requests.length} total</p>
          </div>
          <button
            type="button"
            onClick={handleRunAssignment}
            disabled={isLoading || isWorking}
          >
            {isWorking ? "Working…" : "Run assignment"}
          </button>
        </div>

        <div className="filters">
          <label>
            Priority
            <select
              value={priorityFilter}
              onChange={(event) =>
                setPriorityFilter(
                  event.target.value === "all"
                    ? "all"
                    : (Number(event.target.value) as Priority),
                )
              }
            >
              <option value="all">All</option>
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={3}>3</option>
            </select>
          </label>
          <label>
            Assignment
            <select
              value={assignmentFilter}
              onChange={(event) =>
                setAssignmentFilter(event.target.value as AssignmentFilter)
              }
            >
              <option value="all">All</option>
              <option value="assigned">Assigned</option>
              <option value="unassigned">Unassigned</option>
            </select>
          </label>
        </div>

        {isLoading && <p role="status">Loading requests…</p>}
        {errorMessage && (
          <p className="message error-message" role="alert">
            {errorMessage}
          </p>
        )}
        {successMessage && (
          <p className="message success-message" role="status">
            {successMessage}
          </p>
        )}

        {!isLoading && visibleRequests.length === 0 && (
          <p className="empty-message">No requests match these filters.</p>
        )}

        {visibleRequests.length > 0 && (
          <div className="table-wrapper">
            <table className="queue-table">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Title</th>
                  <th scope="col">Priority</th>
                  <th scope="col">Skill</th>
                  <th scope="col">Effort</th>
                  <th scope="col">Assignment</th>
                </tr>
              </thead>
              <tbody>
                {visibleRequests.map((request) => {
                  const assignedAgent = agents.find(
                    (agent) => agent.id === request.agentId,
                  );
                  const assignment = request.agentId
                    ? assignedAgent?.name ?? request.agentId
                    : unassignedLabel(request.unassignedReason);

                  return (
                    <tr key={request.id}>
                      <td>{request.id}</td>
                      <td>{request.title}</td>
                      <td>{priorityLabel(request.priority)}</td>
                      <td>{request.skill.toUpperCase()}</td>
                      <td>
                        {request.effortPoints}{" "}
                        {request.effortPoints === 1 ? "point" : "points"}
                      </td>
                      <td>{assignment}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}