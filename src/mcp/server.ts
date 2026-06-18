// MCP server exposing the mock ITSM as tools — the "ServiceNow over MCP" layer.
// Any MCP client (this repo's agent, Claude Desktop, or Azure AI Foundry once it
// is wrapped in an HTTP endpoint — see docs/azure-foundry.md) can discover and
// call these. Verified against @modelcontextprotocol/sdk v1.29.0.
//
// Run standalone:  npm run mcp     (speaks JSON-RPC over stdio)
//
// stdio rule: stdout is the JSON-RPC channel — NEVER console.log here; use
// console.error (stderr) for diagnostics.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ItsmStore } from '../itsm/store.js';
import { INCIDENT_STATE_LABEL, type IncidentState } from '../itsm/types.js';

const VALID_STATES: IncidentState[] = [1, 2, 3, 6, 7, 8];

/** Build the MCP server with all ITSM tools registered against one store. */
export function buildServer(store = new ItsmStore()): McpServer {
  const server = new McpServer({ name: 'mock-itsm', version: '1.0.0' });

  const text = (s: string) => ({ content: [{ type: 'text' as const, text: s }] });
  const fail = (s: string) => ({ content: [{ type: 'text' as const, text: s }], isError: true });

  server.registerTool(
    'list_incidents',
    {
      title: 'List incidents',
      description: 'List incidents in the ITSM queue (number, priority, state, summary).',
      inputSchema: {
        open_only: z
          .boolean()
          .optional()
          .describe('When true, return only open incidents (not Resolved/Closed/Canceled).'),
      },
    },
    async ({ open_only }) => {
      const list = store.listIncidents(Boolean(open_only));
      if (list.length === 0) return text('No incidents found.');
      return text(list.map(ItsmStore.formatBrief).join('\n'));
    },
  );

  server.registerTool(
    'get_incident',
    {
      title: 'Get incident',
      description: 'Fetch the full record for one incident, including its work-note history.',
      inputSchema: {
        number: z.string().describe('Incident number, e.g. "INC0010005".'),
      },
    },
    async ({ number }) => {
      const incident = store.getIncident(number);
      return incident ? text(ItsmStore.format(incident)) : fail(`Incident ${number} not found.`);
    },
  );

  server.registerTool(
    'search_incidents',
    {
      title: 'Search incidents',
      description: 'Free-text search across incident summary, description, category and CI.',
      inputSchema: {
        query: z.string().describe('Keywords, e.g. "database pool" or "tls certificate".'),
      },
    },
    async ({ query }) => {
      const hits = store.searchIncidents(query);
      if (hits.length === 0) return text(`No incidents match "${query}".`);
      return text(hits.map(ItsmStore.formatBrief).join('\n'));
    },
  );

  server.registerTool(
    'search_runbooks',
    {
      title: 'Search runbooks',
      description:
        'Find runbook / knowledge-base entries whose symptoms match the query, ranked by relevance. Pass the incident symptoms or description.',
      inputSchema: {
        query: z.string().describe('Symptoms or description, e.g. the incident text.'),
      },
    },
    async ({ query }) => {
      const matches = store.searchRunbooks(query);
      if (matches.length === 0) return text(`No runbooks match "${query}".`);
      return text(
        matches
          .map(
            (m) =>
              `${m.runbook.id} — ${m.runbook.title}  (matched: ${m.matched.join(', ') || 'title'})\n` +
              m.runbook.steps.map((s, i) => `  ${i + 1}. ${s}`).join('\n'),
          )
          .join('\n\n'),
      );
    },
  );

  server.registerTool(
    'add_work_note',
    {
      title: 'Add work note',
      description: 'Append a work note (journal entry) to an incident — e.g. a triage summary, RCA draft or recommended runbook.',
      inputSchema: {
        number: z.string().describe('Incident number, e.g. "INC0010005".'),
        note: z.string().describe('The work-note text to append.'),
        author: z
          .string()
          .optional()
          .describe('Who is adding the note (defaults to the agent).'),
      },
    },
    async ({ number, note, author }) => {
      const incident = store.addWorkNote(number, author?.trim() || 'Claudat Agent', note);
      return incident
        ? text(`Work note added to ${incident.number} (now ${incident.work_notes.length} notes).`)
        : fail(`Incident ${number} not found.`);
    },
  );

  server.registerTool(
    'update_incident_state',
    {
      title: 'Update incident state',
      description:
        'Change an incident\'s state. Valid: 1 New, 2 In Progress, 3 On Hold, 6 Resolved, 7 Closed, 8 Canceled.',
      inputSchema: {
        number: z.string().describe('Incident number, e.g. "INC0010005".'),
        state: z
          .number()
          .int()
          .describe('New numeric state: 1, 2, 3, 6, 7 or 8.'),
      },
    },
    async ({ number, state }) => {
      if (!VALID_STATES.includes(state as IncidentState)) {
        return fail(`Invalid state ${state}. Use one of: ${VALID_STATES.join(', ')}.`);
      }
      const incident = store.updateState(number, state as IncidentState);
      return incident
        ? text(`${incident.number} state set to ${state} (${INCIDENT_STATE_LABEL[state as IncidentState]}).`)
        : fail(`Incident ${number} not found.`);
    },
  );

  return server;
}

async function main(): Promise<void> {
  const server = buildServer();
  await server.connect(new StdioServerTransport());
  console.error('mock-itsm MCP server running on stdio');
}

// Run as a stdio server when executed directly (the agent spawns this file).
main().catch((err) => {
  console.error('mock-itsm server fatal error:', err);
  process.exit(1);
});
