import * as ts from "typescript"

export type DefineValue = boolean | number | string

export type DefineMap = Map<string, DefineValue>

/**
 * The define value an identifier reads, or `undefined` when it isn't a define.
 * A define is an identifier in the map that resolves to an ambient declaration
 * (`declare const DEBUG: boolean`) or to nothing, so a parameter or local that
 * shares its name keeps its own value.
 */
export function defineValueOf(
  identifier: ts.Identifier,
  defineMap: DefineMap,
  checker: ts.TypeChecker,
): DefineValue | undefined {
  const value = defineMap.get(identifier.text)

  if (value === undefined) {
    return undefined
  }

  const symbol = ts.isShorthandPropertyAssignment(identifier.parent)
    ? checker.getShorthandAssignmentValueSymbol(identifier.parent)
    : checker.getSymbolAtLocation(identifier)

  const declarations = symbol?.declarations ?? []

  return declarations.every(isAmbient) ? value : undefined
}

export function isAmbient(node: ts.Node) {
  if (node.getSourceFile().isDeclarationFile) {
    return true
  }

  for (let current: ts.Node | undefined = node; current; current = current.parent) {
    if (
      ts.canHaveModifiers(current) &&
      ts.getModifiers(current)?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword)
    ) {
      return true
    }
  }

  return false
}

/**
 * Statically evaluate an expression against the define map, with JS semantics.
 * Returns `{ value }`, or `undefined` when the expression isn't fully known.
 *
 * Supported forms: a define, a literal, `!x`, `x === y`, `x !== y`,
 * `x && y`, `x || y` and parentheses around any of them.
 */
export function tryEvaluateDefine(
  expr: ts.Expression,
  defineMap: DefineMap,
  checker: ts.TypeChecker,
): { value: DefineValue } | undefined {
  if (ts.isParenthesizedExpression(expr)) {
    return tryEvaluateDefine(expr.expression, defineMap, checker)
  }

  if (ts.isIdentifier(expr)) {
    const value = defineValueOf(expr, defineMap, checker)

    return value === undefined ? undefined : { value }
  }

  const literal = extractLiteral(expr)

  if (literal !== undefined) {
    return { value: literal }
  }

  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = tryEvaluateDefine(expr.operand, defineMap, checker)

    return inner === undefined ? undefined : { value: !inner.value }
  }

  if (!ts.isBinaryExpression(expr)) {
    return undefined
  }

  const op = expr.operatorToken.kind
  const left = tryEvaluateDefine(expr.left, defineMap, checker)

  if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
    if (left !== undefined && !left.value) {
      return left
    }

    return left === undefined ? undefined : tryEvaluateDefine(expr.right, defineMap, checker)
  }

  if (op === ts.SyntaxKind.BarBarToken) {
    if (left !== undefined && left.value) {
      return left
    }

    return left === undefined ? undefined : tryEvaluateDefine(expr.right, defineMap, checker)
  }

  if (
    op !== ts.SyntaxKind.EqualsEqualsEqualsToken &&
    op !== ts.SyntaxKind.ExclamationEqualsEqualsToken
  ) {
    return undefined
  }

  const right = tryEvaluateDefine(expr.right, defineMap, checker)

  // Comparing two literals isn't a define check; leave it to the transpiler
  if (left === undefined || right === undefined || !mentionsDefine(expr)) {
    return undefined
  }

  const equal = left.value === right.value

  return { value: op === ts.SyntaxKind.EqualsEqualsEqualsToken ? equal : !equal }
}

/** Truthiness of a condition under the define map, or `undefined` when unknown. */
export function tryEvaluateCondition(
  expr: ts.Expression,
  defineMap: DefineMap,
  checker: ts.TypeChecker,
): boolean | undefined {
  const result = tryEvaluateDefine(expr, defineMap, checker)

  if (result === undefined || !mentionsDefine(expr)) {
    return undefined
  }

  return !!result.value
}

function mentionsDefine(expr: ts.Expression): boolean {
  let found = false

  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node)) {
      found = true
    } else if (!found) {
      ts.forEachChild(node, visit)
    }
  }

  visit(expr)

  return found
}

/**
 * Check whether a node has a `@define FLAG` JSDoc tag whose flag
 * is in the define map and resolves to falsy. When true, the
 * entire declaration should be stripped from the output.
 */
export function shouldStripDefineGuard(node: ts.Node, defineMap: DefineMap): boolean {
  const jsDocs = (node as { jsDoc?: ts.JSDoc[] }).jsDoc

  if (!jsDocs || jsDocs.length === 0) {
    return false
  }

  for (const tag of ts.getJSDocTags(node)) {
    if (tag.tagName.text === "define" && typeof tag.comment === "string") {
      const flag = tag.comment.trim()

      if (defineMap.has(flag) && !defineMap.get(flag)) {
        return true
      }
    }
  }

  return false
}

function extractLiteral(expr: ts.Expression): DefineValue | undefined {
  if (expr.kind === ts.SyntaxKind.TrueKeyword) {
    return true
  }

  if (expr.kind === ts.SyntaxKind.FalseKeyword) {
    return false
  }

  if (ts.isNumericLiteral(expr)) {
    return Number(expr.text)
  }

  if (ts.isStringLiteral(expr)) {
    return expr.text
  }

  // Handle negative numbers: -123
  if (
    ts.isPrefixUnaryExpression(expr) &&
    expr.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(expr.operand)
  ) {
    return -Number(expr.operand.text)
  }

  return undefined
}
