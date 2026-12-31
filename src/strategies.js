/**
 * Pruning strategies for conversation history.
 *
 * All strategies receive a validated message array and a maxTokens budget,
 * and return { messages, droppedCount }. The system prompt (role === 'system')
 * is ALWAYS preserved — it is instructions, not context.
 */

import { estimateMessageTokens, estimateConversationTokens } from './token_estimator.js';

/**
 * Split out system messages (always kept) from the rest.
 * @param {Array<{ role: string, content: string }>} messages
 * @returns {{ systemMessages: Array, nonSystemMessages: Array }}
 */
function partitionSystem(messages) {
  const systemMessages = messages.filter((m) => m.role === 'system');
  const nonSystemMessages = messages.filter((m) => m.role !== 'system');
  return { systemMessages, nonSystemMessages };
}

/**
 * sliding-window: keep the system prompt plus the most recent messages that fit.
 * Drops oldest non-system messages first.
 *
 * @param {Array<{ role: string, content: string }>} messages
 * @param {number} maxTokens
 * @returns {{ messages: Array, droppedCount: number }}
 */
export function slidingWindow(messages, maxTokens) {
  const { systemMessages, nonSystemMessages } = partitionSystem(messages);
  const systemTokens = estimateConversationTokens(systemMessages);
  let budget = maxTokens - systemTokens;

  if (budget < 0) {
    // System messages alone exceed the budget — return them as-is; callers should handle
    return { messages: systemMessages, droppedCount: nonSystemMessages.length };
  }

  // Walk from newest to oldest, greedily adding messages that fit
  const kept = [];
  for (let i = nonSystemMessages.length - 1; i >= 0; i--) {
    const cost = estimateMessageTokens(nonSystemMessages[i]);
    if (cost <= budget) {
      kept.unshift(nonSystemMessages[i]);
      budget -= cost;
    }
  }

  return {
    messages: [...systemMessages, ...kept],
    droppedCount: nonSystemMessages.length - kept.length,
  };
}

/**
 * importance: score each non-system message by recency + length + keyword signals,
 * then keep the highest-scoring messages that fit within the budget.
 *
 * Scoring (additive):
 *   - recency:  (index / total) * 50          — newest gets 50, oldest gets 0
 *   - length:   min(charCount / 200, 20)       — up to 20 pts for long messages
 *   - keywords: 5 pts per signal hit           — questions, numbers, named entities
 *
 * @param {Array<{ role: string, content: string }>} messages
 * @param {number} maxTokens
 * @returns {{ messages: Array, droppedCount: number }}
 */
export function importance(messages, maxTokens) {
  const { systemMessages, nonSystemMessages } = partitionSystem(messages);
  const systemTokens = estimateConversationTokens(systemMessages);
  let budget = maxTokens - systemTokens;

  if (budget < 0) {
    return { messages: systemMessages, droppedCount: nonSystemMessages.length };
  }

  const KEYWORD_PATTERNS = [
    /\?/,                     // questions
    /\d+/,                    // numbers / data
    /\b[A-Z][a-z]+(?:\s[A-Z][a-z]+)+\b/, // likely proper nouns
    /\b(?:error|fail|issue|bug|fix|critical|must|always|never)\b/i,
  ];

  const scored = nonSystemMessages.map((msg, idx) => {
    const recency = (idx / Math.max(nonSystemMessages.length - 1, 1)) * 50;
    const length = Math.min(msg.content.length / 200, 20);
    const keywords = KEYWORD_PATTERNS.reduce(
      (sum, pat) => sum + (pat.test(msg.content) ? 5 : 0),
      0,
    );
    return { msg, score: recency + length + keywords, originalIdx: idx };
  });

  // Sort by score descending; break ties by recency (higher originalIdx = more recent)
  scored.sort((a, b) => b.score - a.score || b.originalIdx - a.originalIdx);

  const keptSet = new Set();
  for (const { msg, originalIdx } of scored) {
    const cost = estimateMessageTokens(msg);
    if (cost <= budget) {
      keptSet.add(originalIdx);
      budget -= cost;
    }
  }

  // Restore original order
  const kept = nonSystemMessages.filter((_, idx) => keptSet.has(idx));

  return {
    messages: [...systemMessages, ...kept],
    droppedCount: nonSystemMessages.length - kept.length,
  };
}

/**
 * budget-aware: keep the system prompt, then fill from the most recent messages,
 * stopping when the next message would exceed the remaining budget.
 * Unlike sliding-window it does NOT skip over messages that don't fit — it stops
 * at the first one that exceeds the budget, giving a predictable cutoff point.
 *
 * @param {Array<{ role: string, content: string }>} messages
 * @param {number} maxTokens
 * @returns {{ messages: Array, droppedCount: number }}
 */
export function budgetAware(messages, maxTokens) {
  const { systemMessages, nonSystemMessages } = partitionSystem(messages);
  const systemTokens = estimateConversationTokens(systemMessages);
  let budget = maxTokens - systemTokens;

  if (budget < 0) {
    return { messages: systemMessages, droppedCount: nonSystemMessages.length };
  }

  const kept = [];
  for (let i = nonSystemMessages.length - 1; i >= 0; i--) {
    const cost = estimateMessageTokens(nonSystemMessages[i]);
    if (cost > budget) break; // stop at first message that doesn't fit
    kept.unshift(nonSystemMessages[i]);
    budget -= cost;
  }

  return {
    messages: [...systemMessages, ...kept],
    droppedCount: nonSystemMessages.length - kept.length,
  };
}

export const STRATEGIES = { 'sliding-window': slidingWindow, importance, 'budget-aware': budgetAware };
