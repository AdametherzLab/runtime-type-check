/**
 * @fileoverview Core type definitions for runtime-type-check.
 * Defines data structures for extracted types, code generation options,
 * CLI configuration, and validation results.
 */

/** Represents a single field within an interface or object type. */
export interface TypeField {
  /** Property name as declared in the source code. */
  readonly name: string;
  /** TypeScript type expression as a string (e.g., "string", "User | null"). */
  readonly type: string;
  /** Whether the property is optional (declared with `?`). */
  readonly isOptional: boolean;
  /** Whether the property accepts null values. */
  readonly isNullable: boolean;
  /** Whether the property is an array type. */
  readonly isArray: boolean;
  /** Whether the property is marked as readonly. */
  readonly isReadonly: boolean;
}

/** Member of an enum declaration with its associated value. */
export interface EnumMember {
  /** Member identifier name. */
  readonly name: string;
  /** Assigned value (string or number). */
  readonly value: string | number;
}

/** Extracted interface declaration from source code. */
export interface InterfaceType {
  readonly kind: 'interface';
  /** Interface name. */
  readonly name: string;
  /** Fields defined in the interface body. */
  readonly fields: readonly TypeField[];
  /** Whether the interface is exported from its module. */
  readonly isExported: boolean;
}

/** Extracted type alias declaration from source code. */
export interface TypeAlias {
  readonly kind: 'type-alias';
  /** Type alias name. */
  readonly name: string;
  /** The underlying type expression as a string. */
  readonly targetType: string;
  /** Whether the type alias is exported from its module. */
  readonly isExported: boolean;
}

/** Extracted enum declaration from source code. */
export interface EnumType {
  readonly kind: 'enum';
  /** Enum name. */
  readonly name: string;
  /** Enum members. */
  readonly members: readonly EnumMember[];
  /** Whether declared as a const enum. */
  readonly isConst: boolean;
  /** Whether the enum is exported from its module. */
  readonly isExported: boolean;
}

/** Extracted utility type declaration (Partial<T>, Readonly<T>, Pick<T, K>, etc.). */
export interface UtilityType {
  readonly kind: 'utility';
  /** Utility type alias name. */
  readonly name: string;
  /** The utility type constructor (Partial, Readonly, Pick, Omit, Required, Record). */
  readonly utility: 'Partial' | 'Readonly' | 'Pick' | 'Omit' | 'Required' | 'Record' | 'Exclude' | 'Extract' | 'NonNullable';
  /** Type arguments as strings (e.g., ["User"] for Partial<User> or ["User", "id" | "name"] for Pick<User, "id" | "name">). */
  readonly typeArgs: readonly string[];
  /** Whether the type alias is exported from its module. */
  readonly isExported: boolean;
}

/**
 * Discriminated union representing all extractable type constructs.
 * Parsed from TypeScript source files to drive validator code generation.
 */
export type ExtractedType = InterfaceType | TypeAlias | EnumType | UtilityType;

/** Configuration options for validator code generation. */
export interface GeneratorOptions {
  /** Output directory for generated validator files. */
  readonly outputDir: string;
  /** File extension for generated files (default: ".ts"). */
  readonly fileExtension?: string;
  /** Whether to include JSDoc comments in generated validators. */
  readonly includeComments?: boolean;
  /** Whether to generate strict validators (no implicit type coercion). */
  readonly strictMode?: boolean;
}

/** Command-line interface configuration options. */
export interface CLIOptions {
  /** Glob patterns or file paths to scan for type definitions. */
  readonly input: readonly string[];
  /** Output directory for generated validators. */
  readonly output: string;
  /** Watch input files for changes and regenerate automatically. */
  readonly watch?: boolean;
  /** Path to configuration file. */
  readonly config?: string;
  /** Enable verbose logging output. */
  readonly verbose?: boolean;
}

/** Single validation error with property path and description. */
export interface ValidationError {
  /** Dot-notation path to the invalid property (e.g., "user.address.zip"). */
  readonly path: string;
  /** Human-readable error description. */
  readonly message: string;
  /** Actual value received at runtime (for debugging). */
  readonly received?: unknown;
}

/** Successful validation result containing validated data. */
export interface ValidationSuccess<T> {
  readonly success: true;
  /** Validated and typed data. */
  readonly data: T;
}

/** Failed validation result containing validation errors. */
export interface ValidationFailure {
  readonly success: false;
  /** Non-empty list of validation errors encountered. */
  readonly errors: readonly ValidationError[];
}

/**
 * Result of executing a generated validator function.
 * Discriminated union with `success` boolean flag.
 */
export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;
