import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

export interface DeployGuardContext {
  github: {
    repository: string;
    event_name: string;
    ref: string;
  };
  needs: {
    check: { result: string };
    recovery: { result: string };
  };
  vars: Record<string, string | undefined>;
}

export interface DeployGuardOverrides {
  github?: Partial<DeployGuardContext['github']>;
  needs?: {
    check?: Partial<DeployGuardContext['needs']['check']>;
    recovery?: Partial<DeployGuardContext['needs']['recovery']>;
  };
  vars?: Record<string, string | undefined>;
}

type Token =
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'null'; value: null }
  | { kind: 'path'; value: string }
  | { kind: 'op'; value: '&&' | '||' | '==' | '!=' | '!' | '(' | ')' };

type ExprValue = string | boolean | null;

const plansWorkflowUrl = new URL('../.github/workflows/plans.yml', import.meta.url);

function lineIndent(line: string): number {
  let count = 0;
  while (count < line.length && line[count] === ' ') count += 1;
  return count;
}

function stripInlineComment(raw: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && raw[i + 1] === "'") {
        i += 1;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      if (inDouble && raw[i - 1] === '\\') continue;
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(raw[i - 1] ?? ''))) {
      return raw.slice(0, i).trimEnd();
    }
  }
  return raw.trimEnd();
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = stripInlineComment(raw).trim();
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return JSON.parse(trimmed) as string;
  }
  return trimmed;
}

function foldBlockScalar(lines: string[], style: '>' | '|'): string {
  if (style === '|') return lines.join('\n').trim();
  const paragraphs: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line.length === 0) {
      if (current.length > 0) {
        paragraphs.push(current.join(' '));
        current = [];
      }
      paragraphs.push('');
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) paragraphs.push(current.join(' '));
  return paragraphs.join('\n').trim();
}

function stripActionsWrapper(expression: string): string {
  const match = /^\$\{\{\s*([\s\S]*?)\s*\}\}$/.exec(expression.trim());
  return match?.[1] ?? expression.trim();
}

