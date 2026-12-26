import * as ts from "typescript"
import * as tstl from "typescript-to-lua"
import { PASCAL_TO_LOWER, BINARY_BITWISE_OPS, COMPOUND_BITWISE_OPS } from "./constants.js"
import {
  createBit32Call,
  isBit32Library,
  isMathFloor,
  isStringOrNumberLike,
  isStringType,
  extractBtestPattern,
  extractIndexOfPresence,
  extractConcatSelfAssignment,
  extractSpreadSelfAssignment,
  extractArrayPush,
  extractArrayClear,
  emitChainedExtend,
  transformSpreadSource,
  getLLIndexSemantics,
  emitLLIndexCall,
  createDetectedIndexAdjustment,
  isDetectedEventIndex,
  isDetectedEventIndexAccess,
  isDetectedIndexBinding,
  createNamespacedCall,
  createStringFindCall,
} from "./utils.js"
import { CALL_TRANSFORMS } from "./transforms.js"
import {
  emitBuilderChain,
  matchBuilderChain,
  unflattenedBuilderDiagnostic,
} from "./builder-transform.js"
import { BUILDER_ROOTS } from "./generated/builder-data.js"
import { matchOptionsCall, emitOptionsCall } from "./options-transform.js"
import { createContinueVisitors } from "./continue.js"
import { tryFoldBitwise } from "./fold-bitwise.js"
import { createOptimizeTransforms, countFilterCalls, ALL_OPTIMIZE } from "./optimize.js"
import {
  defineValueOf,
  shouldStripDefineGuard,
  tryEvaluateCondition,
  tryEvaluateDefine,
} from "./define.js"
import {
  checkRulesetKeys,
  renameBindingKeys,
  renameDelete,
  renameElementAccess,
  renameInOperator,
  renameObjectLiteralKeys,
  renamePropertyAccess,
} from "./ruleset-keys.js"
import { recordLualibFeatures, reportLualibHelpers } from "./lualib-report.js"
import { checkMultiReturnUse } from "./multi-return.js"
import { dropListKeys } from "./plain-lists.js"
import {
  stripInternalJSDocTags,
  stripEmptyModuleBoilerplate,
  parenthesizeIfExpressions,
  parenthesizeDoubleNegation,
  flattenConcatChains,
  isConcat,
  collapseDefaultParamNilChecks,
  simplifyNegatedInequality,
  shortenTempNames,
  collapseFieldAccesses,
  inlineForwardDeclarations,
  minifyLocalNames,
} from "./lua-transforms.js"

import type { LuaLibFeature, ProcessedFile } from "typescript-to-lua"
import type { CallTransform } from "./transforms.js"
import type { OptimizeFlags } from "./optimize.js"
import type { DefineMap } from "./define.js"

export type { CallTransform, OptimizeFlags, DefineMap }

export interface SluaPluginOptions {
  /** Enable per-transform output optimizations. Pass `true` to enable all. */
  optimize?: boolean | OptimizeFlags
  /** Compile-time defines for dead code elimination. */
  define?: Record<string, boolean | number | string>
  /** Warn once per output file, listing the TSTL lualib helpers it uses. */
  reportLualib?: boolean
  [key: string]: any
}

