import type { NewRequestInput, Priority, Skill } from "./types";

const allowedFields: string[] = [
  "title",
  "priority",
  "skill",
  "effortPoints",
];

function isPriority(value: unknown): value is Priority {
  return value === 1 || value === 2 || value === 3;
}

function isSkill(value: unknown): value is Skill {
  return (
    value === "api" ||
    value === "ui" ||
    value === "data" ||
    value === "security"
  );
}

function isEffortPoints(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 5
  );
}

export type RequestValidationResult =
  | { valid: true; value: NewRequestInput }
  | { valid: false; errors: Record<string, string> };

export function validateRequestBody(body: unknown): RequestValidationResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return {
      valid: false,
      errors: { body: "Request body must be a JSON object." },
    };
  }

  const data = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  // Reject extra fields so callers can only create the fields in this input type.
  for (const field of Object.keys(data)) {
    if (!allowedFields.includes(field)) {
      errors[field] = "This field is not allowed.";
    }
  }

  let title: string | undefined;
  if (typeof data.title !== "string") {
    errors.title = "Title must be a string.";
  } else {
    title = data.title.trim();
    if (title.length < 3 || title.length > 120) {
      errors.title = "Title must be between 3 and 120 characters ";
    }
  }

  let priority: Priority | undefined;
  if (isPriority(data.priority)) {
    priority = data.priority;
  } else {
    errors.priority = "Priority must be the integer 1, 2, or 3.";
  }

  let skill: Skill | undefined;
  if (isSkill(data.skill)) {
    skill = data.skill;
  } else {
    errors.skill = "Skill must be api, ui, data, or security.";
  }

  let effortPoints: number | undefined;
  if (isEffortPoints(data.effortPoints)) {
    effortPoints = data.effortPoints;
  } else {
    errors.effortPoints = "Effort points must be an integer from 1 to 5.";
  }

  if (
    Object.keys(errors).length > 0 ||
    title === undefined ||
    priority === undefined ||
    skill === undefined ||
    effortPoints === undefined
  ) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      title,
      priority,
      skill,
      effortPoints,
    },
  };
}