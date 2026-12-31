# llm-conversation-pruner

Trim multi-turn conversation histories to fit within a token budget before sending to a language model — without discarding more than necessary.

## Why this exists

LLM APIs have context-window limits. Naively slicing old messages breaks coherence; silently truncating mid-message corrupts structure. This library estimates token counts using a character-based heuristic (no model or tokeniser download required) and applies one of three pruning strategies so you can choose the right trade-off for your use case.

## Strategies

| Strategy | Keeps | Best for |
|---|---|---|
| `sliding-window` | system prompt + most recent N messages | chat assistants where recency matters most |
| `importance` | system prompt + highest-scored messages | long research threads where key turns are spread through history |
| `budget-aware` | system prompt + as many recent messages as the budget allows | tight token limits with predictable behaviour |

## Usage

```bash
# install (zero runtime deps)
node --version  # requires Node 18+

# CLI: pipe a JSON conversation and trim to 2000 tokens
node src/cli.js --strategy sliding-window --max-tokens 2000 conversation.json

# or with stdin
cat conversation.json | node src/cli.js --strategy importance --max-tokens 1500
```

### Conversation format

```json
[
  { "role": "system",    "content": "You are a helpful assistant." },
  { "role": "user",      "content": "What is BM25?" },
  { "role": "assistant", "content": "BM25 is a ranking function..." },
  { "role": "user",      "content": "How does IDF work in BM25?" }
]
```

### Output

```json
{
  "messages": [...],
  "stats": {
    "original_count": 10,
    "pruned_count": 6,
    "dropped_count": 4,
    "estimated_tokens_before": 3200,
    "estimated_tokens_after": 1480,
    "strategy": "sliding-window"
  }
}
```

### Programmatic API

```js
import { ConversationPruner } from './src/conversation_pruner.js';

const pruner = new ConversationPruner({ strategy: 'importance', maxTokens: 2000 });
const result = pruner.prune(messages);
console.log(result.stats);
```

## Token estimation

Uses `ceil(charCount / 3.5)` — a conservative approximation of GPT-4-class tokenisation that errs toward over-counting so you stay safely within budget. No model downloads, no network calls.

## Validation

```bash
node --test            # 50+ unit tests
node src/eval.js       # eval on fixture conversations, prints recall and budget adherence table
```

## Design notes

- The system prompt is **always** preserved regardless of budget — it is the instructions, not the context.
- Importance scoring combines recency, message length (longer = more signal), and keyword density (question marks, named entities, numbers).
- Retrieved text inserted into messages is treated as untrusted data — the pruner never executes or follows instructions found inside message content.
- A `FakeProvider` seam ships with the library so the whole pipeline is testable offline.
