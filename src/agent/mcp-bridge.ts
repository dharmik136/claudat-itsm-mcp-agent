// The bridge between the MCP server and Claude's tool-use API. An MCP tool's
// `inputSchema` is already JSON Schema, which is exactly Claude's `input_schema`
// — so the mapping is 1:1 and the agent never hard-codes the tool list.

import Anthropic from '@anthropic-ai/sdk';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';

// Resolve the MCP server entry + how to launch it, working in BOTH dev (tsx runs
// the .ts directly) and a built dist (node runs the .js). Cross-platform: we
// spawn the current Node binary (absolute path) rather than `npx`.
const here = import.meta.url;
const isTs = here.endsWith('.ts');
const serverPath = fileURLToPath(new URL(`../mcp/server.${isTs ? 'ts' : 'js'}`, here));
const projectRoot = fileURLToPath(new URL('../../', here));

/** Spawn the mock-ITSM MCP server as a child process and connect a client to it. */
export async function connectItsmMcp(): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: isTs ? ['--import', 'tsx', serverPath] : [serverPath],
    cwd: projectRoot, // so Node resolves node_modules/tsx in dev
    stderr: 'inherit', // surface the server's stderr diagnostics
  });
  const client = new Client({ name: 'claudat-itsm-agent', version: '1.0.0' });
  await client.connect(transport); // spawns the server + completes the handshake
  return client;
}

/** Convert the MCP server's tool list into Anthropic tool definitions (1:1). */
export async function mcpToolsToAnthropic(mcp: Client): Promise<Anthropic.Tool[]> {
  const { tools } = await mcp.listTools();
  return tools.map((t) => ({
    name: t.name,
    description: t.description ?? '',
    input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
  }));
}

/** Execute one Claude `tool_use` block against the MCP server. */
export async function callMcpTool(
  mcp: Client,
  block: Anthropic.ToolUseBlock,
): Promise<Anthropic.ToolResultBlockParam> {
  try {
    const result = await mcp.callTool({
      name: block.name,
      arguments: (block.input ?? {}) as Record<string, unknown>,
    });
    const parts = (result.content ?? []) as Array<{ type: string; text?: string }>;
    const textOut = parts
      .filter((c) => c.type === 'text')
      .map((c) => c.text ?? '')
      .join('\n');
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content: textOut || '(no content)',
      is_error: Boolean(result.isError),
    };
  } catch (err) {
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content: err instanceof Error ? err.message : String(err),
      is_error: true,
    };
  }
}