function extractJobIfCondition(workflowSource: string, jobName: string): string {
  const lines = workflowSource.replaceAll('\r\n', '\n').split('\n');
  let jobsLine = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^jobs:\s*(?:#.*)?$/.test(lines[i] ?? '')) {
      jobsLine = i;
      break;
    }
  }
  assert.notEqual(jobsLine, -1, 'Could not find top-level jobs section in workflow');

  let jobLine = -1;
  let jobIndent = -1;
  for (let i = jobsLine + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    const indent = lineIndent(line);
    if (indent === 0) break;
    if (jobIndent === -1) jobIndent = indent;
    if (indent === jobIndent && trimmed.startsWith(`${jobName}:`)) {
      jobLine = i;
      break;
    }
  }
  assert.notEqual(jobLine, -1, `Could not find job ${jobName} in workflow`);

  let fieldIndent = -1;
  for (let i = jobLine + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    const indent = lineIndent(line);
    if (indent <= jobIndent) break;
    if (fieldIndent === -1) fieldIndent = indent;
    if (indent !== fieldIndent) continue;

    const match = /^if:\s*(.*)$/.exec(trimmed);
    if (!match) continue;

    const rest = stripInlineComment(match[1] ?? '').trim();
    const blockMatch = /^([>|])([+-])?$/.exec(rest);
    if (!blockMatch) {
      const value = stripActionsWrapper(unquoteYamlScalar(rest));
      assert.ok(value.length > 0, `Empty if condition on job ${jobName}`);
      return value;
    }

    const style = blockMatch[1] as '>' | '|';
    const rawBlock: string[] = [];
    let contentIndent = -1;
    for (let j = i + 1; j < lines.length; j += 1) {
      const blockLine = lines[j] ?? '';
      if (blockLine.trim().length === 0) {
        rawBlock.push('');
        continue;
      }
      const indentJ = lineIndent(blockLine);
      if (indentJ <= fieldIndent) break;
      if (contentIndent === -1) contentIndent = indentJ;
      assert.ok(
        indentJ >= contentIndent,
        `Inconsistent indentation in ${jobName}.if block scalar at line ${j + 1}`,
      );
      rawBlock.push(blockLine.slice(contentIndent));
    }
    const value = stripActionsWrapper(foldBlockScalar(rawBlock, style));
    assert.ok(value.length > 0, `Empty block if condition on job ${jobName}`);
    return value;
  }

  assert.fail(`Could not find if condition on job ${jobName}`);
}

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expression.length) {
    const ch = expression[i] ?? '';
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    const two = expression.slice(i, i + 2);
    if (two === '&&' || two === '||' || two === '==' || two === '!=') {
      tokens.push({ kind: 'op', value: two });
      i += 2;
      continue;
    }
    if (ch === '!' || ch === '(' || ch === ')') {
      tokens.push({ kind: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === "'") {
      i += 1;
      let value = '';
      let closed = false;
      while (i < expression.length) {
        if (expression[i] === "'") {
          if (expression[i + 1] === "'") {
            value += "'";
            i += 2;
            continue;
          }
          i += 1;
          closed = true;
          break;
        }
        value += expression[i] ?? '';
        i += 1;
      }
      assert.ok(closed, `Unterminated string literal in expression: ${expression}`);
      tokens.push({ kind: 'string', value });
      continue;
    }
    const pathMatch = /^[A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*)*/.exec(
      expression.slice(i),
    );
    if (pathMatch) {
      const raw = pathMatch[0];
      if (raw === 'true' || raw === 'false') {
        tokens.push({ kind: 'boolean', value: raw === 'true' });
      } else if (raw === 'null') {
        tokens.push({ kind: 'null', value: null });
      } else {
        tokens.push({ kind: 'path', value: raw });
      }
      i += raw.length;
      continue;
    }
    assert.fail(`Unsupported token at offset ${i} in expression: ${expression}`);
  }
  return tokens;
}

function resolvePath(path: string, context: DeployGuardContext): ExprValue {
  const parts = path.split('.');
  const root = parts[0];
  if (root === 'github' && parts.length === 2) {
    const key = parts[1];
    if (key === 'repository' || key === 'event_name' || key === 'ref') {
      return context.github[key];
    }
  }
  if (root === 'needs' && parts.length === 3 && parts[2] === 'result') {
    const job = parts[1];
    if (job === 'check' || job === 'recovery') {
      return context.needs[job].result;
    }
  }
  if (root === 'vars' && parts.length === 2) {
    const key = parts[1];
    if (key !== undefined) return context.vars[key] ?? '';
  }
  assert.fail(`Unexpected context path in deploy_dev condition: ${path}`);
}

function isTruthy(value: ExprValue): boolean {
  if (typeof value === 'boolean') return value;
  if (value === null) return false;
  return value.length > 0;
}

function equalsActions(left: ExprValue, right: ExprValue): boolean {
  if (typeof left === 'string' && typeof right === 'string') {
    return left.toLowerCase() === right.toLowerCase();
  }
  return left === right;
}

function evaluateActionsExpression(expression: string, context: DeployGuardContext): boolean {
  const tokens = tokenize(expression);
  let index = 0;

  function peek(): Token | undefined {
    return tokens[index];
  }

  function consume(): Token {
    const token = tokens[index];
    assert.ok(token !== undefined, `Unexpected end of expression: ${expression}`);
    index += 1;
    return token;
  }

  function parseOr(): ExprValue {
    let left = parseAnd();
    while (peek()?.kind === 'op' && peek()?.value === '||') {
      consume();
      const right = parseAnd();
      left = isTruthy(left) ? left : right;
    }
    return left;
  }

  function parseAnd(): ExprValue {
    let left = parseEquality();
    while (peek()?.kind === 'op' && peek()?.value === '&&') {
      consume();
      const right = parseEquality();
      left = isTruthy(left) ? right : left;
    }
    return left;
  }

  function parseEquality(): ExprValue {
    let left = parseUnary();
    while (peek()?.kind === 'op' && (peek()?.value === '==' || peek()?.value === '!=')) {
      const op = consume().value;
      const right = parseUnary();
      const eq = equalsActions(left, right);
      left = op === '==' ? eq : !eq;
    }
    return left;
  }

  function parseUnary(): ExprValue {
    if (peek()?.kind === 'op' && peek()?.value === '!') {
      consume();
      return !isTruthy(parseUnary());
    }
    return parsePrimary();
  }

  function parsePrimary(): ExprValue {
    const token = consume();
    if (token.kind === 'op' && token.value === '(') {
      const inner = parseOr();
      const closing = consume();
      assert.ok(closing.kind === 'op' && closing.value === ')', 'Expected closing parenthesis');
      return inner;
    }
    if (token.kind === 'string' || token.kind === 'boolean' || token.kind === 'null') {
      return token.value;
    }
    if (token.kind === 'path') {
      return resolvePath(token.value, context);
    }
    assert.fail(`Unexpected token ${token.value} in expression: ${expression}`);
  }

  const result = parseOr();
  assert.equal(index, tokens.length, `Unexpected trailing tokens in expression: ${expression}`);
  return isTruthy(result);
}

export function readDeployDevCondition(): string {
  return extractJobIfCondition(readFileSync(plansWorkflowUrl, 'utf8'), 'deploy_dev');
}

export const allowedDeployContext: DeployGuardContext = {
  github: {
    repository: 'octadecimal/scenaria',
    event_name: 'push',
    ref: 'refs/heads/master',
  },
  needs: {
    check: { result: 'success' },
    recovery: { result: 'success' },
  },
  vars: {
    SCENERRA_DEV_DEPLOY_ENABLED: 'true',
  },
};

export function buildDeployGuardContext(overrides: DeployGuardOverrides = {}): DeployGuardContext {
  return {
    github: { ...allowedDeployContext.github, ...overrides.github },
    needs: {
      check: { ...allowedDeployContext.needs.check, ...overrides.needs?.check },
      recovery: { ...allowedDeployContext.needs.recovery, ...overrides.needs?.recovery },
    },
    vars: overrides.vars ? { ...overrides.vars } : { ...allowedDeployContext.vars },
  };
}

export function evaluateDeployDevGuard(overrides: DeployGuardOverrides = {}): boolean {
  return evaluateActionsExpression(readDeployDevCondition(), buildDeployGuardContext(overrides));
}

test('deploy_dev workflow guard allows only enabled master pushes on octadecimal/scenaria after green checks', () => {
  const condition = readDeployDevCondition();
  assert.match(condition, /github\.repository/);
  assert.equal(evaluateDeployDevGuard(), true);

  const denied: Array<[string, DeployGuardOverrides]> = [
    ['old repository', { github: { repository: 'octadecimal/scenerra' } }],
    ['unrelated repository', { github: { repository: 'other/scenaria' } }],
    ['pull request event', { github: { event_name: 'pull_request' } }],
    ['manual dispatch event', { github: { event_name: 'workflow_dispatch' } }],
    ['non-master branch', { github: { ref: 'refs/heads/main' } }],
    ['feature branch', { github: { ref: 'refs/heads/scenaria-rename-3' } }],
    ['tag ref', { github: { ref: 'refs/tags/v1.0.0' } }],
    ['failed check job', { needs: { check: { result: 'failure' } } }],
    ['cancelled check job', { needs: { check: { result: 'cancelled' } } }],
    ['skipped check job', { needs: { check: { result: 'skipped' } } }],
    ['failed recovery job', { needs: { recovery: { result: 'failure' } } }],
    ['cancelled recovery job', { needs: { recovery: { result: 'cancelled' } } }],
    ['skipped recovery job', { needs: { recovery: { result: 'skipped' } } }],
    ['switch unset', { vars: {} }],
    ['switch false', { vars: { SCENERRA_DEV_DEPLOY_ENABLED: 'false' } }],
    ['switch empty', { vars: { SCENERRA_DEV_DEPLOY_ENABLED: '' } }],
    ['switch non-true string', { vars: { SCENERRA_DEV_DEPLOY_ENABLED: '1' } }],
  ];

  for (const [label, overrides] of denied) {
    assert.equal(evaluateDeployDevGuard(overrides), false, `expected deploy_dev to skip for ${label}`);
  }
});
