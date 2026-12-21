// Solves a set of linear equations, written as a matrix A and a vector b:
//
//   A[0][0] * x0 + A[0][1] * x1 + ... = b[0]
//   A[1][0] * x0 + A[1][1] * x1 + ... = b[1]
//   ...
//
// and returns the unknowns x0, x1, ... It uses Gaussian elimination, the same
// method you would use on paper: remove one unknown at a time from the
// equations below it, then solve from the last equation back up.
// Returns null when the equations have no single answer.
export function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  // Work on a copy, with b added as an extra last column, so the caller's
  // arrays stay unchanged.
  const m = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    // Partial pivoting: of the rows that are left, use the one with the largest
    // number in this column. Dividing by a tiny number would blow up rounding errors.
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
    }
    // Every row left has (almost) 0 here: two equations say the same thing,
    // or contradict each other.
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];

    // Subtract a multiple of this row from every row below it, so that
    // the unknown x[col] disappears from them.
    for (let row = col + 1; row < n; row++) {
      const factor = m[row][col] / m[col][col];
      for (let k = col; k <= n; k++) m[row][k] -= factor * m[col][k];
    }
  }

  // Back substitution: the last row now has one unknown, the row above it two, and so on.
  const x = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = m[row][n];
    for (let k = row + 1; k < n; k++) sum -= m[row][k] * x[k];
    x[row] = sum / m[row][row];
  }
  return x;
}