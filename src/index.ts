/**
 * @module runtime-type-check
 * Public API for extracting TypeScript type definitions and generating
 * zero-dependency runtime validators.
 */

export type {
  ExtractedType,
  InterfaceType,
  TypeAlias,
  EnumType,
  TypeField,
  EnumMember,
  GeneratorOptions,
  CLIOptions,
  ValidationError,
  ValidationSuccess,
  ValidationFailure,
  ValidationResult,
  UtilityType,
} from "./types.js";

export { runCLI } from "./cli.js";

import type { ExtractedType, GeneratorOptions } from "./types.js";
import { extractTypesFromFiles } from "./extractor.js";
import { generateValidators as generateValidatorsImpl } from "./codegen.js";

/**
 * Extract type definitions from one or more TypeScript source files.
 * Wraps the internal extractor with input validation.
 * @param filePaths - Array of file paths to parse
 * @returns Extracted interfaces, type aliases, enums, and utility types
 * @throws {TypeError} If filePaths is not an array
 * @throws {Error} If filePaths is empty
 */
export async function extractFromFiles(filePaths: string[]): Promise<readonly ExtractedType[]> {
  if (!Array.isArray(filePaths)) {
    throw new TypeError("Expected filePaths to be an array");
  }
  if (filePaths.length === 0) {
    throw new Error("At least one file path must be provided");
  }
  return extractTypesFromFiles(filePaths);
}

/**
 * Generate TypeScript validator source code from extracted type definitions.
 * Wraps the internal code generator with input validation.
 * @param types - Array of extracted type definitions
 * @param options - Generator configuration
 * @returns TypeScript source code containing validator functions
 * @throws {TypeError} If types is not an array
 */
export function generateValidators(types: readonly ExtractedType[], options: GeneratorOptions): string {
  if (!Array.isArray(types)) {
    throw new TypeError("Expected types to be an array");
  }
  return generateValidatorsImpl(types, options);
}
