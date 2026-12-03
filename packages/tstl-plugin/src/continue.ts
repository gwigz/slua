import * as ts from "typescript"
import * as tstl from "typescript-to-lua"
import { LoopContinued, ScopeType } from "typescript-to-lua/dist/transformation/utils/scope.js"

import type { Scope } from "typescript-to-lua/dist/transformation/utils/scope.js"

/**
 * Luau's native `continue` jumps to the next iteration of the innermost Lua loop. TSTL
 * emits it for every loop, which goes wrong in three places:
 *
 * - a `for` loop runs its increment after the body, and `continue` skips it;
 * - a `do` loop wraps its body in `repeat ... until not cond`, where `continue` doesn't parse;
 * - a `switch` is a `repeat ... until true`, so `continue` inside it only leaves the switch.
 *
 * Those loops take TSTL's repeat/break form instead: the body runs inside
 * `repeat ... until true`, and `continue` sets `__continueN` and breaks out of it.
 * A switch in between gets `if __continueN then break end` after it to pass the
 * break on, and a try in between has its trailing native `continue` swapped.
 */
export function createContinueVisitors(): tstl.Visitors {
  const needsRepeat = new WeakMap<ts.Node, boolean>()
  const switchChecks = new Map<ts.Node, number>()

  function usesRepeat(loop: Scope) {
    let result = needsRepeat.get(loop.node)

    if (result === undefined) {
      result = needsRepeatContinue(loop.node)
      needsRepeat.set(loop.node, result)
    }

    return result
  }

  /** The loop a `continue` here would continue, and the scopes it passes on the way. */
  function enclosingLoop(context: tstl.TransformationContext) {
    const passed: Scope[] = []

    for (let i = context.scopeStack.length - 1; i >= 0; i--) {
      const scope = context.scopeStack[i]

      if (scope.type & ScopeType.Function) {
        return undefined
      }

      if (scope.type & ScopeType.Loop) {
        return { loop: scope, passed }
      }

      passed.push(scope)
    }

    return undefined
  }

  function markSwitches(passed: Scope[], loop: Scope) {
    for (const scope of passed) {
      if (scope.type & ScopeType.Switch) {
        switchChecks.set(scope.node, loop.id)
      }
    }
  }

  function continueStatements(loop: Scope, node?: ts.Node) {
    return [
      tstl.createAssignmentStatement(
        tstl.createIdentifier(`__continue${loop.id}`),
        tstl.createBooleanLiteral(true),
        node,
      ),
      tstl.createBreakStatement(node),
    ]
  }

  return {
    [ts.SyntaxKind.ContinueStatement]: (node, context) => {
      const found = context.luaTarget === tstl.LuaTarget.Luau ? enclosingLoop(context) : undefined

      if (!found || !usesRepeat(found.loop)) {
        return context.superTransformStatements(node)
      }

      const tryIndex = found.passed.findLastIndex(
        (scope) => (scope.type & (ScopeType.Try | ScopeType.Catch)) !== 0,
      )

      // Inside a try, TSTL sets a flag and returns from the try's function; the
      // try statement then continues, and its visitor below fixes that continue
      if (tryIndex >= 0) {
        markSwitches(found.passed.slice(tryIndex + 1), found.loop)

        return context.superTransformStatements(node)
      }

      markSwitches(found.passed, found.loop)
      found.loop.loopContinued = LoopContinued.WithRepeatBreak

      return continueStatements(found.loop, node)
    },

    [ts.SyntaxKind.TryStatement]: (node, context) => {
      const statements = context.superTransformStatements(node)
      const found = context.luaTarget === tstl.LuaTarget.Luau ? enclosingLoop(context) : undefined

      if (!found || !usesRepeat(found.loop)) {
        return statements
      }

      // TSTL's createContinue after the try set the loop back to a native continue
      if (found.loop.loopContinued === LoopContinued.WithContinue) {
        found.loop.loopContinued = LoopContinued.WithRepeatBreak
      }

      const swap = (statement: tstl.Statement): tstl.Statement => {
        // The try comes back wrapped in a do block
        if (tstl.isDoStatement(statement)) {
          statement.statements = statement.statements.map(swap)

          return statement
        }

        if (!tstl.isIfStatement(statement) || !isHasContinuedCheck(statement)) {
          return statement
        }

        const body = statement.ifBlock.statements.flatMap((inner) =>
          tstl.isContinueStatement(inner) ? continueStatements(found.loop, node) : [inner],
        )

        return tstl.createIfStatement(statement.condition, tstl.createBlock(body), undefined, node)
      }

      return statements.map(swap)
    },

    [ts.SyntaxKind.SwitchStatement]: (node, context) => {
      const statements = context.superTransformStatements(node)
      const loopId = switchChecks.get(node)

      if (loopId === undefined) {
        return statements
      }

      switchChecks.delete(node)

      return [
        ...statements,
        tstl.createIfStatement(
          tstl.createIdentifier(`__continue${loopId}`),
          tstl.createBlock([tstl.createBreakStatement()]),
        ),
      ]
    },
  }
}

function isHasContinuedCheck(statement: tstl.IfStatement) {
  return tstl.isIdentifier(statement.condition) && statement.condition.text === "____hasContinued"
}

/**
 * Whether a loop's `continue`s need the repeat/break form: any `continue` in a `for`
 * or `do` loop, and in any other loop a `continue` that sits inside a `switch`.
 */
function needsRepeatContinue(loop: ts.Node) {
  const alwaysRepeat = ts.isForStatement(loop) || ts.isDoStatement(loop)
  const body = (loop as ts.IterationStatement).statement
  let found = false

  const visit = (node: ts.Node, insideSwitch: boolean) => {
    if (found || ts.isFunctionLike(node) || ts.isClassLike(node)) {
      return
    }

    if (ts.isIterationStatement(node, false)) {
      return
    }

    if (ts.isContinueStatement(node)) {
      found = alwaysRepeat || insideSwitch

      return
    }

    const inSwitch = insideSwitch || ts.isSwitchStatement(node)

    ts.forEachChild(node, (child) => visit(child, inSwitch))
  }

  if (body) {
    visit(body, false)
  }

  return found
}
