import { describe, expect, it } from 'vitest';
import { areConnected, connectedHoles, createBreadboard, nearestHole } from './breadboard';

const board = createBreadboard();

describe('breadboard layout', () => {
  it('has 830 holes: 630 terminal holes and 200 rail holes', () => {
    expect(board.holes.length).toBe(830);
    expect(board.holes.filter((h) => h.kind === 'terminal').length).toBe(630);
    expect(board.holes.filter((h) => h.kind === 'rail').length).toBe(200);
  });

  it('gives every hole a unique id', () => {
    const ids = new Set(board.holes.map((h) => h.id));
    expect(ids.size).toBe(board.holes.length);
  });

  it('never puts two holes at the same position', () => {
    expect(board.holeByPosition.size).toBe(board.holes.length);
  });
});

describe('terminal strips', () => {
  it('connects the 5 holes a to e in the same column', () => {
    expect(connectedHoles(board, 'c12').sort()).toEqual(['a12', 'b12', 'c12', 'd12', 'e12']);
  });

  it('connects the 5 holes f to j in the same column', () => {
    expect(connectedHoles(board, 'h40').sort()).toEqual(['f40', 'g40', 'h40', 'i40', 'j40']);
  });

  it('does not connect across the center channel', () => {
    expect(areConnected(board, 'e10', 'f10')).toBe(false);
  });

  it('does not connect neighbouring columns', () => {
    expect(areConnected(board, 'a10', 'a11')).toBe(false);
  });

  it('has 126 strips of exactly 5 holes', () => {
    const strips = [...board.nets.entries()].filter(([id]) => id.startsWith('strip-'));
    expect(strips.length).toBe(126);
    for (const [, members] of strips) expect(members.length).toBe(5);
  });
});

describe('power rails', () => {
  it('connects every hole along one rail, across the gaps between groups', () => {
    expect(areConnected(board, 'T+1', 'T+50')).toBe(true);
    expect(areConnected(board, 'T+5', 'T+6')).toBe(true);
    expect(connectedHoles(board, 'B-17').length).toBe(50);
  });

  it('keeps the + and - rails separate', () => {
    expect(areConnected(board, 'T+1', 'T-1')).toBe(false);
    expect(areConnected(board, 'B+1', 'B-1')).toBe(false);
  });

  it('keeps the top rails separate from the bottom rails', () => {
    expect(areConnected(board, 'T+1', 'B+1')).toBe(false);
    expect(areConnected(board, 'T-1', 'B-1')).toBe(false);
  });

  it('does not connect rails to terminal strips', () => {
    expect(areConnected(board, 'T-3', 'a3')).toBe(false);
  });
});

describe('finding holes', () => {
  it('finds the hole nearest to a point', () => {
    expect(nearestHole(board, 0.2, -0.1)?.id).toBe('a1');
    expect(nearestHole(board, 62, 11)?.id).toBe('j63');
  });

  it('returns nothing over the center channel or off the board', () => {
    expect(nearestHole(board, 10, 5.5)).toBeUndefined();
    expect(nearestHole(board, -5, 0)).toBeUndefined();
  });

  it('rejects unknown hole ids', () => {
    expect(areConnected(board, 'z99', 'a1')).toBe(false);
    expect(connectedHoles(board, 'z99')).toEqual([]);
  });
});