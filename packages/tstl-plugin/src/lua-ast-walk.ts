import * as lua from "typescript-to-lua"

export type BlockVisitor = (statements: lua.Statement[]) => void

/** Called before an expression's children are walked, so it can replace them. */
export type ExpressionVisitor = (expr: lua.Expression) => void

type IdentifierCallback = (id: lua.Identifier) => void

interface Visitor {
  block?: BlockVisitor
  expression?: ExpressionVisitor
  /** Includes bindings and method names, which are not visited as expressions. */
  identifier?: IdentifierCallback
  /** Stay out of function expression bodies, which belong to other statements. */
  skipFunctionBodies?: boolean
}

function visitBindings(
  ids: lua.Identifier[] | undefined,
  cb: IdentifierCallback | undefined,
): void {
  if (cb && ids) {
    for (const id of ids) {
      cb(id)
    }
  }
}

export function walkExpression(expr: lua.Expression, visitor: Visitor): void {
  visitor.expression?.(expr)

  switch (expr.kind) {
    case lua.SyntaxKind.StringLiteral:
    case lua.SyntaxKind.NumericLiteral:
    case lua.SyntaxKind.NilKeyword:
    case lua.SyntaxKind.DotsKeyword:
    case lua.SyntaxKind.ArgKeyword:
    case lua.SyntaxKind.TrueKeyword:
    case lua.SyntaxKind.FalseKeyword:
      break

    case lua.SyntaxKind.Identifier:
      visitor.identifier?.(expr as lua.Identifier)
      break

    case lua.SyntaxKind.BinaryExpression: {
      const bin = expr as lua.BinaryExpression

      walkExpression(bin.left, visitor)
      walkExpression(bin.right, visitor)
      break
    }

    case lua.SyntaxKind.UnaryExpression:
      walkExpression((expr as lua.UnaryExpression).operand, visitor)
      break

    case lua.SyntaxKind.ParenthesizedExpression:
      walkExpression((expr as lua.ParenthesizedExpression).expression, visitor)
      break

    case lua.SyntaxKind.ConditionalExpression: {
      const cond = expr as lua.ConditionalExpression

      walkExpression(cond.condition, visitor)
      walkExpression(cond.whenTrue, visitor)
      walkExpression(cond.whenFalse, visitor)
      break
    }

    case lua.SyntaxKind.CallExpression: {
      const call = expr as lua.CallExpression

      walkExpression(call.expression, visitor)

      for (const p of call.params) {
        walkExpression(p, visitor)
      }
      break
    }

    case lua.SyntaxKind.MethodCallExpression: {
      const mc = expr as lua.MethodCallExpression

      walkExpression(mc.prefixExpression, visitor)
      visitor.identifier?.(mc.name)

      for (const p of mc.params) {
        walkExpression(p, visitor)
      }
      break
    }

    case lua.SyntaxKind.TableIndexExpression: {
      const ti = expr as lua.TableIndexExpression

      walkExpression(ti.table, visitor)
      walkExpression(ti.index, visitor)
      break
    }

    case lua.SyntaxKind.TableExpression:
      for (const f of (expr as lua.TableExpression).fields) {
        walkExpression(f.value, visitor)

        if (f.key) {
          walkExpression(f.key, visitor)
        }
      }
      break

    case lua.SyntaxKind.FunctionExpression: {
      const fn = expr as lua.FunctionExpression

      visitBindings(fn.params, visitor.identifier)

      if (!visitor.skipFunctionBodies) {
        walkBlock(fn.body, visitor)
      }
      break
    }

    case lua.SyntaxKind.TableFieldExpression: {
      const tf = expr as lua.TableFieldExpression

      walkExpression(tf.value, visitor)

      if (tf.key) {
        walkExpression(tf.key, visitor)
      }
      break
    }
  }
}

