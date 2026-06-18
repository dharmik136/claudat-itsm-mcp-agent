# Claude + MCP → mock ServiceNow: an agentic ITSM demo

A small, **runnable** demo of the pattern behind "agentic ITSM": a Claude agent
that **triages incidents, drafts root-cause analyses, and suggests runbooks**
against a mock ServiceNow — talking to it over the **Model Context Protocol
(MCP)**. The same MCP server plugs into **Azure AI Foundry Agent Service**
unchanged ([docs/azure-foundry.md](docs/azure-foundry.md)).

It's deliberately transparent: a **manual tool-use loop** (no agent framework
hiding the mechanics) over a **real MCP client/server** pair, so you can read
exactly how the LLM, the protocol, and the ITSM system fit together — and swap
the mock for a real ServiceNow without touching the agent.

Built first-hand for [Claudat](https://claudat.com) — a vendor-neutral resource on
AI orchestration for IT operations.

> **Honest scope.** The "ServiceNow" here is an in-memory mock with seeded
> incidents — no Azure or ServiceNow account needed to run it. The point is the
> *wiring* (LLM ⇄ MCP ⇄ ITSM), which is identical against the real systems. The
> LLM can be wrong; in production you gate writes behind human review (see below).

---

## How it fits together

```
  CLI ──► Agent loop (Claude Messages API, manual tool-use)
            │  tools = MCP tools, mapped 1:1 (MCP inputSchema IS JSON Schema)
            ▼
        MCP client ───stdio (JSON-RPC)───► MCP server ("mock-itsm")
                                              │  6 tools
                                              ▼
                                        ItsmStore  (in-memory mock ServiceNow:
                                        7 incidents + 8-entry runbook KB)
```

Swap `ItsmStore` for a ServiceNow **Table API** client (or Jira) and the agent
code above it does not change — that is the entire value of putting MCP in the
middle. Point Azure AI Foundry at the same MCP server (over HTTP) and you get the
Microsoft-stack variant for free.

---

## Quickstart

Requires **Node 20+** and an [Anthropic API key](https://console.anthropic.com/)
(a full run costs a fraction of a cent on the default model).

```bash
git clone <this-repo> && cd claudat-itsm-mcp-agent
npm install
cp .env.example .env        # then put your key in ANTHROPIC_API_KEY

# No API key needed — prove the MCP plumbing works:
npm run tools               # spawns the MCP server, lists its tools, makes a direct call
npm run list                # list the seeded incidents

# The agent (needs ANTHROPIC_API_KEY):
npm start -- triage  INC0010005     # triage the DB-pool-exhaustion incident
npm start -- rca     INC0010007     # draft an RCA for the 5xx/latency spike
npm start -- runbook INC0010003     # suggest the runbook for the disk-full incident
npm start -- agent "Which open incidents are P1, and why?"
```

Seeded incidents: `INC0010001`–`INC0010007` (high CPU, OOM, disk full, failed
deploy, DB-pool exhaustion, TLS expiry, 5xx spike).

### What the agent does

For `triage INC0010005`, the agent autonomously calls the ITSM tools — read the
incident, assess severity, then append a triage note — and prints a live trace:

```
▶ Triage incident INC0010005.
  model: claude-haiku-4-5

  → get_incident({"number":"INC0010005"})
  ← INC0010005 — Database connection pool exhausted … priority: P1 (Critical) …
  → add_work_note({"number":"INC0010005","note":"Triage: P1 confirmed. Root cause …"})
  ← Work note added to INC0010005 (now 4 notes).

─── Agent answer ───
P1 (Critical) is correct: impact 1 + urgency 1. The pool is pinned at 100/100
because the new reporting export job leaves sessions 'idle in transaction' …
(Exact wording varies — the model writes it fresh each run.)
```

`rca` builds a timeline + root cause from the work notes; `runbook` searches the
KB and tailors the matching procedure to the incident. All three end by writing a
work note back to the incident.

---

## The MCP tools (`mock-itsm` server)

| Tool | What it does |
|---|---|
| `list_incidents` | List the queue (number, priority, state, summary) |
| `get_incident` | Full record + work-note history for one incident |
| `search_incidents` | Free-text search across summary/description/category/CI |
| `search_runbooks` | Rank runbook KB entries by symptom match |
| `add_work_note` | Append a journal entry (triage/RCA/runbook recommendation) |
| `update_incident_state` | Move an incident through its state model |

Because it's a standard MCP server, it also works in **Claude Desktop** or any MCP
client — point them at `npm run mcp` (stdio).

---

## How it works (the 60-second tour)

- **`src/mcp/server.ts`** — the MCP server. Registers the six tools with
  `registerTool` (MCP TS SDK v1.29.0) and serves them over stdio.
- **`src/itsm/`** — the mock ServiceNow: `types.ts` (the ServiceNow-style data
  model), `data.ts` (seeded incidents + runbooks), `store.ts` (the in-memory
  "backend" you'd replace with a real Table API client).
- **`src/agent/mcp-bridge.ts`** — spawns the server, and converts MCP tools →
  Claude tools. An MCP tool's `inputSchema` **is** JSON Schema, so it maps 1:1 to
  Claude's `input_schema` — no per-tool glue.
- **`src/agent/agent.ts`** — the manual loop: call `messages.create`, on
  `stop_reason: "tool_use"` run each tool via the MCP client, feed `tool_result`s
  back, repeat until `end_turn`. A loop guard caps iterations.
- **`src/cli.ts`** — argument parsing + the live trace.

---

## Make it real

- **Real ServiceNow / Jira:** replace `ItsmStore` with a client for the ServiceNow
  **Table API** (`/api/now/table/incident`) or the Jira REST API. Keep the MCP tool
  names/shapes; the agent and prompts are unchanged.
- **Azure AI Foundry Agent Service:** Foundry consumes **remote** MCP servers over
  HTTP. Wrap this stdio server in a streamable-HTTP endpoint (Azure Container Apps
  or Azure Functions) and register it as an `mcp` tool on a Foundry agent — full
  walkthrough + the GA-vs-preview caveats in
  [docs/azure-foundry.md](docs/azure-foundry.md).
- **Guardrails:** in production, gate `add_work_note` / `update_incident_state`
  behind human approval (MCP supports an approval step; Foundry's `require_approval`
  defaults to *always*). Treat the LLM's output as a draft for a human to confirm.

More on the design + the production mapping: [docs/architecture.md](docs/architecture.md).

---

## Project structure

```
src/
  itsm/    types.ts · data.ts · store.ts      # the mock ServiceNow
  mcp/     server.ts                          # MCP server exposing the ITSM tools
  agent/   mcp-bridge.ts · agent.ts · prompts.ts
  cli.ts                                      # the command-line entry point
docs/      architecture.md · azure-foundry.md
```

## License & author

MIT — see [LICENSE](LICENSE). Built by **Dharmik Shingala** for
[Claudat](https://claudat.com). Issues and PRs welcome.
