import { describe, expect, it } from 'vitest';
import { solveLinear } from './linearSolve';

describe('solveLinear', () => {
  it('solves two equations with two unknowns', () => {
    // 2x + y = 5 and x - y = 1, so x = 2 and y = 1
    const x = solveLinear(
      [
        [2, 1],
        [1, -1],
      ],
      [5, 1],
    );
    expect(x).not.toBeNull();
    expect(x![0]).toBeCloseTo(2);
    expect(x![1]).toBeCloseTo(1);
  });

  it('swaps rows when the first number is 0', () => {
    // y = 3 and x + y = 4: without swapping rows it would divide by 0
    const x = solveLinear(
      [
        [0, 1],
        [1, 1],
      ],
      [3, 4],
    );
    expect(x![0]).toBeCloseTo(1);
    expect(x![1]).toBeCloseTo(3);
  });

  it('returns null when there is no single answer', () => {
    // x + y = 1 and 2x + 2y = 5 contradict each other
    expect(
      solveLinear(
        [
          [1, 1],
          [2, 2],
        ],
        [1, 5],
      ),
    ).toBeNull();
  });

  it('leaves its inputs unchanged', () => {
    const A = [
      [4, 1],
      [1, 3],
    ];
    const b = [1, 2];
    solveLinear(A, b);
    expect(A).toEqual([
      [4, 1],
      [1, 3],
    ]);
    expect(b).toEqual([1, 2]);
  });
});