function walkStatement(stmt: lua.Statement, visitor: Visitor): void {
  switch (stmt.kind) {
    case lua.SyntaxKind.DoStatement:
      walkBlock(stmt as lua.DoStatement, visitor)
      break

    case lua.SyntaxKind.VariableDeclarationStatement: {
      const vds = stmt as lua.VariableDeclarationStatement

      visitBindings(vds.left, visitor.identifier)

      if (vds.right) {
        for (const r of vds.right) {
          walkExpression(r, visitor)
        }
      }
      break
    }

    case lua.SyntaxKind.AssignmentStatement: {
      const as_ = stmt as lua.AssignmentStatement

      for (const l of as_.left) {
        walkExpression(l, visitor)
      }

      for (const r of as_.right) {
        walkExpression(r, visitor)
      }
      break
    }

    case lua.SyntaxKind.IfStatement: {
      const is_ = stmt as lua.IfStatement

      walkExpression(is_.condition, visitor)
      walkBlock(is_.ifBlock, visitor)

      if (is_.elseBlock) {
        if (lua.isIfStatement(is_.elseBlock)) {
          walkStatement(is_.elseBlock, visitor)
        } else {
          walkBlock(is_.elseBlock, visitor)
        }
      }
      break
    }

    case lua.SyntaxKind.WhileStatement: {
      const ws = stmt as lua.WhileStatement

      walkExpression(ws.condition, visitor)
      walkBlock(ws.body, visitor)
      break
    }

    case lua.SyntaxKind.RepeatStatement: {
      const rs = stmt as lua.RepeatStatement

      walkExpression(rs.condition, visitor)
      walkBlock(rs.body, visitor)
      break
    }

    case lua.SyntaxKind.ForStatement: {
      const fs = stmt as lua.ForStatement

      visitor.identifier?.(fs.controlVariable)
      walkExpression(fs.controlVariableInitializer, visitor)
      walkExpression(fs.limitExpression, visitor)

      if (fs.stepExpression) {
        walkExpression(fs.stepExpression, visitor)
      }

      walkBlock(fs.body, visitor)
      break
    }

    case lua.SyntaxKind.ForInStatement: {
      const fis = stmt as lua.ForInStatement

      visitBindings(fis.names, visitor.identifier)

      for (const e of fis.expressions) {
        walkExpression(e, visitor)
      }

      walkBlock(fis.body, visitor)
      break
    }

    case lua.SyntaxKind.ReturnStatement:
      for (const e of (stmt as lua.ReturnStatement).expressions) {
        walkExpression(e, visitor)
      }
      break

    case lua.SyntaxKind.ExpressionStatement:
      walkExpression((stmt as lua.ExpressionStatement).expression, visitor)
      break

    case lua.SyntaxKind.GotoStatement:
    case lua.SyntaxKind.LabelStatement:
    case lua.SyntaxKind.BreakStatement:
    case lua.SyntaxKind.ContinueStatement:
      break
  }
}

function walkBlock(block: { statements: lua.Statement[] }, visitor: Visitor): void {
  visitor.block?.(block.statements)

  for (const stmt of block.statements) {
    walkStatement(stmt, visitor)
  }
}

/** Walk all statement arrays in a File. Depth-first. */
export function walkBlocks(file: lua.File, visitor: BlockVisitor): void {
  walkBlock(file, { block: visitor })
}

/** Walk all expressions in a File, parents before children. */
export function walkExpressions(file: lua.File, visitor: ExpressionVisitor): void {
  walkBlock(file, { expression: visitor })
}

/** Walk all Identifier nodes in a File. Callback may mutate id.text. */
export function walkIdentifiers(file: lua.File, cb: IdentifierCallback): void {
  walkBlock(file, { identifier: cb })
}

