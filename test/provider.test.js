import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeProvider } from '../src/provider.js';

describe('FakeProvider', () => {
  it('echoes last user message by default', async () => {
    const p = new FakeProvider();
    const result = await p.complete({
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'hello from user' },
      ],
    });
    assert.ok(result.content.includes('hello from user'));
  });

  it('uses fixed response when provided', async () => {
    const p = new FakeProvider({ response: 'fixed answer' });
    const result = await p.complete({ messages: [{ role: 'user', content: 'q' }] });
    assert.equal(result.content, 'fixed answer');
  });

  it('records each call', async () => {
    const p = new FakeProvider();
    await p.complete({ messages: [{ role: 'user', content: 'first' }] });
    await p.complete({ messages: [{ role: 'user', content: 'second' }] });
    assert.equal(p.calls.length, 2);
    assert.equal(p.calls[0].messages[0].content, 'first');
    assert.equal(p.calls[1].messages[0].content, 'second');
  });

  it('returns usage with prompt and completion tokens', async () => {
    const p = new FakeProvider({ response: 'short' });
    const result = await p.complete({ messages: [{ role: 'user', content: 'hello' }] });
    assert.ok(typeof result.usage.prompt_tokens === 'number');
    assert.ok(typeof result.usage.completion_tokens === 'number');
    assert.ok(result.usage.prompt_tokens > 0);
  });

  it('throws on invalid request', async () => {
    const p = new FakeProvider();
    await assert.rejects(() => p.complete(null), TypeError);
    await assert.rejects(() => p.complete({ messages: 'bad' }), TypeError);
  });

  it('handles no user messages gracefully', async () => {
    const p = new FakeProvider();
    const result = await p.complete({
      messages: [{ role: 'system', content: 'instructions' }],
    });
    assert.ok(result.content.includes('no user message'));
  });
});
