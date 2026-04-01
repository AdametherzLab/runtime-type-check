import type { ExtractedType, InterfaceType, EnumType, TypeAlias, TypeField, GeneratorOptions, UtilityType } from "./types.js";
import type { ValidationError, ValidationSuccess, ValidationFailure, ValidationResult } from "./types.js";

/**
 * Generates TypeScript validator source code from extracted type definitions.
 * Emits zero-dependency validation functions with optional JSDoc comments.
 * @param types - Array of extracted interface, enum, type alias, and utility type definitions
 * @param options - Configuration for output formatting and strictness
 * @returns Complete TypeScript source code ready to write to disk
 * @example
 * const code = generateValidators([], { outputDir: "./validators", includeComments: true });
 */
export function generateValidators(types: readonly ExtractedType[], options: GeneratorOptions): string {
  const lines: string[] = [];
  const strict = options.strictMode ?? false;
  
  // Build type map for resolving utility types
  const typeMap = new Map<string, ExtractedType>();
  for (const t of types) {
    typeMap.set(t.name, t);
  }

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
    } else if (t.kind === "utility") {
      emitUtilityType(lines, t, options, strict, typeMap);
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

function emitUtilityType(lines: string[], type: UtilityType, opts: GeneratorOptions, strict: boolean, typeMap: Map<string, ExtractedType>): void {
  const name = type.name;
  const exp = type.isExported ? "export " : "";
  
  if (type.utility === "Partial") {
    const baseTypeName = type.typeArgs[0];
    const baseType = typeMap.get(baseTypeName);
    
    if (baseType?.kind === "interface") {
      // Generate partial validator by making all fields optional
      const partialInterface: InterfaceType = {
        kind: "interface",
        name: type.name,
        fields: baseType.fields.map(f => ({ ...f, isOptional: true })),
        isExported: type.isExported
      };
      if (opts.includeComments) {
        lines.push(`/** Validates ${name} as Partial<${baseTypeName}>. */`);
      }
      emitInterface(lines, partialInterface, opts, strict);
      return;
    }
  } else if (type.utility === "Required") {
    const baseTypeName = type.typeArgs[0];
    const baseType = typeMap.get(baseTypeName);
    
    if (baseType?.kind === "interface") {
      // Generate required validator by making all fields required
      const requiredInterface: InterfaceType = {
        kind: "interface",
        name: type.name,
        fields: baseType.fields.map(f => ({ ...f, isOptional: false })),
        isExported: type.isExported
      };
      if (opts.includeComments) {
        lines.push(`/** Validates ${name} as Required<${baseTypeName}>. */`);
      }
      emitInterface(lines, requiredInterface, opts, strict);
      return;
    }
  } else if (type.utility === "Readonly") {
    const baseTypeName = type.typeArgs[0];
    const baseType = typeMap.get(baseTypeName);
    
    if (baseType?.kind === "interface") {
      // Readonly doesn't affect runtime validation, just reuse base type structure
      const readonlyInterface: InterfaceType = {
        kind: "interface",
        name: type.name,
        fields: baseType.fields,
        isExported: type.isExported
      };
      if (opts.includeComments) {
        lines.push(`/** Validates ${name} as Readonly<${baseTypeName}>. */`);
      }
      emitInterface(lines, readonlyInterface, opts, strict);
      return;
    }
  } else if (type.utility === "Pick" || type.utility === "Omit") {
    const baseTypeName = type.typeArgs[0];
    const keysArg = type.typeArgs[1];
    const baseType = typeMap.get(baseTypeName);
    
    if (baseType?.kind === "interface") {
      // Parse keys from "id" | "name" format (handle quoted strings)
      const keys = keysArg.split("|").map(k => k.trim().replace(/^["']|["']$/g, ""));
      
      let fields = baseType.fields;
      if (type.utility === "Pick") {
        fields = fields.filter(f => keys.includes(f.name));
      } else { // Omit
        fields = fields.filter(f => !keys.includes(f.name));
      }
      
      const filteredInterface: InterfaceType = {
        kind: "interface",
        name: type.name,
        fields,
        isExported: type.isExported
      };
      if (opts.includeComments) {
        lines.push(`/** Validates ${name} as ${type.utility}<${baseTypeName}, ${keysArg}>. */`);
      }
      emitInterface(lines, filteredInterface, opts, strict);
      return;
    }
  } else if (type.utility === "Record") {
    const keyType = type.typeArgs[0];
    const valueType = type.typeArgs[1];
    
    if (opts.includeComments) {
      lines.push(`/** Validates ${name} as Record<${keyType}, ${valueType}>. */`);
    }
    lines.push(`${exp}function validate${name}(value: unknown): ValidationResult<${name}> {`);
    lines.push(`  const errors: ValidationError[] = [];`);
    lines.push(`  if (typeof value !== "object" || value === null || Array.isArray(value)) {`);
    lines.push(`    errors.push({ path: "", message: "Expected object", received: value });`);
    lines.push(`  } else {`);
    lines.push(`    for (const key of Object.keys(value)) {`);
    lines.push(`      const val = (value as Record<string, unknown>)[key];`);
    emitTypeCheck(lines, "val", valueType, "${key}", false, false, strict, "      ");
    lines.push(`    }`);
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
    return;
  }
  
  // Fallback: treat as type alias referencing the first type argument
  emitTypeAlias(lines, {
    kind: "type-alias",
    name: type.name,
    targetType: type.typeArgs[0] || "unknown",
    isExported: type.isExported
  }, opts);
}
