/**
 * eval.js — offline evaluation of pruning strategies against fixture conversations.
 *
 * Metrics:
 *   budget_adherence  — 1 if estimated_tokens_after <= maxTokens, else 0 (must always be 1)
 *   system_preserved  — 1 if system message survives, else 0 (must always be 1)
 *   retention_rate    — pruned_count / original_count (higher = less dropped)
 *   drop_rate         — 1 - retention_rate
 *
 * Dataset: 5 fixture conversations built inline; labeled as fixtures.
 * Run: node src/eval.js
 */

import { ConversationPruner } from './conversation_pruner.js';

// --- fixtures (labeled as synthetic test data) ---

const SHORT = [
  { role: 'system', content: 'You are a concise assistant.' },
  { role: 'user', content: 'What is 2+2?' },
  { role: 'assistant', content: '4.' },
];

const MEDIUM = [
  { role: 'system', content: 'You are a helpful coding assistant.' },
  ...Array.from({ length: 8 }, (_, i) => [
    { role: 'user', content: `Question ${i + 1}: how do I use feature ${i + 1} in TypeScript?` },
    { role: 'assistant', content: `Answer ${i + 1}: feature ${i + 1} works like this in TypeScript. It has several properties and methods you can use.` },
  ]).flat(),
];

const LONG = [
  { role: 'system', content: 'You are a research assistant with deep knowledge of information retrieval.' },
  ...Array.from({ length: 20 }, (_, i) => [
    { role: 'user', content: `Turn ${i + 1}: Can you explain concept ${i + 1}? Include formulas and examples.` },
    { role: 'assistant', content: `Concept ${i + 1} involves the following key ideas: ranking, scoring, and retrieval. The formula is score(q,d) = Σ IDF(t) * TF(t,d). Example: document with term frequency 3 gets score 0.${i + 1}.` },
  ]).flat(),
];

const SIGNAL_HEAVY = [
  { role: 'system', content: 'You are a debugging assistant.' },
  { role: 'user', content: 'boring warmup' },
  { role: 'assistant', content: 'ok' },
  { role: 'user', content: 'What is the error code 500 meaning in HTTP? Critical issue!' },
  { role: 'assistant', content: 'Error 500 means Internal Server Error. Check your logs.' },
  { role: 'user', content: 'another boring message' },
  { role: 'assistant', content: 'noted' },
  { role: 'user', content: 'Must I always set Content-Type header? Fix: 42 requests failed.' },
  { role: 'assistant', content: 'Yes, always set Content-Type. It prevents 415 Unsupported Media Type errors.' },
];

const NO_SYSTEM = [
  { role: 'user', content: 'Hello' },
  { role: 'assistant', content: 'Hi! How can I help?' },
  { role: 'user', content: 'Tell me about BM25.' },
  { role: 'assistant', content: 'BM25 is a probabilistic ranking function used in search.' },
];

const FIXTURES = [
  { name: 'short (3 msgs)', conv: SHORT },
  { name: 'medium (17 msgs)', conv: MEDIUM },
  { name: 'long (41 msgs)', conv: LONG },
  { name: 'signal-heavy (9 msgs)', conv: SIGNAL_HEAVY },
  { name: 'no-system (4 msgs)', conv: NO_SYSTEM },
];

const BUDGETS = [200, 500, 1500];
const STRATEGIES = ['sliding-window', 'importance', 'budget-aware'];

// --- run evals ---

console.log('llm-conversation-pruner — eval results (fixture data, n=5 conversations × 3 budgets × 3 strategies)');
console.log('');

let totalRuns = 0;
let totalBudgetPass = 0;
let totalSystemPass = 0;
let totalRetention = 0;

const rows = [];

for (const { name, conv } of FIXTURES) {
  for (const maxTokens of BUDGETS) {
    for (const strategy of STRATEGIES) {
      const pruner = new ConversationPruner({ strategy, maxTokens });
      const { messages, stats } = pruner.prune(conv);

      const budgetOk = stats.estimated_tokens_after <= maxTokens ? 1 : 0;
      const sysOk = conv.some((m) => m.role === 'system')
        ? messages.some((m) => m.role === 'system') ? 1 : 0
        : 1; // no system message in fixture → trivially ok
      const retention = stats.pruned_count / stats.original_count;

      rows.push({
        fixture: name,
        maxTokens,
        strategy,
        budgetOk,
        sysOk,
        retention: (retention * 100).toFixed(1) + '%',
        tokensBefore: stats.estimated_tokens_before,
        tokensAfter: stats.estimated_tokens_after,
        dropped: stats.dropped_count,
      });

      totalRuns++;
      totalBudgetPass += budgetOk;
      totalSystemPass += sysOk;
      totalRetention += retention;
    }
  }
}

// Print table
const header = ['fixture', 'budget', 'strategy', 'budget_ok', 'sys_ok', 'retention', 'tokens_before→after', 'dropped'];
const rowStrings = rows.map((r) => [
  r.fixture,
  r.maxTokens,
  r.strategy,
  r.budgetOk ? 'PASS' : 'FAIL',
  r.sysOk ? 'PASS' : 'FAIL',
  r.retention,
  `${r.tokensBefore}→${r.tokensAfter}`,
  r.dropped,
]);

function col(val, w) { return String(val).padEnd(w); }

const widths = [26, 7, 16, 10, 7, 10, 20, 8];
console.log(header.map((h, i) => col(h, widths[i])).join(' '));
console.log(widths.map((w) => '-'.repeat(w)).join(' '));
for (const r of rowStrings) {
  console.log(r.map((v, i) => col(v, widths[i])).join(' '));
}

console.log('');
console.log(`Total runs:          ${totalRuns}`);
console.log(`Budget adherence:    ${totalBudgetPass}/${totalRuns} (${((totalBudgetPass / totalRuns) * 100).toFixed(1)}%)`);
console.log(`System preserved:    ${totalSystemPass}/${totalRuns} (${((totalSystemPass / totalRuns) * 100).toFixed(1)}%)`);
console.log(`Avg retention rate:  ${((totalRetention / totalRuns) * 100).toFixed(1)}%`);
