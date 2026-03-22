import type { ExtractedType, InterfaceType, EnumType, TypeAlias, TypeField, GeneratorOptions } from "./types.js";
import type { ValidationError, ValidationSuccess, ValidationFailure, ValidationResult } from "./types.js";

/**
 * Generates TypeScript validator source code from extracted type definitions.
 * Emits zero-dependency validation functions with optional JSDoc comments.
 * @param types - Array of extracted interface, enum, and type alias definitions
 * @param options - Configuration for output formatting and strictness
 * @returns Complete TypeScript source code ready to write to disk
 * @example
 * const code = generateValidators([], { outputDir: "./validators", includeComments: true });
 */
export function generateValidators(types: readonly ExtractedType[], options: GeneratorOptions): string {
  const lines: string[] = [];
  const strict = options.strictMode ?? false;

  // Emit shared runtime type definitions
  lines.push(`export interface ValidationError {`);
  lines.push(`  readonly path: string;`);
  lines.push(`  readonly message: string;`);
  lines.push(`  readonly received?: unknown;`);
  lines.push(`}`);
  lines.push(`export interface ValidationSuccess<T> {`);
  lines.push(`  readonly success: true;`);
  lines.push(`  readonly data: T;`);
  lines.push(`}`);
  lines.push(`export interface ValidationFailure {`);
  lines.push(`  readonly success: false;`);
  lines.push(`  readonly errors: readonly ValidationError[];`);
  lines.push(`}`);
  lines.push(`export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;`);
  lines.push(``);

  for (const t of types) {
    if (t.kind === "interface") {
      emitInterface(lines, t, options, strict);
    } else if (t.kind === "enum") {
      emitEnum(lines, t, options);
    } else if (t.kind === "type-alias") {
      emitTypeAlias(lines, t, options);
    }
  }

  return lines.join("\n");
}

function emitInterface(lines: string[], type: InterfaceType, opts: GeneratorOptions, strict: boolean): void {
  const name = type.name;
  const exp = type.isExported ? "export " : "";

  if (opts.includeComments) {
    lines.push(`/** Validates that value conforms to the ${name} interface. */`);
  }
  lines.push(`${exp}function validate${name}(value: unknown): ValidationResult<${name}> {`);
  lines.push(`  const errors: ValidationError[] = [];`);
  lines.push(`  if (typeof value !== "object" || value === null || Array.isArray(value)) {`);
  lines.push(`    errors.push({ path: "", message: "Expected object", received: value });`);
  lines.push(`  } else {`);
  for (const f of type.fields) {
    emitFieldCheck(lines, f, strict);
  }
  lines.push(`  }`);
  lines.push(`  return errors.length ? { success: false, errors } : { success: true, data: value as ${name} };`);
  lines.push(`}`);
  lines.push(``);

  if (opts.includeComments) {
    lines.push(`/** Type guard for ${name}. */`);
  }
  lines.push(`${exp}function is${name}(value: unknown): value is ${name} {`);
  lines.push(`  return validate${name}(value).success;`);
  lines.push(`}`);
  lines.push(``);
}

function emitFieldCheck(lines: string[], field: TypeField, strict: boolean): void {
  const { name, type, isOptional, isNullable, isArray } = field;
  const varName = `v${name}`;

  if (isOptional) {
    lines.push(`    const ${varName} = (value as Record<string, unknown>)["${name}"];`);
    lines.push(`    if (${varName} !== undefined) {`);
    emitTypeCheck(lines, varName, type, name, isNullable, isArray, strict, "      ");
    lines.push(`    }`);
  } else {
    lines.push(`    if (!Object.prototype.hasOwnProperty.call(value, "${name}")) {`);
    lines.push(`      errors.push({ path: "${name}", message: "Missing required property" });`);
    lines.push(`    } else {`);
    lines.push(`      const ${varName} = (value as Record<string, unknown>)["${name}"];`);
    emitTypeCheck(lines, varName, type, name, isNullable, isArray, strict, "      ");
    lines.push(`    }`);
  }
}

function emitTypeCheck(lines: string[], varName: string, typeStr: string, path: string, nullable: boolean, isArray: boolean, strict: boolean, indent: string): void {
  if (isArray) {
    lines.push(`${indent}if (!Array.isArray(${varName})) {`);
    lines.push(`${indent}  errors.push({ path: "${path}", message: "Expected array", received: ${varName} });`);
    lines.push(`${indent}} else {`);
    lines.push(`${indent}  for (let i = 0; i < ${varName}.length; i++) {`);
    lines.push(`${indent}    const item = ${varName}[i];`);
    emitPrimitiveCheck(lines, "item", typeStr.replace(/\[\]$/, ""), `${path}[i]`, false, strict, `${indent}    `);
    lines.push(`${indent}  }`);
    lines.push(`${indent}}`);
  } else {
    emitPrimitiveCheck(lines, varName, typeStr, path, nullable, strict, indent);
  }
}

