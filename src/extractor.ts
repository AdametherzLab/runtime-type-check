import * as ts from 'typescript';
import * as fs from 'fs';
import * as path from 'path';
import type { ExtractedType, InterfaceType, TypeField, TypeAlias, EnumType, EnumMember, UtilityType } from './types.js';

/**
 * Extracts type definitions (interfaces, type aliases, enums, utility types) from TypeScript source files.
 * This function parses the provided file paths and converts AST nodes into a structured
 * format for further processing, such as validator generation.
 *
 * @param filePaths - An array of absolute or relative paths to TypeScript source files.
 * @returns A promise that resolves to an array of `ExtractedType` objects, representing
 *          the parsed interfaces, type aliases, enums, and utility types.
 * @throws {Error} If any of the provided file paths do not exist or cannot be read.
 * @example
 * const types = await extractTypesFromFiles(["./src/models/user.ts", "./src/types/common.ts"]);
 * console.log(types);
 */
export async function extractTypesFromFiles(filePaths: readonly string[]): Promise<readonly ExtractedType[]> {
  const extractedTypes: ExtractedType[] = [];

  for (const filePath of filePaths) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    const sourceCode = await fs.promises.readFile(filePath, 'utf-8');
    const sourceFile = ts.createSourceFile(filePath, sourceCode, ts.ScriptTarget.ES2022, true);

    ts.forEachChild(sourceFile, (node) => {
      if (ts.isInterfaceDeclaration(node)) {
        extractedTypes.push(extractInterface(node));
      } else if (ts.isTypeAliasDeclaration(node)) {
        const extracted = extractTypeAlias(node);
        extractedTypes.push(extracted);
      } else if (ts.isEnumDeclaration(node)) {
        extractedTypes.push(extractEnum(node));
      }
    });
  }

  return extractedTypes;
}

/**
 * Extracts an `InterfaceType` from a TypeScript `InterfaceDeclaration` node.
 * @param node - The TypeScript AST node for an interface declaration.
 * @returns An `InterfaceType` object.
 */
function extractInterface(node: ts.InterfaceDeclaration): InterfaceType {
  const fields: TypeField[] = [];
  for (const member of node.members) {
    if (ts.isPropertySignature(member)) {
      fields.push(extractPropertySignature(member));
    }
  }

  return {
    kind: 'interface',
    name: node.name.text,
    fields,
    isExported: isNodeExported(node),
  };
}

/**
 * Extracts a `TypeField` from a TypeScript `PropertySignature` node.
 * @param node - The TypeScript AST node for a property signature.
 * @returns A `TypeField` object.
 */
function extractPropertySignature(node: ts.PropertySignature): TypeField {
  const typeString = node.type ? node.type.getText() : 'any';
  const isOptional = node.questionToken !== undefined;
  const isReadonly = node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ReadonlyKeyword) ?? false;

  // Check for nullability: `T | null`
  const isNullable = node.type
    ? ts.isUnionTypeNode(node.type) && node.type.types.some(t => t.kind === ts.SyntaxKind.NullKeyword)
    : false;

  // Check for array type: `T[]` or `Array<T>`
  const isArray = node.type
    ? ts.isArrayTypeNode(node.type) ||
      (ts.isTypeReferenceNode(node.type) &&
        ts.isIdentifier(node.type.typeName) &&
        node.type.typeName.text === 'Array')
    : false;

  return {
    name: node.name.getText(),
    type: typeString,
    isOptional,
    isNullable,
    isArray,
    isReadonly,
  };
}

/**
 * Extracts a `TypeAlias` or `UtilityType` from a TypeScript `TypeAliasDeclaration` node.
 * Detects utility types like Partial<T>, Readonly<T>, Pick<T, K>, Omit<T, K>, etc.
 * @param node - The TypeScript AST node for a type alias declaration.
 * @returns A `TypeAlias` or `UtilityType` object.
 */
function extractTypeAlias(node: ts.TypeAliasDeclaration): TypeAlias | UtilityType {
  const typeNode = node.type;
  
  // Check if it's a utility type reference
  if (ts.isTypeReferenceNode(typeNode) && ts.isIdentifier(typeNode.typeName)) {
    const utilityName = typeNode.typeName.text;
    const utilityTypes = ['Partial', 'Readonly', 'Pick', 'Omit', 'Required', 'Record', 'Exclude', 'Extract', 'NonNullable'];
    
    if (utilityTypes.includes(utilityName) && typeNode.typeArguments && typeNode.typeArguments.length > 0) {
      const typeArgs = typeNode.typeArguments.map(arg => arg.getText());
      return {
        kind: 'utility',
        name: node.name.text,
        utility: utilityName as UtilityType['utility'],
        typeArgs,
        isExported: isNodeExported(node),
      };
    }
  }

  return {
    kind: 'type-alias',
    name: node.name.text,
    targetType: node.type.getText(),
    isExported: isNodeExported(node),
  };
}

/**
 * Extracts an `EnumType` from a TypeScript `EnumDeclaration` node.
 * @param node - The TypeScript AST node for an enum declaration.
 * @returns An `EnumType` object.
 */
function extractEnum(node: ts.EnumDeclaration): EnumType {
  const members: EnumMember[] = [];
  for (const member of node.members) {
    if (ts.isEnumMember(member)) {
      members.push(extractEnumMember(member));
    }
  }

  const isConst = node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ConstKeyword) ?? false;

  return {
    kind: 'enum',
    name: node.name.text,
    members,
    isConst,
    isExported: isNodeExported(node),
  };
}

/**
 * Extracts an `EnumMember` from a TypeScript `EnumMember` node.
 * @param node - The TypeScript AST node for an enum member.
 * @returns An `EnumMember` object.
 */
function extractEnumMember(node: ts.EnumMember): EnumMember {
  let value: string | number;
  if (node.initializer) {
    if (ts.isStringLiteral(node.initializer)) {
      value = node.initializer.text;
    } else if (ts.isNumericLiteral(node.initializer)) {
      value = Number.parseFloat(node.initializer.text);
    } else {
      value = node.initializer.getText();
    }
  } else {
    value = node.name.getText();
  }

  return {
    name: node.name.getText(),
    value,
  };
}

/**
 * Checks if a given TypeScript node is exported.
 * @param node - The TypeScript AST node to check.
 * @returns `true` if the node is exported, `false` otherwise.
 */
function isNodeExported(node: ts.Node): boolean {
  return (
    (ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Export) !== 0 ||
    (!!node.parent && ts.isSourceFile(node.parent) && node.parent.isDeclarationFile)
  );
}
