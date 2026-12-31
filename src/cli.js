#!/usr/bin/env node
/**
 * cli.js — trim a conversation JSON file to a token budget.
 *
 * Usage:
 *   node src/cli.js [options] [file]
 *   cat conversation.json | node src/cli.js [options]
 *
 * Options:
 *   --strategy   sliding-window | importance | budget-aware  (default: sliding-window)
 *   --max-tokens <n>                                          (default: 4096)
 *   --stats-only                                              print only the stats object
 *   --help
 */

import { readFileSync } from 'node:fs';
import { ConversationPruner } from './conversation_pruner.js';

function usage() {
  process.stdout.write(`
Usage: node src/cli.js [--strategy <name>] [--max-tokens <n>] [--stats-only] [file]

Strategies: sliding-window (default), importance, budget-aware
Options:
  --strategy    <name>  pruning strategy
  --max-tokens  <n>     token budget (default: 4096)
  --stats-only          print only the stats, not the full pruned messages
  --help                show this help

If no file is given, reads from stdin.
`.trimStart());
}

function parseArgs(argv) {
  const args = { strategy: 'sliding-window', maxTokens: 4096, statsOnly: false, file: null };
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case '--help':
        usage();
        process.exit(0);
        break;
      case '--stats-only':
        args.statsOnly = true;
        break;
      case '--strategy':
        args.strategy = argv[++i];
        break;
      case '--max-tokens':
        args.maxTokens = Number(argv[++i]);
        if (!Number.isFinite(args.maxTokens) || args.maxTokens < 1) {
          process.stderr.write(`Error: --max-tokens must be a positive integer\n`);
          process.exit(1);
        }
        break;
      default:
        if (argv[i] === '-' || !argv[i].startsWith('-')) {
          args.file = argv[i] === '-' ? null : argv[i]; // '-' means stdin
        } else {
          process.stderr.write(`Unknown option: ${argv[i]}\n`);
          process.exit(1);
        }
    }
  }
  return args;
}

function readInput(file) {
  if (file) {
    return readFileSync(file, 'utf8');
  }
  if (process.stdin.isTTY) {
    usage();
    process.exit(1);
  }
  return readFileSync('/dev/stdin', 'utf8');
}

const args = parseArgs(process.argv.slice(2));

let raw;
try {
  raw = readInput(args.file);
} catch (err) {
  process.stderr.write(`Error reading input: ${err.message}\n`);
  process.exit(1);
}

let messages;
try {
  messages = JSON.parse(raw);
} catch {
  process.stderr.write('Error: input is not valid JSON\n');
  process.exit(1);
}

let result;
try {
  const pruner = new ConversationPruner({ strategy: args.strategy, maxTokens: args.maxTokens });
  result = pruner.prune(messages);
} catch (err) {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
}

if (args.statsOnly) {
  process.stdout.write(JSON.stringify(result.stats, null, 2) + '\n');
} else {
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}
