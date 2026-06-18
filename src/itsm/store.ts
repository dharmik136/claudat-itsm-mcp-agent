// In-memory mock ITSM "backend" — the stand-in for ServiceNow/Jira. It holds the
// seed incidents + runbook KB and exposes plain methods; the MCP server (src/mcp/
// server.ts) wraps these as tools. Swap this class for a real ServiceNow Table API
// client and the agent code above it does not change — that's the whole point.

import { INCIDENTS, RUNBOOKS } from './data.js';
import {
  INCIDENT_STATE_LABEL,
  PRIORITY_LABEL,
  type Incident,
  type IncidentState,
  type RunbookEntry,
  type WorkNote,
} from './types.js';

export interface RunbookMatch {
  runbook: RunbookEntry;
  score: number;
  matched: string[];
}

export class ItsmStore {
  private readonly incidents: Map<string, Incident>;
  private readonly runbooks: RunbookEntry[];

  constructor() {
    // Deep-ish copy so a run's mutations (work notes, state) don't leak into the
    // module-level seed arrays.
    this.incidents = new Map(
      INCIDENTS.map((i) => [i.number, { ...i, work_notes: [...i.work_notes] }]),
    );
    this.runbooks = RUNBOOKS;
  }

  /** Open incidents = anything not Resolved/Closed/Canceled. */
  listIncidents(openOnly = false): Incident[] {
    const all = [...this.incidents.values()];
    return openOnly ? all.filter((i) => i.state < 6) : all;
  }

  getIncident(number: string): Incident | undefined {
    return this.incidents.get(number.trim().toUpperCase());
  }

  searchIncidents(query: string): Incident[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return this.listIncidents().filter((i) =>
      `${i.number} ${i.short_description} ${i.description} ${i.category} ${i.subcategory} ${i.cmdb_ci}`
        .toLowerCase()
        .includes(q),
    );
  }

  /** Rank runbooks by how many of their symptom phrases appear in the query. */
  searchRunbooks(query: string, limit = 3): RunbookMatch[] {
    const q = query.toLowerCase();
    return this.runbooks
      .map((runbook) => {
        const matched = runbook.applies_to.filter((phrase) => q.includes(phrase.toLowerCase()));
        // Title-word overlap is a weak secondary signal.
        const titleHits = runbook.title
          .toLowerCase()
          .split(/[^a-z]+/)
          .filter((w) => w.length > 3 && q.includes(w));
        return { runbook, matched, score: matched.length * 2 + titleHits.length };
      })
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  addWorkNote(number: string, author: string, value: string): Incident | undefined {
    const incident = this.getIncident(number);
    if (!incident) return undefined;
    const note: WorkNote = {
      // Deterministic-ish: seed timestamps are fixed; new notes are stamped 'now'.
      created_on: new Date().toISOString(),
      created_by: author,
      value,
    };
    incident.work_notes.push(note);
    return incident;
  }

  updateState(number: string, state: IncidentState): Incident | undefined {
    const incident = this.getIncident(number);
    if (!incident) return undefined;
    incident.state = state;
    return incident;
  }

  // --- formatting helpers (human/LLM-readable text) -----------------------

  static format(incident: Incident): string {
    const notes = incident.work_notes
      .map((n) => `    - [${n.created_on}] ${n.created_by}: ${n.value}`)
      .join('\n');
    return [
      `${incident.number} — ${incident.short_description}`,
      `  priority: P${incident.priority} (${PRIORITY_LABEL[incident.priority]})  |  impact: ${incident.impact}  urgency: ${incident.urgency}`,
      `  state: ${incident.state} (${INCIDENT_STATE_LABEL[incident.state]})  |  category: ${incident.category} / ${incident.subcategory}`,
      `  assignment_group: ${incident.assignment_group}  |  cmdb_ci: ${incident.cmdb_ci}`,
      `  description: ${incident.description}`,
      `  work_notes:\n${notes || '    (none)'}`,
    ].join('\n');
  }

  static formatBrief(incident: Incident): string {
    return `${incident.number}  P${incident.priority}  ${INCIDENT_STATE_LABEL[incident.state]}  — ${incident.short_description}`;
  }
}
