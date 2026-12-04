import * as ts from "typescript"
import { EQUALITY_OPS } from "./constants.js"

export const MULTI_RETURN_DIAGNOSTIC_CODE = 90030

/** Same brand TSTL checks to decide whether a call returns several Lua values. */
const MULTI_RETURN_BRAND = "__tstlMultiReturn"

const LOGICAL_OPS = new Set([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken])

function isOuterExpression(node: ts.Node) {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node)
  )
}

function returnsMultipleValues(node: ts.CallExpression, checker: ts.TypeChecker) {
  const returnType = checker.getResolvedSignature(node)?.getReturnType()

  return returnType?.getProperty(MULTI_RETURN_BRAND) !== undefined
}

/** How the parent uses `node` as a whole value, if as a truthiness test or an equality operand. */
function wholeValueUse(node: ts.Expression): "test" | "equality" | undefined {
  while (isOuterExpression(node.parent)) {
    node = node.parent as ts.Expression
  }

  const parent = node.parent

  if (
    ((ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) &&
      parent.expression === node) ||
    (ts.isForStatement(parent) && parent.condition === node) ||
    (ts.isConditionalExpression(parent) && parent.condition === node) ||
    (ts.isPrefixUnaryExpression(parent) && parent.operator === ts.SyntaxKind.ExclamationToken) ||
    (ts.isBinaryExpression(parent) && LOGICAL_OPS.has(parent.operatorToken.kind))
  ) {
    return "test"
  }

  if (ts.isBinaryExpression(parent) && EQUALITY_OPS.has(parent.operatorToken.kind)) {
    return "equality"
  }

  return undefined
}

/**
 * Report a call returning several Lua values (`LuaMultiReturn`) whose result is used
 * whole as a truthiness test or an equality operand. TSTL wraps such a call in a table
 * there, so a test is always true and a comparison against a value is always false.
 */
export function checkMultiReturnUse(program: ts.Program): ts.Diagnostic[] {
  const checker = program.getTypeChecker()
  const diagnostics: ts.Diagnostic[] = []

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && returnsMultipleValues(node, checker)) {
      const use = wholeValueUse(node)

      if (use) {
        const callee = node.expression.getText()

        const problem =
          use === "test"
            ? "used as a condition it is a table, which is always truthy"
            : "compared whole it is a table, so the comparison never holds"

        diagnostics.push({
          file: node.getSourceFile(),
          start: node.getStart(),
          length: node.getWidth(),
          messageText:
            `'${callee}(...)' returns multiple values, and ${problem}. ` +
            `Read the first value with '${callee}(...)[0]' or destructure it ('const [first] = ${callee}(...)').`,
          category: ts.DiagnosticCategory.Error,
          code: MULTI_RETURN_DIAGNOSTIC_CODE,
          source: "@gwigz/slua-tstl-plugin",
        })
      }
    }

    ts.forEachChild(node, visit)
  }

  for (const sourceFile of program.getSourceFiles()) {
    if (!sourceFile.isDeclarationFile) {
      visit(sourceFile)
    }
  }

  return diagnostics
}
