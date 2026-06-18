# Architecture & how this maps to production

## Why MCP sits in the middle

The agent never talks to the ITSM system directly. It talks to **MCP tools**, and
an MCP **server** implements those tools against whatever backend you have. That
indirection is the whole point:

```
Agent (LLM)  ⇄  MCP tools  ⇄  MCP server  ⇄  backend
   stays the same         you swap THIS    mock → ServiceNow → Jira
```

- The **agent + prompts** are written once and don't change when the backend does.
- The **MCP server** is the only thing that knows about ServiceNow/Jira specifics.
- Any **MCP client** (this CLI, Claude Desktop, Azure AI Foundry) can drive the
  same server — you are not locked to one model vendor or one orchestration runtime.

This is the vendor-neutral, "build-it-once" posture the [Claudat](https://claudat.com)
site argues for: the protocol is the contract, not a specific SDK.

## The tool-use loop (no framework)

`src/agent/agent.ts` is a plain loop so the mechanics are visible:

1. Send the conversation + the tool list to `messages.create`.
2. If `stop_reason === "tool_use"`, run **every** `tool_use` block against the MCP
   server, append **all** `tool_result`s in one user message, and loop.
3. Stop on `end_turn`. A `MAX_ITERATIONS` guard prevents runaway loops.

The MCP→Claude bridge is trivial because an MCP tool's `inputSchema` already **is**
JSON Schema — exactly Claude's `input_schema`. So tool discovery is dynamic: add a
tool to the server and the agent can use it with zero agent-side changes.

## From demo to production

| Concern | In this demo | In production |
|---|---|---|
| Backend | `ItsmStore` (in-memory) | ServiceNow Table API (`/api/now/table/incident`) or Jira REST |
| Transport | stdio (local child process) | streamable-HTTP (the server hosted as a service) |
| Auth to ITSM | none | OAuth / API token in the server, from a secret store |
| Writes (`add_work_note`, `update_incident_state`) | applied directly | **gated behind human approval** — MCP has an approval step; treat LLM output as a draft |
| Model | `claude-haiku-4-5` (cheap) | size to the task; keep prompts byte-stable for prompt caching |
| Observability | the CLI trace | log every tool call + decision; add evals on triage/RCA quality |

### Hosting the MCP server

To let a hosted agent (or Azure AI Foundry) reach it, wrap the stdio server in an
HTTP endpoint and deploy it — e.g. **Azure Container Apps** or **Azure Functions**
(streamable-HTTP). The tool implementations don't change; only the transport does.
See [azure-foundry.md](azure-foundry.md).

### The honesty guardrail

The agent is told to ground every statement in what the tools return and to mark
inferences as inferences. That's a prompt-level guardrail, not a guarantee — it
reduces but does not eliminate hallucination. For anything that mutates an incident
or pages a human, keep a person in the loop. The demo writes work notes freely
because it's a sandbox; a real deployment should require approval on writes.
