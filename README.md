[![CI](https://github.com/AdametherzLab/runtime-type-check/actions/workflows/ci.yml/badge.svg)](https://github.com/AdametherzLab/runtime-type-check/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

# runtime-type-check 🔍

## Features

- ✅ **Zero Dependencies** — Generated validators use plain TypeScript/JavaScript with no external libraries
- ✅ **Interface-First** — Write standard TypeScript interfaces; validators are generated as build artifacts
- ✅ **Tiny Bundles** — No runtime validation library overhead; tree-shakeable to ~0 bytes when unused
- ✅ **CLI & Programmatic API** — Flexible integration into build pipelines, pre-commit hooks, or custom tooling
- ✅ **Strict Type Safety** — Built with TypeScript strict mode; catches edge cases at generation time

## Installation

```bash
# npm
npm install --save-dev @adametherzlab/runtime-type-check

# Bun
bun add --dev @adametherzlab/runtime-type-check
```

## Quick Start

```typescript
// src/models.ts
export interface User {
  id: string;
  email: string;
  age: number;
  isAdmin?: boolean;
}
```

Generate validators via CLI:

```bash
npx runtime-type-check --input "./src/models.ts" --output "./generated"
```

```typescript
import { validateUser } from './generated/validators.js';
import type { User } from './models.js';

const unknownData: unknown = fetchUserFromAPI();

const result = validateUser(unknownData);
if (result.success) {
  const user: User = result.value; // Type-safe!
  console.log(user.email);
} else {
  console.error('Validation failed:', result.error);
}
```

## CLI Reference

```bash
runtime-type-check [options]
```

### Flags

| Flag | Short | Description | Default |
|------|-------|-------------|---------|
| `--input` | `-i` | Glob pattern for TypeScript source files (required) | — |
| `--output` | `-o` | Output directory for generated validators | `./validators` |
| `--watch` | `-w` | Watch input files and regenerate on changes | `false` |
| `--strict` | `-s` | Enable strict mode validation (no excess properties) | `false` |
| `--comments` | `-c` | Include JSDoc comments in generated code | `true` |
| `--help` | `-h` | Show help message | — |

### Examples

```bash
# Generate from multiple files with strict validation
npx runtime-type-check -i "src/**/*.ts" -o "./src/generated" --strict

# Watch mode for development
npx runtime-type-check -i "src/types/*.ts" -o "./validators" -w

# Disable comments for minimal bundle size
npx runtime-type-check -i "./api.ts" -o "./generated" --comments=false
```

## Programmatic API

### `extractFromFiles`

Extracts type definitions (interfaces, type aliases, enums) from TypeScript source files.

```typescript
// REMOVED external import: import { extractFromFiles } from '@adametherzlab/runtime-type-check';
import * as path from 'path';

const types = await extractFromFiles([
  path.join(__dirname, 'models.ts'),
  path.join(__dirname, 'api.ts')
]);
// Returns: readonly ExtractedType[]
```

**Parameters:**
- `filePaths` — Array of absolute or relative paths to TypeScript files

**Returns:** `Promise<readonly ExtractedType[]>` — Array of parsed type definitions

**Throws:** `TypeError` if filePaths is not an array or contains non-strings; `Error` if files cannot be read

### `generateValidators`

```typescript
// REMOVED external import: import { generateValidators } from '@adametherzlab/runtime-type-check';

const code = generateValidators(types, {
  strictMode: true,
  includeComments: true
});
// Returns: string (ready to write to file)
```

**Parameters:**
- `types` — Array of `ExtractedType` from `extractFromFiles`
- `options` — `GeneratorOptions` configuration object

**Returns:** `string` — Complete TypeScript source code

### `runCLI`

```typescript
// REMOVED external import: import { runCLI } from '@adametherzlab/runtime-type-check';

await runCLI(['--input', './src/**/*.ts', '--output', './generated']);
```

**Parameters:**
- `args` — Array of command-line argument strings

**Returns:** `Promise<void>` — Resolves when complete (never resolves in watch mode until SIGINT)

## Configuration

### `GeneratorOptions`

| Property | Type | Description | Default |
|----------|------|-------------|---------|
| `outputDir` | `string` | Target directory for file output (CLI only) | `'./validators'` |
| `includeComments` | `boolean` | Include JSDoc comments in generated validators | `true` |
| `strictMode` | `boolean` | Reject objects with excess properties not in interface | `false` |

## Build Pipeline Integration

### package.json Scripts

```json
{
  "scripts": {
    "generate:validators": "runtime-type-check --input 'src/types/**/*.ts' --output './src/generated'",
    "prebuild": "npm run generate:validators",
    "predev": "npm run generate:validators",
    "build": "tsc",
    "dev": "npm run generate:validators && bun run --watch src/index.ts"
  }
}
```

### Pre-commit Hooks

Use with [Husky](https://typicode.github.io/husky/) to ensure validators are always up-to-date:

```bash
# .husky/pre-commit
npm run generate:validators
git add src/generated/
```

### Watch Mode for Development

During active development, use watch mode to regenerate automatically:

```bash
runtime-type-check -i "src/types/*.ts" -o "./generated" --watch
```

## Comparison

Why choose runtime-type-check over schema-first libraries?

| Feature | runtime-type-check | Zod | io-ts | Yup |
|---------|-------------------|-----|-------|-----|
| **Dependencies** | Zero | 1+ | 2+ (fp-ts) | 1+ |
| **Schema Definition** | TypeScript interfaces | Zod schemas | io-ts codecs | Yup schemas |
| **Runtime Overhead** | None (generated code) | ~10KB+ | ~15KB+ | ~20KB+ |
| **Bundle Size Impact** | ~0 bytes (tree-shaken) | Library included | Library included | Library included |
| **Build Step** | Required (generation) | Optional | Optional | Optional |
| **Type Safety** | Native TypeScript | Good | Excellent | Good |
| **Learning Curve** | Low (just TypeScript) | Medium | High (FP concepts) | Low |

**The Bottom Line:** If you want to write normal TypeScript interfaces and get runtime validation without bloating your bundle or learning a new schema DSL, this is your tool.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, testing instructions, and contribution guidelines.

## License

MIT (c) [AdametherzLab](https://github.com/AdametherzLab)