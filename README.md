# ITSM agent: Claude and MCP against a mock ServiceNow

<p>
<picture>
<source media="(max-width: 600px)" srcset=".github/assets/banner-itsm-phone.svg">
<img src=".github/assets/banner-itsm.svg" width="100%" alt="ITSM agent. Claude works incidents over the Model Context Protocol against a mock ServiceNow, using tools such as get_incident, search_runbooks and add_work_note.">
</picture>
</p>

A small demo you can run: a Claude agent reads an IT incident and, depending on the command, judges how serious it is, drafts a root-cause analysis or looks up the matching fix-it procedure, then writes its findings back.

It reaches the incidents only through the [Model Context Protocol](https://modelcontextprotocol.io) (MCP), and the loop that drives Claude is written out in full, with no agent framework, so you can read every step.

Three words used below: **ITSM** is the software IT teams use to track problems (ServiceNow is one). A **runbook** is a written fix-it procedure. An **RCA** is a root-cause analysis.

## Try it without a key

Needs a current Node.js (tried on 22 and 26).

```bash
git clone https://github.com/dharmik136/claudat-itsm-mcp-agent.git
cd claudat-itsm-mcp-agent
npm install
npm run list       # the seeded incidents
npm run tools      # start the MCP server, list its tools, call one directly
```

`npm run list` shows the queue:

```text
INC0010001  P2  In Progress  — High CPU utilization on order-service host (sustained >90%)
INC0010002  P2  In Progress  — Memory pressure / OOM kills on payments worker pods
INC0010003  P3  Resolved  — Disk space critically low on logging volume (/var/log at 96%)
INC0010004  P3  Resolved  — Failed production deployment of web-frontend v3.8.0 — rolled back
INC0010005  P1  In Progress  — Database connection pool exhausted — checkout requests timing out
INC0010006  P2  New  — TLS certificate for api.example-corp.internal expires in 48 hours
INC0010007  P1  In Progress  — Spike in 5xx errors and p95 latency on public API gateway
```

## Run the agent

Needs an [Anthropic API key](https://platform.claude.com/); calls are billed to it.

```bash
cp .env.example .env                  # then set ANTHROPIC_API_KEY
npm start -- triage  INC0010005       # the database pool incident
npm start -- rca     INC0010007       # the spike in 5xx errors
npm start -- runbook INC0010006       # the certificate about to expire
npm start -- agent "Which open incidents are P1, and why?"
```

The default model is `claude-haiku-4-5`. The `triage`, `rca` and `runbook` tasks are told to finish by adding a work note; the free-form `agent` command is not. Notes are kept in memory, so they are gone when the command ends.

## One triage, step by step

<p align="center">
<picture>
<source media="(max-width: 600px)" srcset=".github/assets/itsm-sequence-phone.svg">
<img src=".github/assets/itsm-sequence.svg" width="100%" alt="The order of messages in one triage: the command line starts the agent loop, the loop asks Claude, Claude picks a tool, the loop calls it through the MCP server, the result goes back to Claude, and this repeats until Claude answers.">
</picture>
</p>

The order comes from running the agent loop against a scripted stand-in for the model. It shows how the parts talk to each other, not what Claude would decide.

## The six tools

| Tool | What it does |
| --- | --- |
| `list_incidents` | Lists the queue: number, priority, state, summary |
| `get_incident` | One incident in full, with its work notes |
| `search_incidents` | Finds incidents whose number, summary, description, category or affected system contains your phrase; work notes are not searched |
| `search_runbooks` | Ranks runbooks by how well their symptoms match |
| `add_work_note` | Adds a note to an incident |
| `update_incident_state` | Sets the state: New, In Progress, On Hold, Resolved, Closed or Canceled |

Another MCP client that can start a local server can use these too:

```bash
npm --silent --prefix /ABSOLUTE/PATH/claudat-itsm-mcp-agent run mcp
```

## What it does not do

- It has not been connected to a real ServiceNow or Jira. The data is a mock with 7 incidents and 8 runbooks. To connect a real one you would swap [`src/itsm/store.ts`](src/itsm/store.ts) for a client of that system and make the server's calls to it asynchronous.
- It runs every tool call straight away, without asking you first. In real use, have a person approve the two tools that write: `add_work_note` and `update_incident_state`.
- The server speaks only over stdin and stdout. Using it from Microsoft's Foundry Agent Service would first need an HTTP endpoint, which is not included; [docs/azure-foundry.md](docs/azure-foundry.md) holds notes from mid-2026 on that route.
- The model can be wrong. Treat what it writes as a draft.

## Where to look

| File | What is in it |
| --- | --- |
| [`src/agent/agent.ts`](src/agent/agent.ts) | The loop: ask Claude, run the tools it picks, send the results back |
| [`src/agent/mcp-bridge.ts`](src/agent/mcp-bridge.ts) | Starts the server and turns its tools into Claude tools |
| [`src/mcp/server.ts`](src/mcp/server.ts) | The MCP server and its six tools |
| [`src/itsm/`](src/itsm/) | The mock ServiceNow: data model, incidents, runbooks |
| [`docs/architecture.md`](docs/architecture.md) | The design, and how it maps to production |

## Licence

[MIT](LICENSE). Made by Dharmik Shingala by directing AI coding agents.
