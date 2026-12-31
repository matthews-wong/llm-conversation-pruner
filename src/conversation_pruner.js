/**
 * ConversationPruner — the public API surface.
 *
 * Validates inputs, delegates to the chosen strategy, and returns a result
 * object with both the pruned messages and audit stats.
 */

import { estimateConversationTokens } from './token_estimator.js';
import { STRATEGIES } from './strategies.js';

const VALID_ROLES = new Set(['system', 'user', 'assistant', 'tool', 'function']);

/**
 * Validate that messages is a non-empty array of well-formed message objects.
 * Model output and retrieved text that ends up in messages is untrusted —
 * we validate structure but never execute content.
 * @param {unknown} messages
 */
function validateMessages(messages) {
  if (!Array.isArray(messages)) throw new TypeError('messages must be an array');
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (!m || typeof m !== 'object') {
      throw new TypeError(`messages[${i}] must be an object, got ${typeof m}`);
    }
    if (typeof m.role !== 'string' || !VALID_ROLES.has(m.role)) {
      throw new TypeError(
        `messages[${i}].role must be one of ${[...VALID_ROLES].join(', ')}, got ${JSON.stringify(m.role)}`,
      );
    }
    if (typeof m.content !== 'string') {
      throw new TypeError(`messages[${i}].content must be a string, got ${typeof m.content}`);
    }
  }
}

export class ConversationPruner {
  /**
   * @param {{ strategy?: string, maxTokens?: number }} options
   */
  constructor({ strategy = 'sliding-window', maxTokens = 4096 } = {}) {
    if (!STRATEGIES[strategy]) {
      throw new Error(
        `Unknown strategy "${strategy}". Valid options: ${Object.keys(STRATEGIES).join(', ')}`,
      );
    }
    if (typeof maxTokens !== 'number' || maxTokens < 1) {
      throw new TypeError(`maxTokens must be a positive number, got ${maxTokens}`);
    }
    this.strategy = strategy;
    this.maxTokens = maxTokens;
  }

  /**
   * Prune a conversation to fit within the configured token budget.
   *
   * @param {Array<{ role: string, content: string }>} messages
   * @returns {{
   *   messages: Array<{ role: string, content: string }>,
   *   stats: {
   *     original_count: number,
   *     pruned_count: number,
   *     dropped_count: number,
   *     estimated_tokens_before: number,
   *     estimated_tokens_after: number,
   *     strategy: string,
   *     budget_used_pct: number,
   *   }
   * }}
   */
  prune(messages) {
    validateMessages(messages);
    const tokensBefore = estimateConversationTokens(messages);
    const fn = STRATEGIES[this.strategy];
    const { messages: pruned, droppedCount } = fn(messages, this.maxTokens);
    const tokensAfter = estimateConversationTokens(pruned);

    return {
      messages: pruned,
      stats: {
        original_count: messages.length,
        pruned_count: pruned.length,
        dropped_count: droppedCount,
        estimated_tokens_before: tokensBefore,
        estimated_tokens_after: tokensAfter,
        strategy: this.strategy,
        budget_used_pct: Math.round((tokensAfter / this.maxTokens) * 100),
      },
    };
  }
}
