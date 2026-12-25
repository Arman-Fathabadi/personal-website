/**
 * Turns what a visitor types, such as `sin(x) * cos(y)`, into a function. It uses the same
 * shunting-yard method as the Java calculator: operators wait on a stack until something
 * that binds less tightly comes along. Nothing typed is ever run as code.
 */
export type Graph = { value: (x: number, y: number, t: number) => number; moves: boolean; /** What was typed. */ text: string };

/** What the calculator draws before anyone types. */
export const FIRST_GRAPH = 'sin(x) * cos(y)';

export class ExpressionError extends Error {}

type Token = { kind: 'number'; value: number } | { kind: 'name' | 'op'; text: string };

const FUNCTIONS: Record<string, (a: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
};
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };
const VARIABLES = ['x', 'y', 't'];
const RANK: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, neg: 3, '^': 4 };
const NAMES = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), ...VARIABLES].sort((a, b) => b.length - a.length);

function tokenize(text: string): Token[] {
  const source = text
    .toLowerCase()
    .replace(/[−–]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');
  const out: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i);
    const space = /^\s+/.exec(rest);
    if (space) {
      i += space[0].length;
      continue;
    }
    const number = /^(\d+\.?\d*|\.\d+)/.exec(rest);
    if (number) {
      out.push({ kind: 'number', value: Number(number[0]) });
      i += number[0].length;
      continue;
    }
    if ('+-*/^()'.includes(rest[0])) {
      out.push({ kind: 'op', text: rest[0] });
      i++;
      continue;
    }
    // Longest name first, so `xy` reads as x times y and `exp` isn't e, x, p.
    const name = NAMES.find((n) => rest.startsWith(n));
    if (!name) {
      const word = /^[a-z]+/.exec(rest)?.[0] ?? rest[0];
      throw new ExpressionError(`"${word}" isn't something this graph knows. Use x, y, t and functions like sin or sqrt.`);
    }
    out.push({ kind: 'name', text: name });
    i += name.length;
  }
  return out;
}

const isFunction = (t: Token | undefined) => t?.kind === 'name' && t.text in FUNCTIONS;
const isOp = (t: Token | undefined, text: string) => t?.kind === 'op' && t.text === text;

/** Puts in the multiplication signs people leave out: 2x, 3sin(x), (x+1)(y-1). */
function spellOut(tokens: Token[]): Token[] {
  const out: Token[] = [];
  tokens.forEach((t, i) => {
    const prev = tokens[i - 1];
    const ends = prev && (prev.kind === 'number' || (prev.kind === 'name' && !isFunction(prev)) || isOp(prev, ')'));
    const starts = t.kind !== 'op' || t.text === '(';
    if (ends && starts) out.push({ kind: 'op', text: '*' });
    out.push(t);
  });
  return out;
}

type Step = number | string;

function toPostfix(tokens: Token[]): Step[] {
  const out: Step[] = [];
  const stack: string[] = [];
  let expectValue = true;
  tokens.forEach((t, i) => {
    if (t.kind === 'number') {
      out.push(t.value);
      expectValue = false;
    } else if (t.kind === 'name') {
      if (t.text in FUNCTIONS) {
        if (!isOp(tokens[i + 1], '(')) throw new ExpressionError(`Put brackets after ${t.text}, like ${t.text}(x).`);
        stack.push(t.text);
      } else {
        out.push(t.text);
        expectValue = false;
      }
    } else if (t.text === '(') {
      stack.push('(');
      expectValue = true;
    } else if (t.text === ')') {
      if (expectValue) throw new ExpressionError('Something is missing before a closing bracket.');
      while (stack.length && stack[stack.length - 1] !== '(') out.push(stack.pop()!);
      if (!stack.length) throw new ExpressionError('There is a closing bracket too many.');
      stack.pop();
      if (stack.length && stack[stack.length - 1] in FUNCTIONS) out.push(stack.pop()!);
      expectValue = false;
    } else {
      let op = t.text;
      if (expectValue) {
        if (op === '+') return;
        if (op !== '-') throw new ExpressionError(`Something is missing before ${op}.`);
        op = 'neg';
      } else {
        while (stack.length) {
          const top = stack[stack.length - 1];
          if (!(top in RANK)) break;
          if (RANK[top] > RANK[op] || (RANK[top] === RANK[op] && op !== '^')) out.push(stack.pop()!);
          else break;
        }
      }
      stack.push(op);
      expectValue = true;
    }
  });
  if (expectValue) throw new ExpressionError(tokens.length ? 'The end is missing something.' : 'Type a function of x and y.');
  while (stack.length) {
    const op = stack.pop()!;
    if (op === '(') throw new ExpressionError('There is a closing bracket missing.');
    out.push(op);
  }
  return out;
}

type Fn = (x: number, y: number, t: number) => number;

export function parse(text: string): Graph {
  if (text.length > 120) throw new ExpressionError('That is too long. Keep it under 120 characters.');
  const steps = toPostfix(spellOut(tokenize(text)));
  const stack: Fn[] = [];
  for (const s of steps) {
    if (typeof s === 'number') stack.push(() => s);
    else if (s === 'x') stack.push((x) => x);
    else if (s === 'y') stack.push((_, y) => y);
    else if (s === 't') stack.push((_x, _y, t) => t);
    else if (s in CONSTANTS) stack.push(() => CONSTANTS[s]);
    else if (s in FUNCTIONS) {
      const f = FUNCTIONS[s];
      const a = stack.pop()!;
      stack.push((x, y, t) => f(a(x, y, t)));
    } else if (s === 'neg') {
      const a = stack.pop()!;
      stack.push((x, y, t) => -a(x, y, t));
    } else {
      const b = stack.pop()!;
      const a = stack.pop()!;
      if (s === '+') stack.push((x, y, t) => a(x, y, t) + b(x, y, t));
      else if (s === '-') stack.push((x, y, t) => a(x, y, t) - b(x, y, t));
      else if (s === '*') stack.push((x, y, t) => a(x, y, t) * b(x, y, t));
      else if (s === '/') stack.push((x, y, t) => a(x, y, t) / b(x, y, t));
      else stack.push((x, y, t) => a(x, y, t) ** b(x, y, t));
    }
  }
  return { value: stack[0], moves: steps.includes('t'), text: text.trim() };
}
