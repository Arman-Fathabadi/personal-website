import { expect, test } from '@playwright/test';
import { ExpressionError, FIRST_GRAPH, parse } from '../src/film/expression';

const at = (text: string, x = 0, y = 0) => parse(text).value(x, y, 0);

test('functions are read with the right order of operations', () => {
  expect(at('1 + 2 * 3')).toBe(7);
  expect(at('2^3^2')).toBe(512);
  expect(at('-x^2', 3)).toBe(-9);
  expect(at('(x + y) / 2', 4, 8)).toBe(6);
  expect(at('sqrt(x^2 + y^2)', 3, 4)).toBeCloseTo(5);
  expect(at('sin(0) + cos(0)')).toBe(1);
  expect(Number.isFinite(at(FIRST_GRAPH, 1, 1))).toBe(true);
});

test('what is not a function is turned away and never runs', () => {
  for (const text of ['', '1 +', '(x', 'x)', 'alert(1)', 'window', 'constructor', '__proto__', 'x; y']) {
    expect(() => parse(text), text).toThrow(ExpressionError);
  }
});