/** Check if an expression tree contains an Identifier with the given name. */
export function containsIdentifier(node: lua.Node, name: string): boolean {
  if (lua.isIdentifier(node)) {
    return node.text === name
  }

  // Walk expressions
  if (lua.isBinaryExpression(node)) {
    return containsIdentifier(node.left, name) || containsIdentifier(node.right, name)
  }

  if (lua.isUnaryExpression(node)) {
    return containsIdentifier(node.operand, name)
  }

  if (lua.isParenthesizedExpression(node)) {
    return containsIdentifier(node.expression, name)
  }

  if (lua.isConditionalExpression(node)) {
    return (
      containsIdentifier(node.condition, name) ||
      containsIdentifier(node.whenTrue, name) ||
      containsIdentifier(node.whenFalse, name)
    )
  }

  if (lua.isCallExpression(node)) {
    return (
      containsIdentifier(node.expression, name) ||
      node.params.some((p) => containsIdentifier(p, name))
    )
  }

  if (lua.isMethodCallExpression(node)) {
    return (
      containsIdentifier(node.prefixExpression, name) ||
      containsIdentifier(node.name, name) ||
      node.params.some((p) => containsIdentifier(p, name))
    )
  }

  if (lua.isTableIndexExpression(node)) {
    return containsIdentifier(node.table, name) || containsIdentifier(node.index, name)
  }

  if (lua.isTableExpression(node)) {
    return node.fields.some(
      (f) => containsIdentifier(f.value, name) || (f.key ? containsIdentifier(f.key, name) : false),
    )
  }

  if (lua.isTableFieldExpression(node)) {
    return (
      containsIdentifier(node.value, name) ||
      (node.key ? containsIdentifier(node.key, name) : false)
    )
  }

  if (lua.isFunctionExpression(node)) {
    return node.body.statements.some((s) => containsIdentifierInStatement(s, name))
  }

  // Walk statements
  if (lua.isDoStatement(node)) {
    return node.statements.some((s) => containsIdentifierInStatement(s, name))
  }

  if (lua.isVariableDeclarationStatement(node)) {
    return (
      node.left.some((l) => l.text === name) ||
      (node.right?.some((r) => containsIdentifier(r, name)) ?? false)
    )
  }

  if (lua.isAssignmentStatement(node)) {
    return (
      node.left.some((l) => containsIdentifier(l, name)) ||
      node.right.some((r) => containsIdentifier(r, name))
    )
  }

  if (lua.isIfStatement(node)) {
    if (containsIdentifier(node.condition, name)) {
      return true
    }

    if (node.ifBlock.statements.some((s) => containsIdentifierInStatement(s, name))) {
      return true
    }

    if (node.elseBlock) {
      if (lua.isIfStatement(node.elseBlock)) {
        return containsIdentifier(node.elseBlock, name)
      }

      return node.elseBlock.statements.some((s) => containsIdentifierInStatement(s, name))
    }

    return false
  }

  if (lua.isReturnStatement(node)) {
    return node.expressions.some((e) => containsIdentifier(e, name))
  }

  if (lua.isExpressionStatement(node)) {
    return containsIdentifier(node.expression, name)
  }

  if (lua.isIterationStatement(node)) {
    if (lua.isForStatement(node)) {
      return (
        node.controlVariable.text === name ||
        containsIdentifier(node.controlVariableInitializer, name) ||
        containsIdentifier(node.limitExpression, name) ||
        (node.stepExpression ? containsIdentifier(node.stepExpression, name) : false) ||
        node.body.statements.some((s) => containsIdentifierInStatement(s, name))
      )
    }

    if (lua.isForInStatement(node)) {
      return (
        node.names.some((n) => n.text === name) ||
        node.expressions.some((e) => containsIdentifier(e, name)) ||
        node.body.statements.some((s) => containsIdentifierInStatement(s, name))
      )
    }

    // While / Repeat
    return (
      containsIdentifier((node as lua.WhileStatement | lua.RepeatStatement).condition, name) ||
      node.body.statements.some((s) => containsIdentifierInStatement(s, name))
    )
  }

  return false
}

function containsIdentifierInStatement(stmt: lua.Statement, name: string): boolean {
  return containsIdentifier(stmt, name)
}