function createPlugin(options: SluaPluginOptions = {}): tstl.Plugin {
  const opt: OptimizeFlags = options.optimize === true ? ALL_OPTIMIZE : options.optimize || {}
  const filterSkipFiles = new Set<string>()
  const optTransforms = opt.filter ? createOptimizeTransforms(filterSkipFiles) : []
  const transforms = [...CALL_TRANSFORMS, ...optTransforms]
  const defineMap: DefineMap = new Map(options.define ? Object.entries(options.define) : [])
  const lualibFeatures = new Map<string, ReadonlySet<LuaLibFeature>>()
  // `..` nodes known to join strings and numbers, which flattenConcatChains may regroup
  const stringConcats = new WeakSet<tstl.BinaryExpression>()

  const plugin: tstl.Plugin = {
    visitors: {
      ...createContinueVisitors(),

      [ts.SyntaxKind.Identifier]: (node: ts.Identifier, context) => {
        // TSTL transforms identifiers it synthesizes too; those have no parent or symbol
        if (
          !node.parent ||
          (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
        ) {
          return context.superTransformExpression(node)
        }

        // Property names ({ CONFIG_X: 1 }) resolve to other symbols, and a
        // declaration's own name is never transformed as an expression
        if (defineMap.size > 0) {
          const value = defineValueOf(node, defineMap, context.checker)

          if (value !== undefined) {
            return createDefineLiteral(value, node)
          }
        }

        // A builder root reaching TSTL means the plugin couldn't flatten its call
        if (isUnflattenedBuilderRoot(node) && Object.hasOwn(BUILDER_ROOTS, node.text)) {
          context.diagnostics.push(unflattenedBuilderDiagnostic(node, node.text))
        }

        // TSTL reserves the name, so it would report an error and emit `____bit32`
        if (isBit32Library(node, context.checker)) {
          return tstl.createIdentifier("bit32", node)
        }

        const result = context.superTransformExpression(node)

        if (tstl.isIdentifier(result) && isDetectedIndexBinding(node, context.checker)) {
          return createDetectedIndexAdjustment(result, node)
        }

        return result
      },

      [ts.SyntaxKind.IfStatement]:
        defineMap.size > 0
          ? (node: ts.IfStatement, context) => {
              const result = tryEvaluateCondition(node.expression, defineMap, context.checker)

              if (result === undefined) {
                return context.superTransformStatements(node)
              }

              const branch = result ? node.thenStatement : node.elseStatement

              if (!branch) {
                return []
              }

              // A block that declares names keeps its own scope (`do ... end`), so its
              // locals don't leak into the parent; any other branch is spliced in
              if (!ts.isBlock(branch) || branch.statements.some(declaresName)) {
                return context.transformStatements(branch)
              }

              return branch.statements.flatMap((statement) =>
                context.transformStatements(statement),
              )
            }
          : undefined,

      [ts.SyntaxKind.ConditionalExpression]:
        defineMap.size > 0
          ? (node: ts.ConditionalExpression, context) => {
              const result = tryEvaluateCondition(node.condition, defineMap, context.checker)

              if (result === undefined) {
                return context.superTransformExpression(node)
              }

              return context.transformExpression(result ? node.whenTrue : node.whenFalse)
            }
          : undefined,

      [ts.SyntaxKind.FunctionDeclaration]:
        defineMap.size > 0
          ? (node: ts.FunctionDeclaration, context) => {
              if (shouldStripDefineGuard(node, defineMap)) {
                return []
              }

              return context.superTransformStatements(node)
            }
          : undefined,

      [ts.SyntaxKind.VariableStatement]: (node: ts.VariableStatement, context) => {
        if (defineMap.size > 0 && shouldStripDefineGuard(node, defineMap)) {
          return []
        }

        const statements = context.superTransformStatements(node)

        renameBindingKeys(node.declarationList, statements, context.checker)

        return statements
      },

      // Ruleset dict keys are camelCase in TypeScript and snake_case at runtime
      [ts.SyntaxKind.ObjectLiteralExpression]: (node: ts.ObjectLiteralExpression, context) => {
        const result = context.superTransformExpression(node)

        renameObjectLiteralKeys(node, result, context.checker)

        if (tstl.isTableExpression(result)) {
          replaceShorthandValues(node, result, defineMap, context.checker)
          dropListKeys(node, result, context.checker)
        }

        return result
      },

      [ts.SyntaxKind.ElementAccessExpression]: (node: ts.ElementAccessExpression, context) => {
        const result = context.superTransformExpression(node)

        renameElementAccess(node, result, context.checker)

        if (
          tstl.isTableIndexExpression(result) &&
          isDetectedEventIndexAccess(node, context.checker)
        ) {
          return createDetectedIndexAdjustment(result, node)
        }

        return result
      },

      [ts.SyntaxKind.DeleteExpression]: (node: ts.DeleteExpression, context) => {
        const result = context.superTransformExpression(node)

        renameDelete(node, result, context.checker)

        return result
      },

      [ts.SyntaxKind.PropertyAccessExpression]: (node: ts.PropertyAccessExpression, context) => {
        const result = context.superTransformExpression(node)

        renamePropertyAccess(node, result, context.checker)

        // Rewrite identifiers in the Lua AST (PascalCase -> lowercase).
        if (tstl.isTableIndexExpression(result) && tstl.isIdentifier(result.table)) {
          if (Object.hasOwn(PASCAL_TO_LOWER, result.table.text)) {
            result.table.text = PASCAL_TO_LOWER[result.table.text]
          }
        }

        // DetectedEvent.index is 1-based at runtime in SLua; emit `obj.index - 1`
        // so TypeScript sees a 0-based value. This composes correctly with
        // @indexArg functions (which add +1, cancelling out the -1).
        // `null` can't be declared in TypeScript, so the types call it `lljson.null_`
        if (
          tstl.isTableIndexExpression(result) &&
          tstl.isIdentifier(result.table) &&
          result.table.text === "lljson" &&
          tstl.isStringLiteral(result.index) &&
          result.index.value === "null_"
        ) {
          result.index.value = "null"
        }

        // An optional chain visits this node again for its inner read, which adjusts it
        if (tstl.isTableIndexExpression(result) && isDetectedEventIndex(node, context.checker)) {
          return createDetectedIndexAdjustment(result, node)
        }

        return result
      },

      [ts.SyntaxKind.BinaryExpression]: (node: ts.BinaryExpression, context) => {
        // `DEFINE && x` and `DEFINE || x` follow JS truthiness, as `if (DEFINE)` does
        if (
          defineMap.size > 0 &&
          (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
            node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
        ) {
          const left = tryEvaluateDefine(node.left, defineMap, context.checker)

          if (left !== undefined) {
            const keepsLeft =
              node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
                ? !left.value
                : !!left.value

            return keepsLeft
              ? createDefineLiteral(left.value, node.left)
              : context.transformExpression(node.right)
          }
        }

        if (node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
          const result = context.superTransformExpression(node)

          renameInOperator(node, result, context.checker)

          return result
        }

        // Check for btest pattern: (a & b) !== 0, 0 === (a & b), etc.
        const btest = extractBtestPattern(node)

        if (btest) {
          const left = context.transformExpression(btest.band.left)
          const right = context.transformExpression(btest.band.right)
          const call = createBit32Call("btest", [left, right], node)

          return btest.negate
            ? tstl.createUnaryExpression(call, tstl.SyntaxKind.NotOperator, node)
            : call
        }

        // indexOf presence check: s.indexOf(x) >= 0 -> string.find(s, x, 1, true)
        if (opt.indexOf) {
          const presence = extractIndexOfPresence(node, context.checker)

          if (presence) {
            const callExpr = presence.call.expression as ts.PropertyAccessExpression
            const receiver = context.transformExpression(callExpr.expression)
            const arg = context.transformExpression(presence.call.arguments[0])

            const findCall = presence.isString
              ? createStringFindCall(receiver, arg, node)
              : createNamespacedCall("table", "find", [receiver, arg], node)

            if (presence.negate) {
              return tstl.createUnaryExpression(findCall, tstl.SyntaxKind.NotOperator, node)
            }

            // A bare find is a number or nil, which only stands in for true or false as a condition
            return isConditionOnly(node)
              ? findCall
              : tstl.createBinaryExpression(
                  findCall,
                  tstl.createNilLiteral(),
                  tstl.SyntaxKind.InequalityOperator,
                  node,
                )
          }
        }

        const op = node.operatorToken.kind
        const fn = BINARY_BITWISE_OPS[op]

        if (fn && opt.foldBitwise) {
          const folded = tryFoldBitwise(node, context.checker)

          if (folded !== null) {
            return tstl.createNumericLiteral(folded, node)
          }
        }

        if (fn) {
          const left = context.transformExpression(node.left)
          const right = context.transformExpression(node.right)

          return createBit32Call(fn, [left, right], node)
        }

        // Compound bitwise assignments (`&=`, `|=`, `^=`, `<<=`, `>>=`, `>>>=`).
        // Manually desugar to `lhs = bit32.<fn>(lhs, rhs)` so we preserve the
        // correct function (especially arshift vs rshift).  This path is only
        // reached when a compound assignment is used as an *expression*; the
        // statement case is handled by the ExpressionStatement visitor below.
        const compoundFn = COMPOUND_BITWISE_OPS[op]

        if (compoundFn) {
          const left = transformCompoundTarget(node.left, context)
          const right = context.transformExpression(node.right)
          const call = createBit32Call(compoundFn, [left, right], node)

          context.addPrecedingStatements(tstl.createAssignmentStatement(left, call, node))

          return left
        }

        const result = context.superTransformExpression(node)

        if (op === ts.SyntaxKind.PlusToken && isConcat(result)) {
          stringConcats.add(result)
        }

        return result
      },

      // Compound bitwise assignments used as statements (`a &= 3;`) are handled
      // by TSTL's ExpressionStatement -> transformBinaryExpressionStatement path,
      // which never calls the BinaryExpression visitor.  We intercept here and
      // manually desugar to `lhs = bit32.<fn>(lhs, rhs)` to preserve the correct
      // function name (especially arshift vs rshift which TSTL conflates).
      [ts.SyntaxKind.ExpressionStatement]: (node: ts.ExpressionStatement, context) => {
        if (ts.isBinaryExpression(node.expression)) {
          const compoundFn = COMPOUND_BITWISE_OPS[node.expression.operatorToken.kind]

          if (compoundFn) {
            const left = transformCompoundTarget(node.expression.left, context)
            const right = context.transformExpression(node.expression.right)
            const call = createBit32Call(compoundFn, [left, right], node)

            return [tstl.createAssignmentStatement(left, call, node)]
          }

          // Self-reassignment concat/spread -> table.extend (in-place, no assignment needed)
          const concatMatch =
            extractConcatSelfAssignment(node.expression, context.checker) ??
            extractSpreadSelfAssignment(node.expression, context.checker)

          if (concatMatch) {
            const target = context.transformExpression(concatMatch.name)
            const args = concatMatch.args.map((a) => transformSpreadSource(a, context)) as [
              tstl.Expression,
              ...tstl.Expression[],
            ]

            const call = emitChainedExtend(target, args, node)

            return [tstl.createExpressionStatement(call, node)]
          }

          // `arr.length = 0` -> table.clear(arr), instead of __TS__ArraySetLength
          if (opt.tableClear) {
            const cleared = extractArrayClear(node.expression, context.checker)

            if (cleared) {
              const target = context.transformExpression(cleared)
              const call = createNamespacedCall("table", "clear", [target], node)

              return [tstl.createExpressionStatement(call, node)]
            }
          }
        }

        if (ts.isCallExpression(node.expression)) {
          // Multi-value push -> table.append, spread push -> table.extend,
          // instead of __TS__ArrayPush packing its arguments into a new table
          const push = extractArrayPush(node.expression, context.checker)

          if (push) {
            const target = context.transformExpression(push.target)
            const args = push.args.map((a) =>
              push.kind === "extend"
                ? transformSpreadSource(a, context)
                : context.transformExpression(a),
            ) as [tstl.Expression, ...tstl.Expression[]]

            const call =
              push.kind === "append"
                ? createNamespacedCall("table", "append", [target, ...args], node)
                : emitChainedExtend(target, args, node)

            return [tstl.createExpressionStatement(call, node)]
          }

          // Builder chain detection (e.g. $setPrimParams(LINK_THIS).color(0, v, 1))
          const chain = matchBuilderChain(node.expression)

          if (chain) {
            return [emitBuilderChain(chain, context, node)]
          }
        }

        return context.superTransformStatements(node)
      },

      [ts.SyntaxKind.CallExpression]: (node: ts.CallExpression, context) => {
        // Options-object pattern (e.g. $castRay(start, end, { maxHits: 4 }))
        const optionsMatch = matchOptionsCall(node)

        if (optionsMatch) {
          return emitOptionsCall(optionsMatch, context, node)
        }

        // Catalog-driven transforms
        for (const transform of transforms) {
          if (transform.match(node, context.checker)) {
            return transform.emit(node, context)
          }
        }

        // ll.* index-semantics: automatic 0->1 index adjustment
        const indexSemantics = getLLIndexSemantics(node, context.checker)

        if (indexSemantics) {
          return emitLLIndexCall(node, context, indexSemantics)
        }

        // `Math.floor(a / b)` -> `a // b` (native Luau floor division operator)
        if (isMathFloor(node)) {
          const arg = node.arguments[0]

          if (ts.isBinaryExpression(arg) && arg.operatorToken.kind === ts.SyntaxKind.SlashToken) {
            const left = context.transformExpression(arg.left)
            const right = context.transformExpression(arg.right)

            return tstl.createBinaryExpression(
              left,
              right,
              tstl.SyntaxKind.FloorDivisionOperator,
              node,
            )
          }

          // `Math.floor((a / b) * c)` -> `a * c // b`
          // Reorders multiplication around a division to use floor division.
          // Mathematically equivalent for reals; may differ by ±1 at exact
          // integer boundaries due to floating-point rounding reorder.
          if (
            opt.floorMultiply &&
            ts.isBinaryExpression(arg) &&
            arg.operatorToken.kind === ts.SyntaxKind.AsteriskToken
          ) {
            const leftUn = ts.isParenthesizedExpression(arg.left) ? arg.left.expression : arg.left
            const rightUn = ts.isParenthesizedExpression(arg.right)
              ? arg.right.expression
              : arg.right

            let div: ts.BinaryExpression | null = null
            let mult: ts.Expression | null = null

            if (
              ts.isBinaryExpression(leftUn) &&
              leftUn.operatorToken.kind === ts.SyntaxKind.SlashToken
            ) {
              div = leftUn
              mult = arg.right
            } else if (
              ts.isBinaryExpression(rightUn) &&
              rightUn.operatorToken.kind === ts.SyntaxKind.SlashToken
            ) {
              div = rightUn
              mult = arg.left
            }

            if (div && mult) {
              const dividend = context.transformExpression(div.left)
              const divisor = context.transformExpression(div.right)
              const multiplier = context.transformExpression(mult)

              // a * c // b  (same precedence, left-associative -> (a * c) // b)
              return tstl.createBinaryExpression(
                tstl.createBinaryExpression(
                  dividend,
                  multiplier,
                  tstl.SyntaxKind.MultiplicationOperator,
                  node,
                ),
                divisor,
                tstl.SyntaxKind.FloorDivisionOperator,
                node,
              )
            }
          }
        }

        return context.superTransformExpression(node)
      },

      [ts.SyntaxKind.PrefixUnaryExpression]: (node: ts.PrefixUnaryExpression, context) => {
        if (node.operator === ts.SyntaxKind.TildeToken && opt.foldBitwise) {
          const folded = tryFoldBitwise(node, context.checker)

          if (folded !== null) {
            return tstl.createNumericLiteral(folded, node)
          }
        }

        if (node.operator === ts.SyntaxKind.TildeToken) {
          const operand = context.transformExpression(node.operand)

          return createBit32Call("bnot", [operand], node)
        }

        return context.superTransformExpression(node)
      },

      [ts.SyntaxKind.TemplateExpression]: (node: ts.TemplateExpression, context) => {
        if (!opt.numericConcat) {
          const result = context.superTransformExpression(node)

          // TSTL joins the parts left to right, one `..` per part after the first
          const parts =
            (node.head.text.length > 0 ? 1 : 0) +
            node.templateSpans.reduce((n, span) => n + (span.literal.text.length > 0 ? 2 : 1), 0)

          let spine = result

          for (let i = 1; i < parts && isConcat(spine); i++) {
            stringConcats.add(spine)
            spine = spine.left
          }

          return result
        }

        const parts: tstl.Expression[] = []

        const head = node.head.text

        if (head.length > 0) {
          parts.push(tstl.createStringLiteral(head, node.head))
        }

        // With nothing to join, `..` never runs, so a lone number stays a number
        const alone =
          head.length === 0 &&
          node.templateSpans.length === 1 &&
          node.templateSpans[0]!.literal.text.length === 0

        for (const span of node.templateSpans) {
          const expr = context.transformExpression(span.expression)

          const bare = alone
            ? isStringType(span.expression, context.checker)
            : isStringOrNumberLike(context.checker, span.expression)

          if (bare) {
            parts.push(expr)
          } else {
            parts.push(
              tstl.createCallExpression(tstl.createIdentifier("tostring"), [expr], span.expression),
            )
          }

          const text = span.literal.text

          if (text.length > 0) {
            parts.push(tstl.createStringLiteral(text, span.literal))
          }
        }

        // Nest to the right, since `..` is right-associative
        return parts.reduceRight((next, current) => {
          const concat = tstl.createBinaryExpression(current, next, tstl.SyntaxKind.ConcatOperator)

          stringConcats.add(concat)

          return concat
        })
      },

      // Collapse `() => fn()` to just `fn` when fn has zero parameters.
      // Extra args from the caller are harmlessly ignored by zero-param functions.
      [ts.SyntaxKind.ArrowFunction]: (node: ts.ArrowFunction, context) => {
        const callee = passthroughCallee(node, context.checker)

        if (callee) {
          return context.transformExpression(callee)
        }

        return context.superTransformExpression(node)
      },
    },

    beforeTransform(program, compilerOptions) {
      lualibFeatures.clear()

      const diagnostics: ts.Diagnostic[] = []

      if (compilerOptions.luaTarget !== tstl.LuaTarget.Luau) {
        diagnostics.push({
          file: undefined,
          start: undefined,
          length: undefined,
          messageText:
            '@gwigz/slua-tstl-plugin requires luaTarget to be "Luau", set "luaTarget": "Luau" in tsconfig.json',
          category: ts.DiagnosticCategory.Error,
          code: 90000,
          source: "@gwigz/slua-tstl-plugin",
        })
      }

      // The default ("require") emits require("lualib_bundle") calls, which
      // cannot resolve in SLua. "none" is left alone as a deliberate opt-out.
      // The require kinds are fine when the output is a single bundle that
      // @gwigz/tstl-bundle-flatten collapses back into plain top-level code.
      const flattenedBundle =
        compilerOptions.luaBundle !== undefined &&
        compilerOptions.luaPlugins?.some(
          (luaPlugin) => luaPlugin.name === "@gwigz/tstl-bundle-flatten",
        ) === true

      if (
        compilerOptions.luaLibImport !== tstl.LuaLibImportKind.Inline &&
        compilerOptions.luaLibImport !== tstl.LuaLibImportKind.None &&
        !flattenedBundle
      ) {
        diagnostics.push({
          file: undefined,
          start: undefined,
          length: undefined,
          messageText:
            'SLua cannot require the generated lualib bundle, set "luaLibImport": "inline" in tsconfig.json ' +
            '(or use "require-minimal" together with "luaBundle" and @gwigz/tstl-bundle-flatten)',
          category: ts.DiagnosticCategory.Warning,
          code: 90001,
          source: "@gwigz/slua-tstl-plugin",
        })
      }

      diagnostics.push(...checkRulesetKeys(program))
      diagnostics.push(...checkMultiReturnUse(program))

      // Pre-scan: skip filter inlining for files with multiple .filter() calls
      // (the shared __TS__ArrayFilter helper is smaller than 2+ inlined loops).
      // In luaBundle mode, all files end up in one output so we count globally.
      if (opt.filter) {
        const bundle = compilerOptions.luaBundle !== undefined
        const skip = countFilterCalls(program, bundle)

        filterSkipFiles.clear()

        for (const f of skip) {
          filterSkipFiles.add(f)
        }
      }

      return diagnostics
    },

    afterPrint(program, _options, emitHost, result: ProcessedFile[]) {
      if (options.reportLualib) {
        recordLualibFeatures(result, lualibFeatures)
      }

      for (const file of result) {
        if (!file.luaAst) {
          continue
        }

        let dirty = false

        // Always-on transforms
        dirty = stripInternalJSDocTags(file.luaAst) || dirty
        dirty = stripEmptyModuleBoilerplate(file.luaAst, file.sourceFiles) || dirty
        dirty = flattenConcatChains(file.luaAst, (expr) => stringConcats.has(expr)) || dirty
        dirty = parenthesizeIfExpressions(file.luaAst) || dirty

        // Opt-in transforms
        if (opt.defaultParams) {
          dirty = collapseDefaultParamNilChecks(file.luaAst) || dirty
        }

        if (opt.simplifyNilChecks) {
          dirty = simplifyNegatedInequality(file.luaAst) || dirty
        }

        if (opt.shortenTemps) {
          dirty = shortenTempNames(file.luaAst) || dirty
          dirty = collapseFieldAccesses(file.luaAst) || dirty
        }

        if (opt.inlineLocals) {
          dirty = inlineForwardDeclarations(file.luaAst) || dirty
        }

        if (opt.minifyNames) {
          dirty = minifyLocalNames(file.luaAst) || dirty
        }

        // Last, so it sees every operand as it will print
        dirty = parenthesizeDoubleNegation(file.luaAst) || dirty

        // Re-print if AST was modified
        if (dirty) {
          const printer = new tstl.LuaPrinter(emitHost, program, file.fileName)
          const printed = printer.print(file.luaAst)

          file.code = printed.code
          file.sourceMap = printed.sourceMap
          file.sourceMapNode = printed.sourceMapNode
        }

        // String-level post-processing (no Lua AST node for these constructs).
        // When any string replacement fires, we must clear sourceMapNode so that
        // the bundle assembler uses the modified `code` instead of the stale
        // source-map tree.
        let codeDirty = false

        // Compound assignment stays as regex (no Lua AST node for +=)
        if (opt.compoundAssignment) {
          const before = file.code

          file.code = file.code.replace(
            /^(\s*)(\w+) = \2 (\/\/|\.\.|[+\-*/%^]) (\S+)(\s*(?:--.*)?)$/gm,
            "$1$2 $3= $4$5",
          )

          if (file.code !== before) {
            codeDirty = true
          }
        }

        // Force bundle assembler to use modified code string
        if (codeDirty) {
          file.sourceMapNode = undefined as any
        }
      }
    },

    // Runs after bundling, so a bundle reports once with every module's helpers
    beforeEmit: options.reportLualib
      ? (_program, compilerOptions, emitHost, result) =>
          reportLualibHelpers(result, lualibFeatures, compilerOptions, emitHost, opt)
      : undefined,
  }

  return plugin
}

export default createPlugin

function createDefineLiteral(value: boolean | number | string, node: ts.Node) {
  if (typeof value === "boolean") {
    return tstl.createBooleanLiteral(value, node)
  }

  if (typeof value === "number") {
    return tstl.createNumericLiteral(value, node)
  }

  return tstl.createStringLiteral(value, node)
}

function declaresName(statement: ts.Statement) {
  return (
    ts.isVariableStatement(statement) ||
    ts.isFunctionDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isEnumDeclaration(statement)
  )
}

/**
 * TSTL builds `{ DEBUG }` without visiting the identifier, so the define and
 * DetectedEvent index rewrites the Identifier visitor makes are applied here.
 */
function replaceShorthandValues(
  node: ts.ObjectLiteralExpression,
  table: tstl.TableExpression,
  defineMap: DefineMap,
  checker: ts.TypeChecker,
) {
  for (const property of node.properties) {
    if (!ts.isShorthandPropertyAssignment(property)) {
      continue
    }

    const value = defineMap.size > 0 ? defineValueOf(property.name, defineMap, checker) : undefined

    if (value === undefined && !isDetectedIndexBinding(property.name, checker)) {
      continue
    }

    for (const field of table.fields) {
      if (
        field.key &&
        tstl.isStringLiteral(field.key) &&
        field.key.value === property.name.text &&
        tstl.isIdentifier(field.value) &&
        field.value.text === property.name.text
      ) {
        field.value =
          value === undefined
            ? createDetectedIndexAdjustment(field.value, property)
            : createDefineLiteral(value, property)
      }
    }
  }
}

/**
 * The function an arrow only forwards to, so `() => fn()` can emit `fn`. That binds
 * `fn` when the arrow is created, so the callee must be a function declaration or
 * a const declared before the arrow. A block body `{ fn() }` drops fn's result,
 * so it only collapses when fn returns nothing.
 */
function passthroughCallee(node: ts.ArrowFunction, checker: ts.TypeChecker) {
  if (node.parameters.length > 0) {
    return undefined
  }

  let call: ts.CallExpression | undefined
  let dropsResult = false

  if (ts.isCallExpression(node.body)) {
    call = node.body
  } else if (ts.isBlock(node.body) && node.body.statements.length === 1) {
    const statement = node.body.statements[0]

    if (ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
      call = statement.expression
      dropsResult = true
    } else if (
      ts.isReturnStatement(statement) &&
      statement.expression &&
      ts.isCallExpression(statement.expression)
    ) {
      call = statement.expression
    }
  }

  if (!call || call.arguments.length > 0 || !ts.isIdentifier(call.expression)) {
    return undefined
  }

  const signatures = checker.getTypeAtLocation(call.expression).getCallSignatures()

  if (signatures.length === 0 || signatures.some((signature) => signature.parameters.length > 0)) {
    return undefined
  }

  if (
    dropsResult &&
    signatures.some(
      (signature) =>
        !(signature.getReturnType().flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined)),
    )
  ) {
    return undefined
  }

  return isStableBinding(call.expression, node, checker) ? call.expression : undefined
}

function isStableBinding(identifier: ts.Identifier, use: ts.Node, checker: ts.TypeChecker) {
  const declarations = checker.getSymbolAtLocation(identifier)?.declarations ?? []

  return (
    declarations.length > 0 &&
    declarations.every((declaration) => {
      if (
        ts.isFunctionDeclaration(declaration) ||
        ts.isImportSpecifier(declaration) ||
        ts.isImportClause(declaration) ||
        ts.isNamespaceImport(declaration)
      ) {
        return true
      }

      if (!ts.isVariableDeclaration(declaration)) {
        return false
      }

      const isConst = (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) !== 0
      const ambient =
        declaration.getSourceFile().isDeclarationFile ||
        declaration.getSourceFile() !== use.getSourceFile()

      return isConst && (ambient || declaration.end <= use.pos)
    })
  )
}

function isUnflattenedBuilderRoot(node: ts.Identifier) {
  return ts.isCallExpression(node.parent) && node.parent.expression === node
}

/**
 * The target of `a[k] |= x`, which is read and then written. A table or key with
 * side effects, such as `arr[next()]`, is cached in locals so it runs once.
 */
function transformCompoundTarget(
  target: ts.Expression,
  context: tstl.TransformationContext,
): tstl.AssignmentLeftHandSideExpression {
  const left = context.transformExpression(target) as tstl.AssignmentLeftHandSideExpression

  if (!tstl.isTableIndexExpression(left) || (isPlainRead(left.table) && isPlainRead(left.index))) {
    return left
  }

  const table = context.createTempNameForLuaExpression(left.table)
  const index = context.createTempNameForLuaExpression(left.index)

  context.addPrecedingStatements(
    tstl.createVariableDeclarationStatement([table, index], [left.table, left.index]),
  )

  return tstl.createTableIndexExpression(tstl.cloneIdentifier(table), tstl.cloneIdentifier(index))
}

/** Reads with no side effects: names, literals, field reads and `i + 1` offsets of those. */
function isPlainRead(expression: tstl.Expression): boolean {
  if (
    tstl.isIdentifier(expression) ||
    tstl.isStringLiteral(expression) ||
    tstl.isNumericLiteral(expression)
  ) {
    return true
  }

  if (tstl.isTableIndexExpression(expression)) {
    return isPlainRead(expression.table) && isPlainRead(expression.index)
  }

  return (
    tstl.isBinaryExpression(expression) &&
    isPlainRead(expression.left) &&
    isPlainRead(expression.right)
  )
}

/** Whether only the truthiness of `node` is used, as in an `if` or `while` condition. */
function isConditionOnly(node: ts.Expression): boolean {
  const parent = node.parent

  if (ts.isParenthesizedExpression(parent)) {
    return isConditionOnly(parent)
  }

  if (ts.isPrefixUnaryExpression(parent)) {
    return parent.operator === ts.SyntaxKind.ExclamationToken
  }

  if (
    ts.isBinaryExpression(parent) &&
    (parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      parent.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return isConditionOnly(parent)
  }

  if (ts.isConditionalExpression(parent)) {
    return parent.condition === node
  }

  return (
    ((ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) &&
      parent.expression === node) ||
    (ts.isForStatement(parent) && parent.condition === node)
  )
}
