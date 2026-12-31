/**
 * Character-based token estimator — no model or tokeniser download required.
 *
 * Uses ceil(charCount / 3.5) which conservatively over-counts relative to
 * GPT-4-class byte-pair encodings, keeping estimates safely within budget.
 * Per-message overhead accounts for the role prefix and message delimiters
 * that the API adds before encoding.
 */

const CHARS_PER_TOKEN = 3.5;
const MESSAGE_OVERHEAD_TOKENS = 4; // role + delimiters added by the API

/**
 * Estimate the token count for a single string.
 * @param {string} text
 * @returns {number}
 */
export function estimateTokens(text) {
  if (typeof text !== 'string') throw new TypeError(`text must be a string, got ${typeof text}`);
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/**
 * Estimate tokens for one conversation message.
 * @param {{ role: string, content: string }} message
 * @returns {number}
 */
export function estimateMessageTokens(message) {
  if (!message || typeof message.content !== 'string') {
    throw new TypeError(`message must have a string content field, got ${JSON.stringify(message)}`);
  }
  return estimateTokens(message.role + message.content) + MESSAGE_OVERHEAD_TOKENS;
}

/**
 * Estimate total tokens for an array of messages.
 * @param {Array<{ role: string, content: string }>} messages
 * @returns {number}
 */
export function estimateConversationTokens(messages) {
  if (!Array.isArray(messages)) throw new TypeError('messages must be an array');
  return messages.reduce((sum, msg) => sum + estimateMessageTokens(msg), 0);
}
