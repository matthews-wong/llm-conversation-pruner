import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slidingWindow, importance, budgetAware } from '../src/strategies.js';
import { estimateConversationTokens } from '../src/token_estimator.js';

/** Build a simple conversation for tests */
function makeConversation(n) {
  const msgs = [{ role: 'system', content: 'You are a helpful assistant.' }];
  for (let i = 0; i < n; i++) {
    msgs.push({ role: i % 2 === 0 ? 'user' : 'assistant', content: `Message number ${i}.` });
  }
  return msgs;
}

// --- slidingWindow ---
describe('slidingWindow', () => {
  it('always keeps system message', () => {
    const msgs = makeConversation(5);
    const { messages } = slidingWindow(msgs, 10); // very tight budget
    assert.ok(messages.some((m) => m.role === 'system'));
  });

  it('keeps only messages that fit in budget', () => {
    const msgs = makeConversation(10);
    const maxTokens = 100;
    const { messages } = slidingWindow(msgs, maxTokens);
    const tokens = estimateConversationTokens(messages);
    assert.ok(tokens <= maxTokens, `expected <= ${maxTokens}, got ${tokens}`);
  });

  it('keeps newest messages when budget is tight', () => {
    const msgs = [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'old message' },
      { role: 'assistant', content: 'old reply' },
      { role: 'user', content: 'new message' },
      { role: 'assistant', content: 'new reply' },
    ];
    // budget that fits system + 2 newest but not all
    const { messages } = slidingWindow(msgs, 50);
    const contents = messages.map((m) => m.content);
    assert.ok(contents.includes('new message') || contents.includes('new reply'),
      'newest messages should be preferred');
  });

  it('reports correct droppedCount', () => {
    const msgs = makeConversation(10);
    const { messages, droppedCount } = slidingWindow(msgs, 100);
    // system + non-system kept + dropped = total
    const nonSystem = msgs.filter((m) => m.role !== 'system').length;
    const nonSystemKept = messages.filter((m) => m.role !== 'system').length;
    assert.equal(droppedCount, nonSystem - nonSystemKept);
  });

  it('returns all messages if everything fits', () => {
    const msgs = makeConversation(3);
    const { messages, droppedCount } = slidingWindow(msgs, 100000);
    assert.equal(messages.length, msgs.length);
    assert.equal(droppedCount, 0);
  });

  it('handles empty non-system messages', () => {
    const msgs = [{ role: 'system', content: 'instructions' }];
    const { messages, droppedCount } = slidingWindow(msgs, 100);
    assert.equal(messages.length, 1);
    assert.equal(droppedCount, 0);
  });

  it('handles no system messages', () => {
    const msgs = [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
    ];
    const { messages } = slidingWindow(msgs, 100);
    assert.ok(messages.length > 0);
  });
});

// --- importance ---
describe('importance', () => {
  it('always keeps system message', () => {
    const msgs = makeConversation(5);
    const { messages } = importance(msgs, 10);
    assert.ok(messages.some((m) => m.role === 'system'));
  });

  it('stays within token budget', () => {
    const msgs = makeConversation(10);
    const maxTokens = 120;
    const { messages } = importance(msgs, maxTokens);
    const tokens = estimateConversationTokens(messages);
    assert.ok(tokens <= maxTokens, `expected <= ${maxTokens}, got ${tokens}`);
  });

  it('prefers messages with questions and numbers', () => {
    const msgs = [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'boring filler' },
      { role: 'assistant', content: 'boring filler 2' },
      { role: 'user', content: 'What is the error code 404 meaning?' }, // high signal
    ];
    // tight budget — should prefer the high-signal message
    const { messages } = importance(msgs, 60);
    const contents = messages.map((m) => m.content);
    assert.ok(
      contents.some((c) => c.includes('error code')),
      'high-signal message should be kept under tight budget',
    );
  });

  it('reports correct droppedCount', () => {
    const msgs = makeConversation(8);
    const { messages, droppedCount } = importance(msgs, 150);
    const nonSystem = msgs.filter((m) => m.role !== 'system').length;
    const kept = messages.filter((m) => m.role !== 'system').length;
    assert.equal(droppedCount, nonSystem - kept);
  });

  it('returns all messages when budget is large', () => {
    const msgs = makeConversation(4);
    const { messages, droppedCount } = importance(msgs, 100000);
    assert.equal(messages.length, msgs.length);
    assert.equal(droppedCount, 0);
  });

  it('handles single message conversation', () => {
    const msgs = [{ role: 'user', content: 'hello' }];
    const { messages } = importance(msgs, 100);
    assert.equal(messages.length, 1);
  });
});

// --- budgetAware ---
describe('budgetAware', () => {
  it('always keeps system message', () => {
    const msgs = makeConversation(5);
    const { messages } = budgetAware(msgs, 10);
    assert.ok(messages.some((m) => m.role === 'system'));
  });

  it('stays within token budget', () => {
    const msgs = makeConversation(10);
    const maxTokens = 100;
    const { messages } = budgetAware(msgs, maxTokens);
    const tokens = estimateConversationTokens(messages);
    assert.ok(tokens <= maxTokens, `expected <= ${maxTokens}, got ${tokens}`);
  });

  it('stops at first message that exceeds budget (predictable cutoff)', () => {
    // budget-aware should stop when a message doesn't fit, not skip over it
    const msgs = [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'A'.repeat(300) }, // large early message
      { role: 'user', content: 'tiny' },           // small recent
    ];
    const { messages } = budgetAware(msgs, 50);
    const contents = messages.map((m) => m.content);
    // 'tiny' fits but the large message would cause a stop, so only 'tiny' is kept
    assert.ok(contents.includes('tiny'));
  });

  it('reports correct droppedCount', () => {
    const msgs = makeConversation(6);
    const { messages, droppedCount } = budgetAware(msgs, 150);
    const nonSystem = msgs.filter((m) => m.role !== 'system').length;
    const kept = messages.filter((m) => m.role !== 'system').length;
    assert.equal(droppedCount, nonSystem - kept);
  });

  it('keeps all messages when budget is large', () => {
    const msgs = makeConversation(3);
    const { messages, droppedCount } = budgetAware(msgs, 100000);
    assert.equal(messages.length, msgs.length);
    assert.equal(droppedCount, 0);
  });

  it('handles budget too small for any non-system message', () => {
    const msgs = [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'hello world' },
    ];
    // so tight only system fits
    const { messages, droppedCount } = budgetAware(msgs, 5);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].role, 'system');
    assert.equal(droppedCount, 1);
  });
});
