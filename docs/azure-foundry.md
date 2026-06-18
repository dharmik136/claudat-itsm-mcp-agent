# Production variant: the same MCP server on Azure AI Foundry Agent Service

This repo's agent uses Claude as the MCP client. The **same MCP server** also works
with **Microsoft Foundry Agent Service** (the rebranded Azure AI Foundry Agent
Service), which can consume a remote MCP server as a first-class `mcp` tool. That
gives you the Microsoft-stack version — a Foundry agent (e.g. on GPT‑5 models)
calling the *identical* ITSM tools — without rewriting the server.

> **Verify before you build.** This reflects the state as of **mid-2026** and the
> Foundry surface moves quickly. Confirm against Microsoft Learn ("Connect to MCP
> Server Endpoints for agents") and the current `azure-ai-projects` SDK before
> relying on specifics. GA vs preview is called out below.

## The one hard requirement: HTTP, not stdio

Foundry is an MCP **client** and only consumes **remote MCP servers reachable over
HTTP (streamable-HTTP)**. It does **not** spawn local stdio servers. So the stdio
server in this repo must first be wrapped in an HTTP endpoint and hosted:

- **Azure Container Apps** — any Linux/amd64 container (Node/TS here); expose HTTP;
  stateless; works with Basic or Standard agent setup.
- **Azure Functions** — "HTTP streamable required" (chunked transfer encoding for
  SSE-style streaming); key-based auth by default (OAuth needs API Management); no
  containers / OS-level deps.

The MCP TS SDK ships an HTTP/streamable transport for exactly this; the **tool
implementations in `src/mcp/server.ts` don't change** — only the transport wrapper.

## Registering it on a Foundry agent (Python, GA SDK)

`azure-ai-projects` 2.2.0 is the stable/GA SDK. You add an `mcp` tool to the agent
definition with the server URL; auth lives in a **project connection** referenced by
`project_connection_id` (never hard-coded). `require_approval` defaults to `always`.

```python
# pip install "azure-ai-projects>=2.0.0" azure-identity openai
from azure.identity import DefaultAzureCredential
from azure.ai.projects import AIProjectClient
from azure.ai.projects.models import PromptAgentDefinition, MCPTool
from openai.types.responses.response_input_param import McpApprovalResponse, ResponseInputParam

project = AIProjectClient(endpoint=PROJECT_ENDPOINT, credential=DefaultAzureCredential())
client = project.get_openai_client()

tool = MCPTool(
    server_label="mock-itsm",
    server_url="https://<your-mcp-host>/mcp",   # your hosted HTTP endpoint
    require_approval="always",                   # gate tool calls (recommended)
    project_connection_id="my-itsm-mcp-conn",    # holds the auth header; omit if public
    # allowed_tools=["get_incident", "search_runbooks", "add_work_note"],  # optional allow-list
)

agent = project.agents.create_version(
    agent_name="ItsmAgent",
    definition=PromptAgentDefinition(
        model="gpt-5-mini",
        instructions="Triage incidents and suggest runbooks using the ITSM tools.",
        tools=[tool],
    ),
)

conversation = client.conversations.create()
response = client.responses.create(
    conversation=conversation.id,
    input="Triage incident INC0010005.",
    extra_body={"agent_reference": {"name": agent.name, "type": "agent_reference"}},
)

# Approval loop: answer each mcp_approval_request with an mcp_approval_response.
inputs: ResponseInputParam = []
for item in response.output:
    if item.type == "mcp_approval_request" and item.id:
        inputs.append(McpApprovalResponse(
            type="mcp_approval_response", approve=True,  # gate on your own policy
            approval_request_id=item.id,
        ))
if inputs:
    response = client.responses.create(
        input=inputs, previous_response_id=response.id,
        extra_body={"agent_reference": {"name": agent.name, "type": "agent_reference"}},
    )
print(response.output_text)
```

The REST API (`api-version=v1`) takes the same `mcp` tool shape on the agent
definition and the same `mcp_approval_request` / `mcp_approval_response` flow via
`previous_response_id`.

## Auth options

- **Key-based** — an `Authorization: Bearer …` header stored in a project connection.
- **Microsoft Entra** — the agent identity or the project's managed identity.
- **OAuth passthrough** — per-user consent (needs API Management in front of Functions).

Microsoft blocks passing a Microsoft-audience Entra token to an untrusted
third-party MCP endpoint, so use a dedicated credential for your own server.

## Status: GA vs preview (be honest about this)

- **GA:** the core tools framework + Foundry tool catalog; the Python SDK
  (`azure-ai-projects` 2.2.0).
- **Preview / evolving:** Toolbox bundling, some catalog MCP entries, A2A, and the
  .NET SDK. The MCP-tool integration grew out of a preview.

Treat MCP-on-Foundry as production-usable via the GA Python SDK, but pin versions
and re-check the docs, and flag the preview surfaces in your own runbook.

## Limitations to plan around

- Non-streaming MCP calls time out at **100 seconds** — keep tools fast / stream.
- **Private** (no public internet) MCP endpoints require **Standard Agent Setup**
  with BYO-VNet (internal-only Container Apps ingress on a delegated subnet); Basic
  setup can only reach public endpoints.
- **Azure Functions** hosting is key-auth-only out of the box (OAuth needs API
  Management) and can't host containers/OS-level dependencies.
- "Invalid tool schema" errors if a tool's JSON Schema uses `anyOf`/`allOf` or
  multi-type params — keep the MCP tool schemas simple (this repo's are).
