// The agent loop: Claude's Messages API driving the MCP tools. This is the manual
// tool-use loop (no framework magic) so the pattern is fully visible — Claude
// proposes tool calls, we execute them against the MCP server, feed results back,
// and repeat until it answers. Verified against @anthropic-ai/sdk 0.104.2.

import Anthropic from '@anthropic-ai/sdk';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { callMcpTool, mcpToolsToAnthropic } from './mcp-bridge.js';

// A current, low-cost Claude. Override with ANTHROPIC_MODEL (e.g. claude-sonnet-4-6
// for more capability, or claude-opus-4-8 for the flagship). Use the bare alias.
export const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5';

const MAX_ITERATIONS = 12; // loop guard — never trust the model to stop on its own

export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; name: string; input: unknown }
  | { type: 'tool_result'; name: string; content: string; isError: boolean };

export interface RunAgentOptions {
  mcp: Client;
  system: string;
  task: string;
  model?: string;
  onStep?: (event: AgentEvent) => void;
}

/** Run one task to completion, returning the agent's final text answer. */
export async function runAgent(opts: RunAgentOptions): Promise<string> {
  const { mcp, system, task, onStep } = opts;
  const model = opts.model ?? DEFAULT_MODEL;

  const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  const tools = await mcpToolsToAnthropic(mcp);
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: task }];

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await anthropic.messages.create({
      model,
      max_tokens: 4096,
      system,
      tools,
      messages,
    });

    for (const block of response.content) {
      if (block.type === 'text' && block.text.trim()) {
        onStep?.({ type: 'text', text: block.text });
      }
    }

    switch (response.stop_reason) {
      case 'end_turn':
        return response.content
          .filter((b): b is Anthropic.TextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();

      case 'max_tokens':
        throw new Error('Hit max_tokens — raise max_tokens or switch to streaming.');

      case 'refusal':
        return '[The model declined to respond to this request.]';

      case 'pause_turn':
        // A server-side tool hit its cap; re-send the assistant turn to resume.
        messages.push({ role: 'assistant', content: response.content });
        continue;

      case 'tool_use': {
        // Preserve the WHOLE assistant content so the tool_use blocks survive.
        messages.push({ role: 'assistant', content: response.content });

        const toolUses = response.content.filter(
          (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
        );

        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const tu of toolUses) {
          onStep?.({ type: 'tool_call', name: tu.name, input: tu.input });
          const result = await callMcpTool(mcp, tu);
          const text = typeof result.content === 'string' ? result.content : JSON.stringify(result.content);
          onStep?.({ type: 'tool_result', name: tu.name, content: text, isError: Boolean(result.is_error) });
          results.push(result);
        }

        // ALL tool_results for this turn go in ONE user message.
        messages.push({ role: 'user', content: results });
        continue;
      }

      default:
        throw new Error(`Unexpected stop_reason: ${response.stop_reason}`);
    }
  }

  throw new Error(`Exceeded ${MAX_ITERATIONS} tool-use iterations without finishing.`);
}
