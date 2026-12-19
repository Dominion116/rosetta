/** PRD 6.4: score = average byte points - 0.002 * node count. */
export const NODE_PENALTY = 0.002;
export const MIN_IMPROVEMENT = 0.001;

export function scoreFrom(bytePoints: number, totalBytes: number, nodeCount: number): number {
  const average = totalBytes > 0 ? bytePoints / totalBytes : 0;
  return average - NODE_PENALTY * nodeCount;
}

export function shouldKeepPatch(oldScore: number, newScore: number, invariantHolds: boolean): boolean {
  return invariantHolds && newScore - oldScore >= MIN_IMPROVEMENT;
}