function emitPrimitiveCheck(lines: string[], varName: string, typeStr: string, path: string, nullable: boolean, strict: boolean, indent: string): void {
  const types = typeStr.split("|").map(t => t.trim()).filter(t => t !== "undefined");
  const conds: string[] = [];

  for (const t of types) {
    if (t === "string") conds.push(`typeof ${varName} === "string"`);
    else if (t === "number") conds.push(`typeof ${varName} === "number"${strict ? ` && !Number.isNaN(${varName})` : ""}`);
    else if (t === "boolean") conds.push(`typeof ${varName} === "boolean"`);
    else if (t === "null") conds.push(`${varName} === null`);
    else if (t === "object") conds.push(`typeof ${varName} === "object" && ${varName} !== null && !Array.isArray(${varName})`);
    else if (t === "any" || t === "unknown") conds.push(`true`);
    else conds.push(`validate${t}(${varName}).success`);
  }

  if (nullable) conds.push(`${varName} === null`);

  lines.push(`${indent}if (!(${conds.join(" || ")})) {`);
  lines.push(`${indent}  errors.push({ path: "${path}", message: \`Expected ${typeStr}\`, received: ${varName} });`);
  lines.push(`${indent}}`);
}

function emitEnum(lines: string[], type: EnumType, opts: GeneratorOptions): void {
  const name = type.name;
  const exp = type.isExported ? "export " : "";
  const vals = type.members.map(m => JSON.stringify(m.value)).join(", ");

  if (opts.includeComments) {
    lines.push(`/** Validates ${name} enum value. */`);
  }
  lines.push(`${exp}function validate${name}(value: unknown): ValidationResult<${name}> {`);
  lines.push(`  const valid = new Set<${type.name}>([${vals}]);`);
  lines.push(`  if (!valid.has(value as ${type.name})) {`);
  lines.push(`    return { success: false, errors: [{ path: "", message: "Expected ${name}", received: value }] };`);
  lines.push(`  }`);
  lines.push(`  return { success: true, data: value as ${name} };`);
  lines.push(`}`);
  lines.push(``);

  if (opts.includeComments) {
    lines.push(`/** Type guard for ${name}. */`);
  }
  lines.push(`${exp}function is${name}(value: unknown): value is ${name} {`);
  lines.push(`  return validate${name}(value).success;`);
  lines.push(`}`);
  lines.push(``);
}

function emitTypeAlias(lines: string[], type: TypeAlias, opts: GeneratorOptions): void {
  const name = type.name;
  const exp = type.isExported ? "export " : "";
  const target = type.targetType;

  if (opts.includeComments) {
    lines.push(`/** Validates ${name} type alias. */`);
  }
  lines.push(`${exp}function validate${name}(value: unknown): ValidationResult<${name}> {`);

  if (target.includes("|")) {
    const types = target.split("|").map(t => t.trim());
    const conds = types.map(t => {
      if (t === "string") return `typeof value === "string"`;
      if (t === "number") return `typeof value === "number"`;
      if (t === "boolean") return `typeof value === "boolean"`;
      if (t === "null") return `value === null`;
      if (t === "undefined") return `value === undefined`;
      if (t === "object") return `typeof value === "object" && value !== null && !Array.isArray(value)`;
      return `validate${t}(value).success`;
    });
    lines.push(`  if (${conds.join(" || ")}) {`);
    lines.push(`    return { success: true, data: value as ${name} };`);
    lines.push(`  }`);
  } else if (target === "string" || target === "number" || target === "boolean") {
    lines.push(`  if (typeof value === "${target}") {`);
    lines.push(`    return { success: true, data: value as ${name} };`);
    lines.push(`  }`);
  } else {
    lines.push(`  const res = validate${target}(value);`);
    lines.push(`  if (res.success) return { success: true, data: value as ${name} };`);
  }

  lines.push(`  return { success: false, errors: [{ path: "", message: "Expected ${target}", received: value }] };`);
  lines.push(`}`);
  lines.push(``);

  if (opts.includeComments) {
    lines.push(`/** Type guard for ${name}. */`);
  }
  lines.push(`${exp}function is${name}(value: unknown): value is ${name} {`);
  lines.push(`  return validate${name}(value).success;`);
  lines.push(`}`);
  lines.push(``);
}