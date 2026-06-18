// CLI entry point. Wires the MCP server (mock ITSM) to the Claude agent and runs
// one task — triage, RCA, runbook-suggest, a free-form agent task, or a no-LLM
// tool/incident dump for verifying the MCP plumbing without an API key.
//
//   npm run tools                       # list MCP tools + a direct call (no API key)
//   npm run list                        # list incidents (no API key)
//   npm start -- triage  INC0010005     # the agent triages an incident
//   npm start -- rca     INC0010007     # the agent drafts a root-cause analysis
//   npm start -- runbook INC0010003     # the agent suggests a runbook
//   npm start -- agent "Which open incidents are P1, and why?"

import 'dotenv/config';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { DEFAULT_MODEL, runAgent } from './agent/agent.js';
import { connectItsmMcp } from './agent/mcp-bridge.js';
import { PROMPTS } from './agent/prompts.js';

const GENERAL_SYSTEM =
  'You are an AIOps assistant working incidents in an ITSM system via the available tools. ' +
  'Ground every statement in what the tools return; never invent facts. Be concise and lead with the answer.';

function usage(): void {
  process.stdout.write(
    [
      'claudat-itsm-mcp-agent — a Claude agent over a mock ServiceNow (via MCP)',
      '',
      'Usage:',
      '  npm run tools                     List the MCP tools + a direct tool call (no API key)',
      '  npm run list                      List the seeded incidents (no API key)',
      '  npm start -- triage  <INC>        Agent: triage an incident',
      '  npm start -- rca     <INC>        Agent: draft a root-cause analysis',
      '  npm start -- runbook <INC>        Agent: suggest the matching runbook',
      '  npm start -- agent "<task>"       Agent: free-form task over the ITSM tools',
      '',
      'The agent commands need ANTHROPIC_API_KEY (copy .env.example to .env).',
      `Default model: ${DEFAULT_MODEL} (override with ANTHROPIC_MODEL).`,
      '',
      'Seeded incidents: INC0010001..INC0010007.',
    ].join('\n') + '\n',
  );
}

function textOf(content: unknown): string {
  return ((content ?? []) as Array<{ type: string; text?: string }>)
    .filter((c) => c.type === 'text')
    .map((c) => c.text ?? '')
    .join('\n');
}

function truncate(s: string, n = 320): string {
  const oneLine = s.replace(/\s+/g, ' ').trim();
  return oneLine.length > n ? `${oneLine.slice(0, n)}…` : oneLine;
}

async function runWithTrace(mcp: Client, system: string, task: string): Promise<void> {
  if (!process.env.ANTHROPIC_API_KEY) {
    process.stderr.write(
      'ANTHROPIC_API_KEY is not set. Copy .env.example to .env and add your key ' +
        '(https://console.anthropic.com/), then re-run.\n',
    );
    process.exitCode = 1;
    return;
  }

  process.stdout.write(`\n▶ ${task}\n  model: ${DEFAULT_MODEL}\n\n`);
  const answer = await runAgent({
    mcp,
    system,
    task,
    onStep: (e) => {
      if (e.type === 'tool_call') {
        process.stdout.write(`  → ${e.name}(${truncate(JSON.stringify(e.input), 160)})\n`);
      } else if (e.type === 'tool_result') {
        process.stdout.write(`  ← ${e.isError ? 'ERROR ' : ''}${truncate(e.content)}\n`);
      }
    },
  });
  process.stdout.write(`\n─── Agent answer ───\n${answer}\n`);
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    usage();
    return;
  }

  const mcp = await connectItsmMcp();
  try {
    switch (cmd) {
      case 'tools': {
        const { tools } = await mcp.listTools();
        process.stdout.write('MCP tools exposed by the mock-itsm server:\n\n');
        for (const t of tools) process.stdout.write(`  ${t.name} — ${t.description ?? ''}\n`);
        process.stdout.write('\nDirect call (no LLM) → get_incident(INC0010005):\n\n');
        const r = await mcp.callTool({ name: 'get_incident', arguments: { number: 'INC0010005' } });
        process.stdout.write(textOf(r.content) + '\n');
        return;
      }
      case 'list': {
        const r = await mcp.callTool({ name: 'list_incidents', arguments: {} });
        process.stdout.write(textOf(r.content) + '\n');
        return;
      }
      case 'triage':
      case 'rca':
      case 'runbook': {
        const number = rest[0];
        if (!number) {
          process.stderr.write(`Usage: npm start -- ${cmd} <INCIDENT_NUMBER>  (e.g. INC0010005)\n`);
          process.exitCode = 1;
          return;
        }
        const verb = cmd === 'rca' ? 'Draft a root-cause analysis for' : cmd === 'runbook' ? 'Suggest a runbook for' : 'Triage';
        await runWithTrace(mcp, PROMPTS[cmd], `${verb} incident ${number.toUpperCase()}.`);
        return;
      }
      case 'agent': {
        const task = rest.join(' ').trim();
        if (!task) {
          process.stderr.write('Usage: npm start -- agent "<free-form task>"\n');
          process.exitCode = 1;
          return;
        }
        await runWithTrace(mcp, GENERAL_SYSTEM, task);
        return;
      }
      default:
        process.stderr.write(`Unknown command: ${cmd}\n\n`);
        usage();
        process.exitCode = 1;
    }
  } finally {
    await mcp.close();
  }
}

main().catch((err) => {
  process.stderr.write(`\nError: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
