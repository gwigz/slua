import * as ts from "typescript"
import * as tstl from "typescript-to-lua"
import { isAmbient } from "./define.js"
import { skipOuterExpressions } from "./utils.js"

/** How many values Luau stores with one SETLIST. */
const LIST_CHUNK = 16

/** The instruction words of a SETLIST. */
const SETLIST_WORDS = 2

/**
 * Drop the keys of a record numbered 1 to n, so `{ [1]: a, [2]: b }` prints as `{a, b}`.
 *
 * Luau gives both forms the same table, with its array part sized to n. A key costs one
 * store per value, where a list costs two words per 16 values. A value already in a register
 * is stored from there by a key, but a list has to copy it first, so it saves nothing. The
 * keys stay when dropping them would make the script bigger.
 *
 * Keys are read from the Lua, where const enum members are already numbers. Any other
 * computed key, a gap or a key out of order leaves the record as written. A nil value is
 * no gap: both forms leave its slot of the array part empty, so a field that starts nil
 * and is set later behaves the same.
 */
export function dropListKeys(
  node: ts.ObjectLiteralExpression,
  table: tstl.TableExpression,
  checker: ts.TypeChecker,
) {
  const { fields } = table

  if (fields.length === 0 || fields.length !== node.properties.length) {
    return
  }

  const numbered = fields.every(
    ({ key }, i) => key !== undefined && tstl.isNumericLiteral(key) && key.value === i + 1,
  )

  if (!numbered) {
    return
  }

  const saved = fields.filter(
    ({ value }, i) => !isInRegister(node.properties[i]!, value, checker),
  ).length

  if (saved < Math.ceil(fields.length / LIST_CHUNK) * SETLIST_WORDS) {
    return
  }

  for (const field of fields) {
    field.key = undefined
  }

  // The last value of a list expands to every result of a call, a keyed one only to the first
  const last = fields[fields.length - 1]!

  if (
    tstl.isCallExpression(last.value) ||
    tstl.isMethodCallExpression(last.value) ||
    tstl.isDotsLiteral(last.value)
  ) {
    last.value = tstl.createParenthesizedExpression(last.value)
  }
}

/**
 * Whether a value is a local of the function building the record. One from an enclosing
 * function is an upvalue, which has to be loaded either way.
 */
function isInRegister(
  property: ts.ObjectLiteralElementLike,
  value: tstl.Expression,
  checker: ts.TypeChecker,
) {
  const expression = ts.isPropertyAssignment(property)
    ? skipOuterExpressions(property.initializer)
    : undefined

  // An import or export prints as a field of its module, which a bundler can flatten to a local
  if (
    expression === undefined ||
    !(ts.isIdentifier(expression) || ts.isPropertyAccessExpression(expression))
  ) {
    return tstl.isIdentifier(value)
  }

  let symbol = checker.getSymbolAtLocation(expression)

  if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
    symbol = checker.getAliasedSymbol(symbol)
  }

  const declaration = symbol?.valueDeclaration

  if (!declaration) {
    return tstl.isIdentifier(value)
  }

  return (
    isLocalDeclaration(declaration) &&
    !isAmbient(declaration) &&
    enclosingFunction(declaration) === enclosingFunction(property)
  )
}

function isLocalDeclaration(declaration: ts.Declaration) {
  return (
    ts.isVariableDeclaration(declaration) ||
    ts.isParameter(declaration) ||
    ts.isBindingElement(declaration) ||
    ts.isFunctionDeclaration(declaration) ||
    ts.isClassDeclaration(declaration) ||
    ts.isEnumDeclaration(declaration) ||
    ts.isModuleDeclaration(declaration)
  )
}

/** The function `node` runs in, or undefined at the top level of any module. */
function enclosingFunction(node: ts.Node) {
  return ts.findAncestor(node.parent, ts.isFunctionLike)
}
