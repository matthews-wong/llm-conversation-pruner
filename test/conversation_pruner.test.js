import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConversationPruner } from '../src/conversation_pruner.js';

const SAMPLE = [
  { role: 'system', content: 'You are a helpful assistant.' },
  { role: 'user', content: 'What is TypeScript?' },
  { role: 'assistant', content: 'TypeScript is a typed superset of JavaScript.' },
  { role: 'user', content: 'How do generics work?' },
  { role: 'assistant', content: 'Generics allow you to write reusable, type-safe code.' },
];

describe('ConversationPruner constructor', () => {
  it('uses defaults when no options given', () => {
    const p = new ConversationPruner();
    assert.equal(p.strategy, 'sliding-window');
    assert.equal(p.maxTokens, 4096);
  });

  it('accepts valid strategy names', () => {
    for (const s of ['sliding-window', 'importance', 'budget-aware']) {
      assert.doesNotThrow(() => new ConversationPruner({ strategy: s }));
    }
  });

  it('throws on unknown strategy', () => {
    assert.throws(() => new ConversationPruner({ strategy: 'magic' }), /Unknown strategy/);
  });

  it('throws on invalid maxTokens', () => {
    assert.throws(() => new ConversationPruner({ maxTokens: 0 }), TypeError);
    assert.throws(() => new ConversationPruner({ maxTokens: -1 }), TypeError);
    assert.throws(() => new ConversationPruner({ maxTokens: 'big' }), TypeError);
  });
});

describe('ConversationPruner.prune', () => {
  it('returns messages and stats', () => {
    const p = new ConversationPruner({ maxTokens: 10000 });
    const result = p.prune(SAMPLE);
    assert.ok(Array.isArray(result.messages));
    assert.ok(result.stats);
  });

  it('stat counts are consistent', () => {
    const p = new ConversationPruner({ maxTokens: 100 });
    const { messages, stats } = p.prune(SAMPLE);
    assert.equal(stats.original_count, SAMPLE.length);
    assert.equal(stats.pruned_count, messages.length);
    assert.equal(stats.dropped_count, stats.original_count - stats.pruned_count);
  });

  it('token estimates are consistent with result', () => {
    const p = new ConversationPruner({ maxTokens: 150 });
    const { stats } = p.prune(SAMPLE);
    assert.ok(stats.estimated_tokens_after <= p.maxTokens,
      `after (${stats.estimated_tokens_after}) should be <= maxTokens (${p.maxTokens})`);
  });

  it('budget_used_pct is 0–100', () => {
    const p = new ConversationPruner({ maxTokens: 200 });
    const { stats } = p.prune(SAMPLE);
    assert.ok(stats.budget_used_pct >= 0 && stats.budget_used_pct <= 100);
  });

  it('system message is always preserved', () => {
    const p = new ConversationPruner({ strategy: 'sliding-window', maxTokens: 10 });
    const { messages } = p.prune(SAMPLE);
    assert.ok(messages.some((m) => m.role === 'system'));
  });

  it('works with all three strategies', () => {
    for (const strategy of ['sliding-window', 'importance', 'budget-aware']) {
      const p = new ConversationPruner({ strategy, maxTokens: 150 });
      const { messages, stats } = p.prune(SAMPLE);
      assert.ok(Array.isArray(messages), `${strategy}: messages should be array`);
      assert.ok(stats.estimated_tokens_after <= 150, `${strategy}: must stay within budget`);
    }
  });
});

describe('ConversationPruner input validation', () => {
  const p = new ConversationPruner();

  it('throws on non-array input', () => {
    assert.throws(() => p.prune('not an array'), TypeError);
    assert.throws(() => p.prune(null), TypeError);
    assert.throws(() => p.prune(42), TypeError);
  });

  it('throws on invalid role', () => {
    assert.throws(
      () => p.prune([{ role: 'unknown-role', content: 'hi' }]),
      /role must be one of/,
    );
  });

  it('throws when content is not a string', () => {
    assert.throws(
      () => p.prune([{ role: 'user', content: 123 }]),
      /content must be a string/,
    );
  });

  it('throws when message is not an object', () => {
    assert.throws(() => p.prune(['not an object']), TypeError);
    assert.throws(() => p.prune([null]), TypeError);
  });

  it('accepts tool and function roles', () => {
    const msgs = [
      { role: 'system', content: 'sys' },
      { role: 'tool', content: '{"result": 42}' },
      { role: 'function', content: 'output' },
    ];
    assert.doesNotThrow(() => p.prune(msgs));
  });
});
