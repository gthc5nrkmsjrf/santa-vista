export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (a) => a[(Math.random() * a.length) | 0];
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const ease = (t) => t * t * (3 - 2 * t);

export const CELL = 76, ROAD = 16, NB = 8, HALF = CELL * NB / 2, LANE = 4, BOUND = 338;
export const nodePos = (i) => (i - NB / 2) * CELL;
export const blockC = (b) => (b - (NB - 1) / 2) * CELL;
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const rightOf = (fx, fz) => [-fz, fx];

export const ROAD_NAMES_X = ['Coral Way', 'Palm Boulevard', 'Sunset Avenue', 'Harbor Street', 'Vista Parkway', 'Mission Road', 'Laurel Drive', 'Ocean Avenue', 'Bayview Road'];
export const ROAD_NAMES_Z = ['West Shore Dr', 'Alder Street', 'Jacaranda Ave', 'Market Street', 'Central Avenue', 'Vinecrest Blvd', 'Orchid Lane', 'Marina Way', 'East Pier Road'];

export function districtAt(x, z) {
  const bi = clamp(Math.floor((x + HALF) / CELL), 0, NB - 1);
  const bj = clamp(Math.floor((z + HALF) / CELL), 0, NB - 1);
  const d = Math.max(Math.abs(bi - 3.5), Math.abs(bj - 3.5));
  if (d <= 1.5) return 'Downtown Vista';
  if (d > 2.5) {
    if (bj <= 0) return 'North Shore';
    if (bj >= 7) return 'South Beach';
    return bi <= 0 ? 'West Coast' : 'Marina Bay';
  }
  if (bi < 4 && bj < 4) return 'Highland Park';
  if (bi >= 4 && bj < 4) return 'Eastgate';
  if (bi < 4) return 'Dockside';
  return 'Palm Heights';
}
