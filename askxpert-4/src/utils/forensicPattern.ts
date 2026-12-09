export const FORENSIC_ROWS = 5;
export const FORENSIC_COLS = 6;

// 4 corner cells act as orientation anchors (TL=1, TR=1, BL=1, BR=0)
export const isAnchorCell = (r: number, c: number): boolean =>
  (r === 0 && c === 0) ||
  (r === 0 && c === FORENSIC_COLS - 1) ||
  (r === FORENSIC_ROWS - 1 && c === 0) ||
  (r === FORENSIC_ROWS - 1 && c === FORENSIC_COLS - 1);

export const getAnchorValue = (r: number, c: number): boolean => {
  if (r === FORENSIC_ROWS - 1 && c === FORENSIC_COLS - 1) return false;
  return true;
};

/**
 * Deterministic 20-bit viewer fingerprint (0..1,048,575) derived from normalized email.
 * Uses FNV-1a 32-bit mixed into 20 bits so all past & future purchases map without DB migration.
 */
export const computeForensicId = (email: string): number => {
  const normalized = (email || 'member').trim().toLowerCase();
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  return ((hash >>> 0) ^ ((hash >>> 20) & 0xfff)) & 0xfffff;
};

export const computeChecksum6 = (id20: number): number => {
  return (((id20 >>> 14) ^ (id20 >>> 8) ^ (id20 >>> 2) ^ 0x2a) & 0x3f) >>> 0;
};

export const formatForensicCode = (id20: number): string => {
  return `#${(id20 & 0xfffff).toString(16).toUpperCase().padStart(5, '0')}`;
};

export const createEmptyForensicGrid = (): boolean[][] => {
  const grid: boolean[][] = [];
  for (let r = 0; r < FORENSIC_ROWS; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < FORENSIC_COLS; c++) {
      row.push(isAnchorCell(r, c) ? getAnchorValue(r, c) : false);
    }
    grid.push(row);
  }
  return grid;
};

export const encodeIdToGrid = (id20: number): boolean[][] => {
  const checksum = computeChecksum6(id20);
  // 26 payload bits: 20-bit ID (MSB first) + 6-bit checksum (MSB first)
  const bits: boolean[] = [];
  for (let i = 19; i >= 0; i--) {
    bits.push(((id20 >>> i) & 1) === 1);
  }
  for (let i = 5; i >= 0; i--) {
    bits.push(((checksum >>> i) & 1) === 1);
  }

  const grid: boolean[][] = [];
  let bitIdx = 0;
  for (let r = 0; r < FORENSIC_ROWS; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < FORENSIC_COLS; c++) {
      if (isAnchorCell(r, c)) {
        row.push(getAnchorValue(r, c));
      } else {
        row.push(bits[bitIdx++] ?? false);
      }
    }
    grid.push(row);
  }
  return grid;
};

export const encodeEmailToGrid = (email: string): boolean[][] => {
  return encodeIdToGrid(computeForensicId(email));
};

export interface DecodedForensicResult {
  id: number;
  code: string;
  actualChecksum: number;
  expectedChecksum: number;
  checksumValid: boolean;
  activeDataBits: number;
}

export const decodeGridToForensic = (grid: boolean[][]): DecodedForensicResult => {
  const bits: boolean[] = [];
  for (let r = 0; r < FORENSIC_ROWS; r++) {
    for (let c = 0; c < FORENSIC_COLS; c++) {
      if (!isAnchorCell(r, c)) {
        bits.push(Boolean(grid[r]?.[c]));
      }
    }
  }

  let id = 0;
  for (let i = 0; i < 20; i++) {
    id = (id << 1) | (bits[i] ? 1 : 0);
  }
  let actualChecksum = 0;
  for (let i = 20; i < 26; i++) {
    actualChecksum = (actualChecksum << 1) | (bits[i] ? 1 : 0);
  }

  const expectedChecksum = computeChecksum6(id);
  const activeDataBits = bits.filter(Boolean).length;

  return {
    id,
    code: formatForensicCode(id),
    actualChecksum,
    expectedChecksum,
    checksumValid: actualChecksum === expectedChecksum,
    activeDataBits,
  };
};

/**
 * Counts differing data cells (ignoring the 4 fixed anchors) between two 5x6 forensic grids.
 * Allows identifying a buyer even if 1-3 dots were obscured by video compression.
 */
export const countGridBitDifferences = (a: boolean[][], b: boolean[][]): number => {
  let diff = 0;
  for (let r = 0; r < FORENSIC_ROWS; r++) {
    for (let c = 0; c < FORENSIC_COLS; c++) {
      if (isAnchorCell(r, c)) continue;
      if (Boolean(a[r]?.[c]) !== Boolean(b[r]?.[c])) diff++;
    }
  }
  return diff;
};
