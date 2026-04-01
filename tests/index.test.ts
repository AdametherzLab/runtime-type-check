import { describe, it, expect } from "bun:test";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { extractFromFiles, generateValidators } from "../src/index";
import type { ExtractedType, GeneratorOptions, InterfaceType, UtilityType } from "../src/index";

describe("runtime-type-check public API", () => {
  it("extractFromFiles throws TypeError when filePaths is not an array", async () => {
    await expect(extractFromFiles("invalid" as unknown as string[])).rejects.toThrow(TypeError);
    await expect(extractFromFiles("invalid" as unknown as string[])).rejects.toThrow("Expected filePaths to be an array");
  });

  it("extractFromFiles throws Error when filePaths is empty", async () => {
    await expect(extractFromFiles([])).rejects.toThrow(Error);
    await expect(extractFromFiles([])).rejects.toThrow("At least one file path must be provided");
  });

  it("extractFromFiles extracts interface fields with optional modifiers correctly", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-test-"));
    const testFile = path.join(tempDir, "types.ts");

    fs.writeFileSync(testFile, `
      export interface Config {
        host: string;
        port: number;
        debug?: boolean;
      }
    `);

    try {
      const types = await extractFromFiles([testFile]);
      expect(types.length).toBe(1);
      expect(types[0].kind).toBe("interface");
      expect(types[0].name).toBe("Config");

      if (types[0].kind === "interface") {
        expect(types[0].fields.length).toBe(3);
        expect(types[0].fields[0].name).toBe("host");
        expect(types[0].fields[0].isOptional).toBe(false);
        expect(types[0].fields[2].name).toBe("debug");
        expect(types[0].fields[2].isOptional).toBe(true);
      }
    } finally {
      fs.unlinkSync(testFile);
      fs.rmdirSync(tempDir);
    }
  });

  it("generateValidators throws TypeError when types parameter is not an array", () => {
    const options: GeneratorOptions = {
      outputDir: os.tmpdir(),
      includeComments: false,
      strictMode: false
    };

    expect(() => generateValidators(null as unknown as ExtractedType[], options)).toThrow(TypeError);
    expect(() => generateValidators("invalid" as unknown as ExtractedType[], options)).toThrow("Expected types to be an array");
  });

  it("generateValidators produces code containing validate and type guard functions", () => {
    const mockInterface: InterfaceType = {
      kind: "interface",
      name: "Session",
      fields: [
        { name: "token", type: "string", isOptional: false, isNullable: false, isArray: false, isReadonly: false }
      ],
      isExported: true
    };

    const options: GeneratorOptions = {
      outputDir: os.tmpdir(),
      includeComments: false,
      strictMode: false
    };

    const result = generateValidators([mockInterface], options);
    expect(result).toBeDefined();

    const code = typeof result === "string" ? result : (result as { outputCode: string }).outputCode;
    expect(code).toContain("validateSession");
    expect(code).toContain("isSession");
    expect(code).toContain("ValidationResult");
  });

  it("extractFromFiles extracts enum declarations", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-enum-"));
    const testFile = path.join(tempDir, "enums.ts");

    fs.writeFileSync(testFile, `
      export enum Status {
        Active = "active",
        Inactive = "inactive",
        Pending = "pending"
      }
    `);

    try {
      const types = await extractFromFiles([testFile]);
      expect(types.length).toBe(1);
      expect(types[0].kind).toBe("enum");
      expect(types[0].name).toBe("Status");

      if (types[0].kind === "enum") {
        expect(types[0].members.length).toBe(3);
        expect(types[0].members[0].name).toBe("Active");
        expect(types[0].members[0].value).toBe("active");
        expect(types[0].isExported).toBe(true);
      }
    } finally {
      fs.unlinkSync(testFile);
      fs.rmdirSync(tempDir);
    }
  });

  it("extractFromFiles extracts type aliases", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-alias-"));
    const testFile = path.join(tempDir, "aliases.ts");

    fs.writeFileSync(testFile, `
      export type ID = string | number;
    `);

    try {
      const types = await extractFromFiles([testFile]);
      expect(types.length).toBe(1);
      expect(types[0].kind).toBe("type-alias");
      expect(types[0].name).toBe("ID");

      if (types[0].kind === "type-alias") {
        expect(types[0].targetType).toContain("string");
        expect(types[0].targetType).toContain("number");
        expect(types[0].isExported).toBe(true);
      }
    } finally {
      fs.unlinkSync(testFile);
      fs.rmdirSync(tempDir);
    }
  });

  it("generateValidators emits strict NaN checks when strictMode is enabled", () => {
    const mockInterface: InterfaceType = {
      kind: "interface",
      name: "Measurement",
      fields: [
        { name: "value", type: "number", isOptional: false, isNullable: false, isArray: false, isReadonly: false }
      ],
      isExported: true
    };

    const options: GeneratorOptions = {
      outputDir: os.tmpdir(),
      includeComments: true,
      strictMode: true
    };

    const code = generateValidators([mockInterface], options);
    expect(code).toContain("isNaN");
    expect(code).toContain("validateMeasurement");
    expect(code).toContain("Validates that value conforms to the Measurement interface");
  });

  it("extractFromFiles extracts utility types like Partial<T>", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-utility-"));
    const testFile = path.join(tempDir, "utility.ts");

    fs.writeFileSync(testFile, `
      export interface User {
        id: number;
        name: string;
        email?: string;
      }
      
      export type PartialUser = Partial<User>;
    `);

    try {
      const types = await extractFromFiles([testFile]);
      expect(types.length).toBe(2);
      
      const utilityType = types.find(t => t.name === "PartialUser");
      expect(utilityType).toBeDefined();
      expect(utilityType?.kind).toBe("utility");
      
      if (utilityType?.kind === "utility") {
        expect(utilityType.utility).toBe("Partial");
        expect(utilityType.typeArgs).toContain("User");
      }
    } finally {
      fs.unlinkSync(testFile);
      fs.rmdirSync(tempDir);
    }
  });

  it("generateValidators produces correct validators for Partial<T>", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-partial-"));
    const testFile = path.join(tempDir, "partial.ts");

    fs.writeFileSync(testFile, `
      export interface Product {
        id: number;
        name: string;
        price: number;
      }
      
      export type PartialProduct = Partial<Product>;
    `);

    try {
      const types = await extractFromFiles([testFile]);
      const options: GeneratorOptions = {
        outputDir: os.tmpdir(),
        includeComments: false,
        strictMode: false
      };

      const code = generateValidators(types, options);
      expect(code).toContain("validatePartialProduct");
      expect(code).toContain("isPartialProduct");
      // Partial makes all fields optional, so no "Missing required property" checks should exist for PartialProduct
      const partialProductSection = code.split("validatePartialProduct")[1]?.split("function")[0] || "";
      expect(partialProductSection).not.toContain("Missing required property");
    } finally {
      fs.unlinkSync(testFile);
      fs.rmdirSync(tempDir);
    }
  });

  it("generateValidators produces correct validators for Pick<T, K> and Omit<T, K>", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-pick-omit-"));
    const testFile = path.join(tempDir, "pick-omit.ts");

    fs.writeFileSync(testFile, `
      export interface Employee {
        id: number;
        name: string;
        salary: number;
        department: string;
      }
      
      export type EmployeePublic = Pick<Employee, "id" | "name">;
      export type EmployeeSecure = Omit<Employee, "salary">;
    `);

    try {
      const types = await extractFromFiles([testFile]);
      const options: GeneratorOptions = {
        outputDir: os.tmpdir(),
        includeComments: false,
        strictMode: false
      };

      const code = generateValidators(types, options);
      
      // Check Pick validation - should only validate id and name
      expect(code).toContain("validateEmployeePublic");
      const pickSection = code.split("validateEmployeePublic")[1]?.split("validateEmployeeSecure")[0] || "";
      expect(pickSection).toContain("id");
      expect(pickSection).toContain("name");
      expect(pickSection).not.toContain("salary");
      expect(pickSection).not.toContain("department");
      
      // Check Omit validation - should validate id, name, and department but not salary
      expect(code).toContain("validateEmployeeSecure");
      const omitSection = code.split("validateEmployeeSecure")[1]?.split("function")[0] || "";
      expect(omitSection).toContain("id");
      expect(omitSection).toContain("name");
      expect(omitSection).toContain("department");
      expect(omitSection).not.toContain("salary");
    } finally {
      fs.unlinkSync(testFile);
      fs.rmdirSync(tempDir);
    }
  });

  it("generateValidators produces correct validators for Record<K, V>", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-record-"));
    const testFile = path.join(tempDir, "record.ts");

    fs.writeFileSync(testFile, `
      export type StringNumberMap = Record<string, number>;
    `);

    try {
      const types = await extractFromFiles([testFile]);
      const options: GeneratorOptions = {
        outputDir: os.tmpdir(),
        includeComments: false,
        strictMode: false
      };

      const code = generateValidators(types, options);
      expect(code).toContain("validateStringNumberMap");
      expect(code).toContain("isStringNumberMap");
      // Record should iterate over object keys
      expect(code).toContain("Object.keys");
      expect(code).toContain("for");
    } finally {
      fs.unlinkSync(testFile);
      fs.rmdirSync(tempDir);
    }
  });

  it("generateValidators handles Readonly<T> and Required<T> correctly", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-readonly-required-"));
    const testFile = path.join(tempDir, "readonly-required.ts");

    fs.writeFileSync(testFile, `
      export interface MutableConfig {
        readonly id: number;
        name?: string;
      }
      
      export type ImmutableConfig = Readonly<MutableConfig>;
      export type StrictConfig = Required<MutableConfig>;
    `);

    try {
      const types = await extractFromFiles([testFile]);
      const options: GeneratorOptions = {
        outputDir: os.tmpdir(),
        includeComments: false,
        strictMode: false
      };

      const code = generateValidators(types, options);
      
      // Readonly should generate validator (same as base)
      expect(code).toContain("validateImmutableConfig");
      
      // Required should make optional fields required
      expect(code).toContain("validateStrictConfig");
      const requiredSection = code.split("validateStrictConfig")[1]?.split("function")[0] || "";
      // The name field should be required in StrictConfig (no hasOwnProperty check for missing, but direct validation)
      expect(requiredSection).toContain("name");
    } finally {
      fs.unlinkSync(testFile);
      fs.rmdirSync(tempDir);
    }
  });
});
