import * as path from "path";
import * as fs from "fs";
import type { CLIOptions, GeneratorOptions, ExtractedType } from "./types.js";
import { extractTypesFromFiles } from "./extractor.js";
import { generateValidators } from "./codegen.js";

const VERSION = "1.0.0";

/**
 * Parse command line arguments and execute type extraction and validator generation.
 * @param args - Command line arguments (typically process.argv.slice(2))
 * @returns Promise that resolves when generation completes (never resolves in watch mode until SIGINT)
 * @throws {Error} If required arguments are missing or file operations fail
 * @example
 * await runCLI(["--input", "./src/types/*.ts", "--output", "./generated"]);
 */
export async function runCLI(args: readonly string[]): Promise<void> {
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`runtime-type-check v${VERSION}

Usage: runtime-type-check [options]

Options:
  --input <pattern>      Glob pattern(s) for TypeScript files (comma-separated)
  --output <dir>         Output directory for generated validators
  --watch, -w            Watch files and regenerate on changes
  --include-jsdoc        Include JSDoc comments in generated validators
  --strict-null-checks   Enable strict null checking in validation
  --help, -h             Show this help message
  --version, -v          Show version number`);
    return;
  }

  if (args.includes("--version") || args.includes("-v")) {
    console.log(VERSION);
    return;
  }

  const options = parseArgs(args);
  
  if (options.input.length === 0) {
    throw new Error("No input patterns specified. Use --input <glob-pattern>");
  }
  if (!options.output) {
    throw new Error("No output directory specified. Use --output <path>");
  }

  const outputDir = path.resolve(options.output);
  ensureDirectory(outputDir);
  
  const outputFile = path.join(outputDir, `validators${options.fileExtension ?? ".ts"}`);
  const isFirstRun = !fs.existsSync(outputFile);

  const regenerate = async (): Promise<void> => {
    try {
      console.log(`Scanning: ${options.input.join(", ")}`);
      const types: readonly ExtractedType[] = await extractTypesFromFiles(options.input);
      
      if (types.length === 0) {
        console.warn("No types found in input files");
        return;
      }

      const code = generateValidators(types, {
        outputDir,
        includeComments: options.includeComments,
        strictMode: options.strictMode,
        fileExtension: options.fileExtension,
      });

      fs.writeFileSync(outputFile, code, "utf-8");
      console.log(`✓ Generated ${types.length} validators → ${path.relative(process.cwd(), outputFile)}`);
      
      if (isFirstRun) {
        printIntegrationInstructions(outputFile);
      }
    } catch (err) {
      console.error("Generation failed:", (err as Error).message);
      if (!options.watch) throw err;
    }
  };

  await regenerate();

  if (options.watch) {
    setupWatchers(options.input, regenerate);
    await new Promise<void>(() => {}); // Keep alive in watch mode
  }
}

function parseArgs(args: readonly string[]): CLIOptions & GeneratorOptions & { watch: boolean } {
  const input: string[] = [];
  let output = "";
  let watch = false;
  let includeComments = false;
  let strictMode = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const next = args[i + 1];

    if ((arg === "--input" || arg === "-i") && next) {
      input.push(...next.split(",").map(s => s.trim()));
      i++;
    } else if ((arg === "--output" || arg === "-o") && next) {
      output = next;
      i++;
    } else if (arg === "--watch" || arg === "-w") {
      watch = true;
    } else if (arg === "--include-jsdoc") {
      includeComments = true;
    } else if (arg === "--strict-null-checks") {
      strictMode = true;
    } else if (arg.startsWith("--input=")) {
      input.push(...arg.slice(8).split(",").map(s => s.trim()));
    } else if (arg.startsWith("--output=")) {
      output = arg.slice(9);
    }
  }

  return {
    input,
    output,
    watch,
    includeComments,
    strictMode,
    fileExtension: ".ts",
  } satisfies CLIOptions & GeneratorOptions & { watch: boolean };
}

function ensureDirectory(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function printIntegrationInstructions(outputPath: string): void {
  const relativePath = path.relative(process.cwd(), outputPath);
  console.log(`
╔════════════════════════════════════════════════════════╗
║  Integration Instructions                              ║
╠════════════════════════════════════════════════════════╣
║  Import validators:                                    ║
║    import { isUser } from './${relativePath}';         ║
║                                                        ║
║  Use at runtime boundaries:                            ║
║    if (isUser(data)) {                                 ║
║      // TypeScript narrows data to User type           ║
║    }                                                   ║
╚════════════════════════════════════════════════════════╝
`);
}

function setupWatchers(patterns: readonly string[], callback: () => Promise<void>): void {
  console.log("👀 Watching for changes (Press Ctrl+C to stop)...");
  
  const watchedDirs = new Set(patterns.map(p => path.resolve(path.dirname(p))));
  
  for (const dir of watchedDirs) {
    if (!fs.existsSync(dir)) continue;
    
    fs.watch(dir, { recursive: true }, (eventType, filename) => {
      if (typeof filename === "string" && filename.endsWith(".ts")) {
        console.log(`\n[${new Date().toLocaleTimeString()}] ${filename} changed`);
        callback().catch(err => console.error("Watcher callback failed:", err));
      }
    });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCLI(process.argv.slice(2)).catch(err => {
    console.error("Fatal error:", err.message);
    process.exit(1);
  });
}