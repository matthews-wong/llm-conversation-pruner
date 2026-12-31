import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateTokens,
  estimateMessageTokens,
  estimateConversationTokens,
} from '../src/token_estimator.js';

describe('estimateTokens', () => {
  it('returns 0 for empty string', () => {
    assert.equal(estimateTokens(''), 0);
  });

  it('rounds up fractional tokens', () => {
    // 1 char → ceil(1/3.5) = 1
    assert.equal(estimateTokens('a'), 1);
    // 7 chars → ceil(7/3.5) = 2
    assert.equal(estimateTokens('abcdefg'), 2);
    // 8 chars → ceil(8/3.5) = 3
    assert.equal(estimateTokens('abcdefgh'), 3);
  });

  it('scales linearly with length', () => {
    const short = estimateTokens('hello');
    const long = estimateTokens('hello'.repeat(100));
    assert.ok(long > short * 50, 'longer text should produce proportionally more tokens');
  });

  it('throws on non-string input', () => {
    assert.throws(() => estimateTokens(42), TypeError);
    assert.throws(() => estimateTokens(null), TypeError);
  });
});

describe('estimateMessageTokens', () => {
  it('adds overhead tokens per message', () => {
    const msg = { role: 'user', content: '' };
    // role='user'(4 chars) + content=''(0) → ceil(4/3.5)=2 + 4 overhead = 6
    assert.ok(estimateMessageTokens(msg) >= 4, 'overhead must be at least 4');
  });

  it('accounts for role in token count', () => {
    const user = { role: 'user', content: 'hi' };
    const assistant = { role: 'assistant', content: 'hi' };
    // assistant has a longer role prefix
    assert.ok(estimateMessageTokens(assistant) >= estimateMessageTokens(user));
  });

  it('throws when content is missing', () => {
    assert.throws(() => estimateMessageTokens({ role: 'user' }), TypeError);
    assert.throws(() => estimateMessageTokens(null), TypeError);
  });
});

describe('estimateConversationTokens', () => {
  it('returns 0 for empty conversation', () => {
    assert.equal(estimateConversationTokens([]), 0);
  });

  it('sums individual message estimates', () => {
    const messages = [
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there!' },
    ];
    const total = estimateConversationTokens(messages);
    const sum = messages.reduce((s, m) => s + estimateMessageTokens(m), 0);
    assert.equal(total, sum);
  });

  it('throws on non-array input', () => {
    assert.throws(() => estimateConversationTokens('not an array'), TypeError);
    assert.throws(() => estimateConversationTokens(null), TypeError);
  });
});
