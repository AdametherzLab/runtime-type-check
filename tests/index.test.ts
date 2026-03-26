import { describe, it, expect } from "bun:test";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { extractFromFiles, generateValidators } from "../src/index";
import type { ExtractedType, GeneratorOptions, InterfaceType } from "../src/index";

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
});
