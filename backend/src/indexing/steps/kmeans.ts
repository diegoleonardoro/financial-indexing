// src/indexing/steps/kmeans.ts

/**
 * Euclidean distance between two vectors.
 */
function euclid(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

/**
 * Computes the mean of multiple vectors.
 */
function mean(vectors: number[][]): number[] {
  const dim = vectors[0].length;
  const out = new Array(dim).fill(0);
  for (const v of vectors) {
    for (let i = 0; i < dim; i++) {
      out[i] += v[i];
    }
  }
  for (let i = 0; i < dim; i++) {
    out[i] /= vectors.length;
  }
  return out;
}

/**
 * Simple deterministic k-means clustering.
 * Uses first k vectors as initial centroids for reproducibility.
 * 
 * @param vectors - Array of embedding vectors to cluster
 * @param k - Number of clusters
 * @param iters - Number of iterations (default: 8)
 * @returns Array of cluster assignments (index for each vector)
 */
export function kmeansAssign(
  vectors: number[][],
  k: number,
  iters = 8
): number[] {
  if (vectors.length === 0) return [];
  if (vectors.length <= k) {
    // Each vector is its own cluster
    return vectors.map((_, i) => i);
  }

  // Deterministic seed: first k vectors as centroids
  let centroids = vectors.slice(0, k).map((v) => v.slice());
  let assignments = new Array(vectors.length).fill(0);

  for (let t = 0; t < iters; t++) {
    // Assign each vector to nearest centroid
    for (let i = 0; i < vectors.length; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = euclid(vectors[i], centroids[c]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      assignments[i] = best;
    }

    // Recompute centroids
    const buckets: number[][][] = Array.from({ length: k }, () => []);
    for (let i = 0; i < vectors.length; i++) {
      buckets[assignments[i]].push(vectors[i]);
    }

    centroids = buckets.map((b, idx) =>
      b.length > 0 ? mean(b) : centroids[idx]
    );
  }

  return assignments;
}

/**
 * Groups items by their cluster assignment.
 * @returns Map from cluster ID to array of original indices
 */
export function groupByCluster(assignments: number[]): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  
  for (let i = 0; i < assignments.length; i++) {
    const cluster = assignments[i];
    const arr = groups.get(cluster) ?? [];
    arr.push(i);
    groups.set(cluster, arr);
  }
  
  return groups;
}

