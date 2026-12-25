/**
 * Networks and results of the thesis, copied from github.com/Arman-Fathabadi/qaoa-thesis: the networks from
 * `benchmark_graphs()` in src/maxcut.py, `best` from results/classical_baselines.csv, `quantum` (mean_cut, statevector)
 * from results/qaoa_ideal_vs_noisy.csv and `noise` (mean_alpha) from results/qaoa_noise_sweep.csv.
 */
export type Network = {
  /** Where each pin sits on the mat, 600 by 480. */
  pins: [number, number][];
  /** The pins at both ends of each thread. */
  threads: [number, number][];
  best: number;
  /** The sides of a best cut. */
  answer: number[];
  /** Threads that an average try of the algorithm cuts, without noise. */
  quantum: { layers: number; cut: number }[];
};

export const networks: Network[] = [
  {
    pins: [[222, 268], [380, 44], [322, 170], [330, 400], [72, 238], [532, 286]],
    threads: [[0, 2], [0, 3], [0, 4], [1, 4], [1, 5], [2, 3], [2, 4], [2, 5], [3, 4], [3, 5]],
    best: 8,
    answer: [0, 1, 1, 1, 0, 0],
    quantum: [
      { layers: 1, cut: 5.7109 },
      { layers: 3, cut: 6.1545 },
    ],
  },
  {
    pins: [[218, 51], [401, 421], [378, 60], [187, 408], [531, 170], [83, 332], [521, 330], [82, 157]],
    threads: [
      [0, 1], [0, 2], [0, 4], [0, 6], [0, 7], [1, 3], [1, 4], [1, 5], [1, 6],
      [1, 7], [2, 4], [2, 5], [3, 5], [3, 7], [4, 6], [4, 7], [5, 6], [5, 7],
    ],
    best: 14,
    answer: [0, 1, 1, 0, 0, 0, 1, 1],
    quantum: [
      { layers: 1, cut: 10.0253 },
      { layers: 2, cut: 10.4598 },
    ],
  },
];

/** Errors per operation on two qubits, in percent. */
export const errors = [0, 0.5, 1, 2, 4, 6, 10];

/** Share of the best cut that an average try reaches on the network with six pins, at each of these error rates. */
export const noise = [
  { layers: 1, share: [0.7122, 0.7025, 0.6992, 0.6923, 0.6786, 0.6659, 0.6513] },
  { layers: 2, share: [0.7907, 0.7581, 0.7413, 0.7116, 0.6757, 0.6548, 0.635] },
  { layers: 3, share: [0.8031, 0.7497, 0.7204, 0.6797, 0.6449, 0.6323, 0.6266] },
];

export const thesis = {
  title: 'Design and Performance Evaluation of Noise-Aware Quantum Optimization Algorithms Using Hybrid Quantum–Classical Computing',
  source: 'https://github.com/Arman-Fathabadi/qaoa-thesis',
};
