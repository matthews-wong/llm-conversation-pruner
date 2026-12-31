/**
 * Provider seam — the interface every caller uses to send a conversation.
 *
 * complete(request) -> Promise<response>
 *
 * FakeProvider is deterministic and offline: it echoes the last user message
 * back so the whole pipeline is testable without an API key.
 * A real provider adapter may implement the same interface; nothing in the
 * library depends on it at runtime.
 */

/**
 * @typedef {{ role: string, content: string }} Message
 * @typedef {{ messages: Message[], maxTokens?: number }} CompletionRequest
 * @typedef {{ content: string, usage: { prompt_tokens: number, completion_tokens: number } }} CompletionResponse
 */

export class FakeProvider {
  /**
   * @param {{ response?: string, latencyMs?: number }} options
   */
  constructor({ response = null, latencyMs = 0 } = {}) {
    this._response = response;
    this._latencyMs = latencyMs;
    this.calls = []; // recorded for assertion in tests
  }

  /**
   * @param {CompletionRequest} request
   * @returns {Promise<CompletionResponse>}
   */
  async complete(request) {
    if (!request || !Array.isArray(request.messages)) {
      throw new TypeError('request.messages must be an array');
    }
    this.calls.push(structuredClone(request));

    if (this._latencyMs > 0) {
      await new Promise((r) => setTimeout(r, this._latencyMs));
    }

    const lastUser = [...request.messages].reverse().find((m) => m.role === 'user');
    const content = this._response ?? `echo: ${lastUser?.content ?? '(no user message)'}`;

    return {
      content,
      usage: {
        prompt_tokens: Math.ceil(
          request.messages.reduce((s, m) => s + m.content.length, 0) / 3.5,
        ),
        completion_tokens: Math.ceil(content.length / 3.5),
      },
    };
  }
}
