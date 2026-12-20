import ts from 'typescript'

interface SourceTest {
  title: string
  templateParts?: string[]
  body: string
  loops: string[]
  file: string
  suite: string
  valid: boolean
}

type Callback = ts.ArrowFunction | ts.FunctionExpression

function inlineCallback(node: ts.Node | undefined): node is Callback {
  return !!node && (ts.isArrowFunction(node) || ts.isFunctionExpression(node))
}

function contains(node: ts.Node, predicate: (node: ts.Node) => boolean): boolean {
  if (predicate(node)) return true
  return (
    !ts.isFunctionLike(node) &&
    (node.forEachChild((child) => contains(child, predicate) || undefined) ?? false)
  )
}

function isExpectation(node: ts.Expression): boolean {
  if (ts.isPropertyAccessExpression(node) && !ts.isOptionalChain(node)) {
    return isExpectation(node.expression)
  }
  return (
    ts.isCallExpression(node) &&
    !ts.isOptionalChain(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'expect'
  )
}

function verifies(result: ts.ConciseBody): boolean {
  function hasAssertion(node: ts.Node): boolean {
    if (
      ts.isIfStatement(node) ||
      ts.isSwitchStatement(node) ||
      ts.isConditionalExpression(node) ||
      (ts.isTryStatement(node) && node.catchClause) ||
      ts.isFunctionLike(node) ||
      (ts.isBinaryExpression(node) &&
        [
          ts.SyntaxKind.AmpersandAmpersandToken,
          ts.SyntaxKind.BarBarToken,
          ts.SyntaxKind.QuestionQuestionToken,
        ].includes(node.operatorToken.kind))
    )
      return false

    if (ts.isCallExpression(node) && !ts.isOptionalChain(node)) {
      const callee = node.expression
      if (node.arguments.some((arg) => ts.isIdentifier(arg) && /^(assert|expect)$/.test(arg.text)))
        return true
      if (ts.isPropertyAccessExpression(callee)) {
        const receiver = callee.expression
        if (
          (ts.isIdentifier(receiver) && receiver.text === 'assert') ||
          /^assert[A-Z]/.test(callee.name.text) ||
          isExpectation(receiver)
        )
          return true
      }
      if (ts.isIdentifier(callee) && callee.text === 'assert') return true
    }

    if (ts.isBlock(node)) {
      for (const statement of node.statements) {
        if (hasAssertion(statement)) return true
        if (contains(statement, ts.isReturnStatement)) return false
      }
      return false
    }
    return node.forEachChild((child) => hasAssertion(child) || undefined) ?? false
  }
  return hasAssertion(result)
}

export function testSuiteOf(file: string): string | null {
  return file.match(/^tests\/([^/]+)\/.+\.(?:[cm]?[jt]s|[jt]sx)$/)?.[1] ?? null
}

export function analyzeTestSource(source: string, file: string, suite: string | null) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const tests: SourceTest[] = []
  const errors: string[] = []
  const recognized = new Set<ts.Node>()
  const registrationNames = new Set(['test', 'describe', 'it'])
  const printer = ts.createPrinter({ removeComments: true })
  const print = (node: ts.Node) => printer.printNode(ts.EmitHint.Unspecified, node, tree)
  const loops: string[] = []
  const hooks: string[] = []

  function explain(node: ts.Node, expected: string) {
    const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
    errors.push(`forme de test non analysable dans ${file}:${line + 1} — ${expected}`)
  }

  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement)) continue
    const bindings = statement.importClause?.namedBindings
    if (!bindings) continue
    if (ts.isNamedImports(bindings)) {
      for (const binding of bindings.elements) {
        if (registrationNames.has((binding.propertyName ?? binding.name).text)) {
          registrationNames.add(binding.name.text)
        }
      }
    } else if (/@japa\/runner|@playwright\/test/.test(statement.moduleSpecifier.getText(tree))) {
      registrationNames.add(bindings.name.text)
    }
  }

  function register(call: ts.CallExpression): boolean {
    let root = call
    let callback = call.arguments[1]
    let data: ts.Expression | undefined
    if (ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'run') {
      const withCall = call.expression.expression
      if (
        !ts.isCallExpression(withCall) ||
        !ts.isPropertyAccessExpression(withCall.expression) ||
        withCall.expression.name.text !== 'with' ||
        !ts.isCallExpression(withCall.expression.expression) ||
        withCall.arguments.length !== 1 ||
        call.arguments.length !== 1
      )
        return false
      root = withCall.expression.expression
      data = withCall.arguments[0]
      callback = call.arguments[0]
      if (
        !ts.isArrayLiteralExpression(data) ||
        data.elements.length === 0 ||
        root.arguments.length !== 1 ||
        data.elements.some(
          (element) => ts.isSpreadElement(element) || ts.isOmittedExpression(element)
        )
      )
        return false
    } else if (root.arguments.length !== 2) {
      return false
    }

    const callee = root.expression
    const title = root.arguments[0]
    if (
      !ts.isIdentifier(callee) ||
      callee.text !== 'test' ||
      ts.isOptionalChain(root) ||
      !inlineCallback(callback) ||
      !title ||
      !(ts.isStringLiteralLike(title) || ts.isTemplateExpression(title))
    )
      return false

    recognized.add(callee)
    const valid = suite !== null && verifies(callback.body)
    if (!valid) {
      explain(
        call,
        suite === null
          ? 'déclarer le test dans un dossier de suite sous tests/'
          : 'placer une assertion accessible hors condition, hors try avec catch et avant tout retour'
      )
    }
    if (suite !== null) {
      tests.push({
        title: ts.isTemplateExpression(title) ? title.getText(tree) : title.text,
        templateParts: ts.isTemplateExpression(title)
          ? [title.head.text, ...title.templateSpans.map((span) => span.literal.text)]
          : undefined,
        body: print(call),
        loops: [...loops],
        file,
        suite,
        valid,
      })
    }
    return true
  }

  function usesRegistration(node: ts.Node): boolean {
    return contains(
      node,
      (child) =>
        ts.isIdentifier(child) &&
        registrationNames.has(child.text) &&
        !(ts.isPropertyAccessExpression(child.parent) && child.parent.name === child)
    )
  }

  function loopSignature(loop: ts.ForOfStatement): string {
    const expression = loop.expression
    const parts = [print(loop.initializer), print(expression)]
    if (ts.isIdentifier(expression)) {
      for (let scope: ts.Node | undefined = loop.parent; scope; scope = scope.parent) {
        if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue
        const declaration = scope.statements
          .filter(ts.isVariableStatement)
          .flatMap((statement) => [...statement.declarationList.declarations])
          .find(({ name }) => ts.isIdentifier(name) && name.text === expression.text)
        if (declaration) {
          parts.push(print(declaration))
          break
        }
      }
    }
    return JSON.stringify(parts)
  }

  function visitDeclaration(statement: ts.Statement, group?: { hookReceiver?: string }): void {
    if (ts.isForOfStatement(statement) && ts.isBlock(statement.statement)) {
      const registers = usesRegistration(statement.statement)
      if (registers) loops.push(loopSignature(statement))
      if (registers || group || loops.length) {
        for (const child of statement.statement.statements) visitDeclaration(child, group)
      }
      if (registers) loops.pop()
      return
    }

    if (ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
      const call = statement.expression
      if (register(call)) return
      const callee = call.expression
      if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isPropertyAccessExpression(callee.expression)
      ) {
        const each = callee.expression
        if (
          group?.hookReceiver &&
          ts.isIdentifier(each.expression) &&
          each.expression.text === group.hookReceiver &&
          each.name.text === 'each' &&
          /^(setup|teardown)$/.test(callee.name.text) &&
          !ts.isOptionalChain(call) &&
          call.arguments.length === 1 &&
          inlineCallback(call.arguments[0])
        ) {
          hooks.push(print(call))
          return
        }
      }
      if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        !ts.isOptionalChain(call)
      ) {
        const receiver = callee.expression
        const title = call.arguments[0]
        const callback = call.arguments[1]
        if (
          receiver.text === 'test' &&
          (callee.name.text === 'group' ||
            (suite === 'browser' && callee.name.text === 'describe')) &&
          call.arguments.length === 2 &&
          title &&
          ts.isStringLiteralLike(title) &&
          inlineCallback(callback) &&
          ts.isBlock(callback.body)
        ) {
          recognized.add(receiver)
          const binding = callback.parameters[0]?.name
          const nestedGroup = {
            hookReceiver: binding && ts.isIdentifier(binding) ? binding.text : undefined,
          }
          for (const child of callback.body.statements) visitDeclaration(child, nestedGroup)
          return
        }
        const hook =
          receiver.text === group?.hookReceiver && /^(setup|teardown)$/.test(callee.name.text)
        const browserHook =
          suite === 'browser' &&
          receiver.text === 'test' &&
          /^(beforeAll|beforeEach|afterAll|afterEach)$/.test(callee.name.text)
        if (
          (hook || browserHook) &&
          call.arguments.length === 1 &&
          inlineCallback(call.arguments[0])
        ) {
          recognized.add(receiver)
          hooks.push(print(call))
          return
        }
      }
    }

    if (!(
      ts.isVariableStatement(statement) && statement.declarationList.flags & ts.NodeFlags.Const
    )) {
      if (group || loops.length) {
        explain(
          statement,
          'dans un groupe ou une boucle, utiliser des tests, des boucles for…of, des hooks ou des constantes'
        )
      } else if (
        checkTopLevel &&
        !ts.isImportDeclaration(statement) &&
        !ts.isExportDeclaration(statement) &&
        !ts.isTypeAliasDeclaration(statement) &&
        !ts.isInterfaceDeclaration(statement) &&
        !ts.isFunctionDeclaration(statement) &&
        !ts.isClassDeclaration(statement) &&
        !ts.isEmptyStatement(statement)
      ) {
        explain(statement, 'déclarer les tests sans contrôle de flux au premier niveau du fichier')
      }
    }
  }

  const checkTopLevel =
    /\.spec\./.test(file) ||
    tree.statements.some(
      (statement) => !ts.isImportDeclaration(statement) && usesRegistration(statement)
    )
  for (const statement of tree.statements) visitDeclaration(statement)

  function rejectUnrecognized(node: ts.Node) {
    if (ts.isImportDeclaration(node)) return
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      const module = node.arguments[0]
      if (
        module &&
        ts.isStringLiteralLike(module) &&
        /^(?:@japa\/runner|@playwright\/test)$/.test(module.text)
      ) {
        explain(node, 'importer test directement en tête du fichier avec import { test }')
      }
    }
    if (
      ts.isIdentifier(node) &&
      registrationNames.has(node.text) &&
      !recognized.has(node) &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
    ) {
      explain(
        node,
        "écrire test('titre', callback) ou test('titre').with([données]).run(callback), directement ou dans un groupe ou une boucle for…of"
      )
    }
    ts.forEachChild(node, rejectUnrecognized)
  }

  rejectUnrecognized(tree)
  return { tests, hooks, errors: [...new Set(errors)] }
}
