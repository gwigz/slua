import * as ts from "typescript"
import * as tstl from "typescript-to-lua"
import {
  ContextType,
  getFunctionContextType,
} from "typescript-to-lua/dist/transformation/utils/function-context.js"
import { isMethodCall, isArrayType } from "./utils.js"
import type { CallTransform } from "./transforms.js"

export interface OptimizeFlags {
  /** Inline `.filter()` calls as `for` loops with `ipairs`. Default: false */
  filter?: boolean
  /** Rewrite `x = x + n` to `x += n` (Luau compound assignment). Default: false */
  compoundAssignment?: boolean
  /** Reorder `Math.floor((a / b) * c)` to `a * c // b`. */
  floorMultiply?: boolean
  /** Emit bare `string.find`/`table.find` for indexOf presence checks. */
  indexOf?: boolean
  /** Shorten TSTL destructuring temp names (`____fn_result_N` -> `_rN`). */
  shortenTemps?: boolean
  /** Merge forward-declared `local x` with its first `x = value` assignment. */
  inlineLocals?: boolean
  /** Strip `tostring()` from number-typed template literal interpolations. */
  numericConcat?: boolean
  /** Collapse `if x == nil then x = <literal> end` to `x = x or <literal>`. */
  defaultParams?: boolean
  /** Fold compile-time constant bitwise expressions to a single number. */
  foldBitwise?: boolean
  /** Rewrite `not (x ~= nil)` to `x == nil`. */
  simplifyNilChecks?: boolean
  /** Rename local variables, local functions, and parameters to short names. */
  minifyNames?: boolean
  /** Compile the statement `arr.length = 0` to `table.clear(arr)` instead of `__TS__ArraySetLength`. */
  tableClear?: boolean
}

export const ALL_OPTIMIZE: Required<OptimizeFlags> = {
  filter: true,
  compoundAssignment: true,
  floorMultiply: true,
  indexOf: true,
  shortenTemps: true,
  inlineLocals: true,
  numericConcat: true,
  defaultParams: true,
  foldBitwise: true,
  simplifyNilChecks: true,
  minifyNames: false,
  tableClear: true,
}

/**
 * Count `arr.filter(cb)` calls and return a set of file names where inlining
 * should be skipped (the shared `__TS__ArrayFilter` helper is smaller).
 *
 * When `bundle` is true (luaBundle mode), all source files end up in a single
 * output, so the total across the program is what matters.  Otherwise each
 * file is counted independently.
 */
export function countFilterCalls(program: ts.Program, bundle: boolean): Set<string> {
  const skip = new Set<string>()
  const checker = program.getTypeChecker()
  const sourceFiles = program.getSourceFiles().filter((sf) => !sf.isDeclarationFile)

  if (bundle) {
    let total = 0

    for (const sf of sourceFiles) {
      ts.forEachChild(sf, function visit(node) {
        if (isArrayFilterCall(node, checker)) {
          total++
        }

        ts.forEachChild(node, visit)
      })
    }

    if (total > 1) {
      for (const sf of sourceFiles) {
        skip.add(sf.fileName)
      }
    }
  } else {
    for (const sf of sourceFiles) {
      let count = 0

      ts.forEachChild(sf, function visit(node) {
        if (isArrayFilterCall(node, checker)) {
          count++
        }

        ts.forEachChild(node, visit)
      })

      if (count > 1) {
        skip.add(sf.fileName)
      }
    }
  }

  return skip
}

function isArrayFilterCall(node: ts.Node, checker: ts.TypeChecker): boolean {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "filter" &&
    node.arguments.length === 1 &&
    isArrayType(node.expression.expression, checker)
  )
}

function takesOnlyTheValue(callback: ts.Expression, checker: ts.TypeChecker) {
  const signatures = checker.getTypeAtLocation(callback).getCallSignatures()

  return (
    signatures.length > 0 &&
    signatures.every(
      (signature) =>
        signature.parameters.length <= 1 &&
        !signature.parameters.some((parameter) =>
          parameter.valueDeclaration && ts.isParameter(parameter.valueDeclaration)
            ? parameter.valueDeclaration.dotDotDotToken !== undefined
            : false,
        ),
    )
  )
}

export function createOptimizeTransforms(filterSkipFiles: Set<string>): CallTransform[] {
  return [
    // arr.filter(cb) -> inline for loop with ipairs
    {
      match: (node, checker) => {
        // An optional chain hands over a synthesized call with no parent, so read the file from the source node
        const fileName = ts.getOriginalNode(node).getSourceFile()?.fileName

        if (fileName === undefined || filterSkipFiles.has(fileName)) {
          return false
        }

        // The inlined loop passes only the value, so the callback must not read more
        return (
          isMethodCall(node, checker, isArrayType, "filter", 1) &&
          takesOnlyTheValue(node.arguments[0], checker)
        )
      },
      emit: (node, context) => {
        // TSTL's own temps share this counter, so an optional chain's `____opt_N` is never shadowed
        const resultId = tstl.createIdentifier(context.createTempName("filter"))
        const valueId = tstl.createIdentifier(context.createTempName("filter_v"))
        const cbId = tstl.createIdentifier(context.createTempName("filter_fn"))

        const arr = context.transformExpression(
          (node.expression as ts.PropertyAccessExpression).expression,
        )
        const cb = context.transformExpression(node.arguments[0])

        const callbackType = context.checker.getTypeAtLocation(node.arguments[0])
        let needsSelf = getFunctionContextType(context, callbackType) === ContextType.NonVoid

        // An inline arrow's synthetic context parameter is unused and can be elided.
        if (needsSelf && tstl.isFunctionExpression(cb) && cb.params?.[0]?.text === "____") {
          cb.params = cb.params.slice(1)
          needsSelf = false
        }

        // local ____filter_fn_N = <callback>
        context.addPrecedingStatements(tstl.createVariableDeclarationStatement(cbId, cb, node))

        // local ____filter_N = {}
        context.addPrecedingStatements(
          tstl.createVariableDeclarationStatement(
            tstl.cloneIdentifier(resultId),
            tstl.createTableExpression(),
            node,
          ),
        )

        // Match the callback's calling convention, including named predicates.
        const value = tstl.cloneIdentifier(valueId)
        const filterCall = tstl.createCallExpression(
          tstl.cloneIdentifier(cbId),
          needsSelf ? [tstl.createNilLiteral(), value] : [value],
        )

        // ____filter_N[#____filter_N + 1] = ____filter_v_N
        const appendStmt = tstl.createAssignmentStatement(
          tstl.createTableIndexExpression(
            tstl.cloneIdentifier(resultId),
            tstl.createBinaryExpression(
              tstl.createUnaryExpression(
                tstl.cloneIdentifier(resultId),
                tstl.SyntaxKind.LengthOperator,
              ),
              tstl.createNumericLiteral(1),
              tstl.SyntaxKind.AdditionOperator,
            ),
          ),
          tstl.cloneIdentifier(valueId),
        )

        // if ____filter_fn_N(____filter_v_N) then ... end
        const ifStmt = tstl.createIfStatement(filterCall, tstl.createBlock([appendStmt]))

        // for _, ____filter_v_N in ipairs(arr) do ... end
        context.addPrecedingStatements(
          tstl.createForInStatement(
            tstl.createBlock([ifStmt]),
            [tstl.createIdentifier("_"), valueId],
            [tstl.createCallExpression(tstl.createIdentifier("ipairs"), [arr])],
            node,
          ),
        )

        return tstl.cloneIdentifier(resultId)
      },
    },
  ]
}
