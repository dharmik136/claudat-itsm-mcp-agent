// TypeScript model for the mock ITSM domain. Vendor-neutral, modelled on
// ServiceNow's out-of-the-box incident conventions (impact/urgency → computed
// priority; numeric state; journaled work notes). Pure types — zero deps.

/** Impact = business loss / blast radius. OOB scale: 1 High, 2 Medium, 3 Low. */
export type Impact = 1 | 2 | 3;

/** Urgency = how fast the business needs resolution. 1 High, 2 Medium, 3 Low. */
export type Urgency = 1 | 2 | 3;

/**
 * Priority is normally COMPUTED from impact + urgency (read-only in ServiceNow).
 * 1 Critical, 2 High, 3 Moderate, 4 Low, 5 Planning.
 */
export type Priority = 1 | 2 | 3 | 4 | 5;

/** Numeric incident state, OOB baseline. */
export type IncidentState =
  | 1 // New
  | 2 // In Progress
  | 3 // On Hold
  | 6 // Resolved
  | 7 // Closed
  | 8; // Canceled

export const INCIDENT_STATE_LABEL: Record<IncidentState, string> = {
  1: 'New',
  2: 'In Progress',
  3: 'On Hold',
  6: 'Resolved',
  7: 'Closed',
  8: 'Canceled',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  1: 'Critical',
  2: 'High',
  3: 'Moderate',
  4: 'Low',
  5: 'Planning',
};

export const IMPACT_LABEL: Record<Impact, string> = { 1: 'High', 2: 'Medium', 3: 'Low' };
export const URGENCY_LABEL: Record<Urgency, string> = { 1: 'High', 2: 'Medium', 3: 'Low' };

/** Standard OOB 3×3 priority matrix: matrix[impact][urgency] → priority. */
export const PRIORITY_MATRIX: Record<Impact, Record<Urgency, Priority>> = {
  1: { 1: 1, 2: 2, 3: 3 },
  2: { 1: 2, 2: 3, 3: 4 },
  3: { 1: 3, 2: 4, 3: 5 },
};

export function computePriority(impact: Impact, urgency: Urgency): Priority {
  return PRIORITY_MATRIX[impact][urgency];
}

export type IncidentCategory =
  | 'infrastructure'
  | 'application'
  | 'database'
  | 'network'
  | 'security';

/** A single journal entry on the incident activity stream (work notes). */
export interface WorkNote {
  /** ISO 8601 timestamp, e.g. '2026-06-15T09:42:00Z'. */
  created_on: string;
  /** Display name of the engineer / system that wrote the note. */
  created_by: string;
  /** Free-text note body. */
  value: string;
}

export interface Incident {
  /** 'INC' + 7 digits, e.g. 'INC0010001'. */
  number: string;
  short_description: string;
  description: string;
  priority: Priority;
  urgency: Urgency;
  impact: Impact;
  category: IncidentCategory;
  subcategory: string;
  /** Display name of the owning group, e.g. 'Platform SRE'. */
  assignment_group: string;
  state: IncidentState;
  /** Configuration item reference (free text in this mock). */
  cmdb_ci: string;
  /** Activity-stream work notes, newest last. */
  work_notes: WorkNote[];
}

/** A runbook / knowledge-base entry that maps symptoms to remediation steps. */
export interface RunbookEntry {
  /** e.g. 'KB0001001'. */
  id: string;
  title: string;
  /** Symptom phrases & keywords used to match an incident to this runbook. */
  applies_to: string[];
  /** Ordered remediation steps. */
  steps: string[];
}
