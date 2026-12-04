// High-performance GPX / CSV footprint parsing, China 370-city spatial lookup,
// CST visit segmentation, and 5-tier classification engine.
//
// Pure ES module with zero DOM dependencies so it runs identically in Web Workers
// and Node.js test/benchmark scripts.

const DEG2RAD = Math.PI / 180.0;

// --- Exact Closed-Form Albers Equal-Area Conic Projection ---
// Matches d3.geoConicEqualArea().rotate([-105, 0]).parallels([25, 47])
//   .scale(1280.455).translate([541.767, 485.938]) to < 1e-12 SVG units.
const ALBERS_SY0 = Math.sin(25.0 * DEG2RAD);
const ALBERS_N = 0.5 * (ALBERS_SY0 + Math.sin(47.0 * DEG2RAD));
const ALBERS_C = 1.0 + ALBERS_SY0 * (2.0 * ALBERS_N - ALBERS_SY0);
const ALBERS_R_CENTER =
  Math.sqrt(ALBERS_C - 2.0 * ALBERS_N * Math.sin(33.6442 * DEG2RAD)) / ALBERS_N;
const ALBERS_SCALE = 1280.455;
const ALBERS_TX = 541.767;
const ALBERS_TY = 485.938;
const ALBERS_LON0 = 105.0;

// Broad China geographic bounding box for ultra-fast pre-filtering
export const CN_LAT_MIN = 3.5;
export const CN_LAT_MAX = 54.0;
export const CN_LON_MIN = 73.0;
export const CN_LON_MAX = 135.5;

export function isInChinaBBox(lat, lon) {
  return lat >= CN_LAT_MIN && lat <= CN_LAT_MAX && lon >= CN_LON_MIN && lon <= CN_LON_MAX;
}

export function projectChinaXY(lon, lat, out) {
  const phi = lat * DEG2RAD;
  const theta = ALBERS_N * (lon - ALBERS_LON0) * DEG2RAD;
  const r = Math.sqrt(Math.max(0.0, ALBERS_C - 2.0 * ALBERS_N * Math.sin(phi))) / ALBERS_N;
  out[0] = ALBERS_TX + ALBERS_SCALE * r * Math.sin(theta);
  out[1] = ALBERS_TY + ALBERS_SCALE * (r * Math.cos(theta) - ALBERS_R_CENTER);
}

// Sansha City (460300, South China Sea islands — drawn only in inset box, empty on main map)
function isSanshaPoint(lat, lon) {
  // Xisha Islands (Yongxing Island, Qilianyu, Yongle Islands)
  if (lat >= 15.7 && lat <= 17.15 && lon >= 111.15 && lon <= 112.85) return true;
  // Huangyan Island (Zhongsha)
  if (lat >= 15.05 && lat <= 15.25 && lon >= 117.68 && lon <= 117.85) return true;
  // Nansha core islands & reefs (Yongshu, Meiji, Zhubi, Taiping)
  if (lat >= 9.3 && lat <= 11.5 && lon >= 112.4 && lon <= 115.6) return true;
  return false;
}

// --- Flat Typed-Array Spatial Index for SVG M/l/L/z Paths ---

function parseSvgPathToRings(d) {
  if (!d) return [];
  const rings = [];
  const len = d.length;
  let i = 0;
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let cmd = '';
  let coords = [];

  const flushRing = () => {
    const ptCount = coords.length >> 1;
    if (ptCount >= 3) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      const flat = new Float32Array(ptCount * 2);
      for (let k = 0; k < ptCount * 2; k += 2) {
        const x = coords[k];
        const y = coords[k + 1];
        flat[k] = x;
        flat[k + 1] = y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      rings.push({ flat, count: ptCount, minX, minY, maxX, maxY });
    }
    coords = [];
  };

  const skipSep = () => {
    while (i < len) {
      const c = d.charCodeAt(i);
      if (c === 32 || c === 44 || c === 9 || c === 10 || c === 13) i++;
      else break;
    }
  };

  const readNumber = () => {
    skipSep();
    if (i >= len) return NaN;
    const start = i;
    const c0 = d.charCodeAt(i);
    if (c0 === 45 || c0 === 43) i++;
    while (i < len) {
      const c = d.charCodeAt(i);
      if ((c >= 48 && c <= 57) || c === 46) i++;
      else if (c === 101 || c === 69) {
        i++;
        if (i < len && (d.charCodeAt(i) === 45 || d.charCodeAt(i) === 43)) i++;
      } else break;
    }
    return i > start ? parseFloat(d.slice(start, i)) : NaN;
  };

  while (i < len) {
    skipSep();
    if (i >= len) break;
    const ch = d.charCodeAt(i);
    if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122)) {
      cmd = d[i++];
      if (cmd === 'z' || cmd === 'Z') {
        flushRing();
        curX = startX;
        curY = startY;
        cmd = '';
        continue;
      }
      if (cmd === 'M' || cmd === 'm') {
        flushRing();
      }
    }

    if (cmd === 'M' || cmd === 'm' || cmd === 'L' || cmd === 'l') {
      const x = readNumber();
      const y = readNumber();
      if (Number.isNaN(x) || Number.isNaN(y)) break;
      if (cmd === 'M') {
        curX = x;
        curY = y;
        startX = curX;
        startY = curY;
        cmd = 'L';
      } else if (cmd === 'm') {
        curX += x;
        curY += y;
        startX = curX;
        startY = curY;
        cmd = 'l';
      } else if (cmd === 'L') {
        curX = x;
        curY = y;
      } else {
        curX += x;
        curY += y;
      }
      coords.push(curX, curY);
    } else if (cmd === 'H' || cmd === 'h') {
      const x = readNumber();
      if (Number.isNaN(x)) break;
      curX = cmd === 'H' ? x : curX + x;
      coords.push(curX, curY);
    } else if (cmd === 'V' || cmd === 'v') {
      const y = readNumber();
      if (Number.isNaN(y)) break;
      curY = cmd === 'V' ? y : curY + y;
      coords.push(curX, curY);
    } else {
      break;
    }
  }
  flushRing();
  return rings;
}

function pointInPoly(x, y, poly) {
  if (x < poly.minX || x > poly.maxX || y < poly.minY || y > poly.maxY) return false;
  let inside = false;
  const rings = poly.rings;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    if (x < ring.minX || x > ring.maxX || y < ring.minY || y > ring.maxY) continue;
    const flat = ring.flat;
    const n2 = ring.count * 2;
    let x1 = flat[n2 - 2];
    let y1 = flat[n2 - 1];
    for (let j = 0; j < n2; j += 2) {
      const x2 = flat[j];
      const y2 = flat[j + 1];
      if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) {
        inside = !inside;
      }
      x1 = x2;
      y1 = y2;
    }
  }
  return inside;
}

function pointToPolyMinDistSq(x, y, poly, maxDist) {
  if (
    x < poly.minX - maxDist ||
    x > poly.maxX + maxDist ||
    y < poly.minY - maxDist ||
    y > poly.maxY + maxDist
  ) {
    return Infinity;
  }
  let best = Infinity;
  const rings = poly.rings;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    if (
      x < ring.minX - maxDist ||
      x > ring.maxX + maxDist ||
      y < ring.minY - maxDist ||
      y > ring.maxY + maxDist
    ) {
      continue;
    }
    const flat = ring.flat;
    const n2 = ring.count * 2;
    let x1 = flat[n2 - 2];
    let y1 = flat[n2 - 1];
    for (let j = 0; j < n2; j += 2) {
      const x2 = flat[j];
      const y2 = flat[j + 1];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      let t = lenSq > 0 ? ((x - x1) * dx + (y - y1) * dy) / lenSq : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const ddx = x - (x1 + t * dx);
      const ddy = y - (y1 + t * dy);
      const dSq = ddx * ddx + ddy * ddy;
      if (dSq < best) best = dSq;
      x1 = x2;
      y1 = y2;
    }
  }
  return best;
}

export class ChinaSpatialIndex {
  /**
   * @param {Record<string, string>} unitPathsMap - { [code]: svgPathString } (prefer map-fine.json!)
   * @param {number} cellSize - uniform grid cell size in SVG units (1 unit ≈ 5 km)
   */
  constructor(unitPathsMap, cellSize = 6.0) {
    this.cellSize = cellSize;
    this.invCell = 1.0 / cellSize;
    this.polys = [];
    const cellMap = new Map();

    for (const [code, d] of Object.entries(unitPathsMap)) {
      if (!d) continue;
      const rings = parseSvgPathToRings(d);
      if (rings.length === 0) continue;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let r = 0; r < rings.length; r++) {
        if (rings[r].minX < minX) minX = rings[r].minX;
        if (rings[r].minY < minY) minY = rings[r].minY;
        if (rings[r].maxX > maxX) maxX = rings[r].maxX;
        if (rings[r].maxY > maxY) maxY = rings[r].maxY;
      }

      const polyIdx = this.polys.length;
      this.polys.push({ code, minX, minY, maxX, maxY, rings });

      const gx0 = Math.floor(minX * this.invCell);
      const gx1 = Math.floor(maxX * this.invCell);
      const gy0 = Math.floor(minY * this.invCell);
      const gy1 = Math.floor(maxY * this.invCell);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const key = (gx + 1024) * 4096 + (gy + 1024);
          let arr = cellMap.get(key);
          if (!arr) {
            arr = [];
            cellMap.set(key, arr);
          }
          arr.push(polyIdx);
        }
      }
    }

    this.grid = new Map();
    for (const [k, arr] of cellMap.entries()) {
      this.grid.set(k, new Uint16Array(arr));
    }
    this.lastHint = -1;
    this._pt = new Float64Array(2);
  }

  _lookupExactXY(x, y) {
    if (this.lastHint >= 0 && pointInPoly(x, y, this.polys[this.lastHint])) {
      return this.polys[this.lastHint].code;
    }
    const gx = Math.floor(x * this.invCell);
    const gy = Math.floor(y * this.invCell);
    const cands = this.grid.get((gx + 1024) * 4096 + (gy + 1024));
    if (!cands) return null;
    for (let i = 0; i < cands.length; i++) {
      const idx = cands[i];
      if (idx === this.lastHint) continue;
      if (pointInPoly(x, y, this.polys[idx])) {
        this.lastHint = idx;
        return this.polys[idx].code;
      }
    }
    return null;
  }

  _lookupNearestXY(x, y, maxDist) {
    const maxDistSq = maxDist * maxDist;
    let bestSq = maxDistSq;
    let bestIdx = -1;
    const gx0 = Math.floor((x - maxDist) * this.invCell);
    const gx1 = Math.floor((x + maxDist) * this.invCell);
    const gy0 = Math.floor((y - maxDist) * this.invCell);
    const gy1 = Math.floor((y + maxDist) * this.invCell);

    for (let cx = gx0; cx <= gx1; cx++) {
      for (let cy = gy0; cy <= gy1; cy++) {
        const cands = this.grid.get((cx + 1024) * 4096 + (cy + 1024));
        if (!cands) continue;
        for (let i = 0; i < cands.length; i++) {
          const idx = cands[i];
          const dSq = pointToPolyMinDistSq(x, y, this.polys[idx], maxDist);
          if (dSq < bestSq) {
            bestSq = dSq;
            bestIdx = idx;
          }
        }
      }
    }
    if (bestIdx >= 0) {
      this.lastHint = bestIdx;
      return this.polys[bestIdx].code;
    }
    return null;
  }

  /**
   * Look up 6-digit China administrative code for WGS-84 (lat, lon).
   * @param {number} lat
   * @param {number} lon
   * @param {boolean} allowCoastalSnap - snap coastal points within ~1.7 km of simplified coastline
   */
  lookup(lat, lon, allowCoastalSnap = true) {
    if (lat < 17.3 && isSanshaPoint(lat, lon)) {
      return '460300';
    }
    const pt = this._pt;
    projectChinaXY(lon, lat, pt);
    const code = this._lookupExactXY(pt[0], pt[1]);
    if (code) return code;

    if (allowCoastalSnap) {
      // 0.35 SVG units ≈ 1.75 km — covers coastal airports, piers, Macao/HK bridges without jumping borders
      const snapped = this._lookupNearestXY(pt[0], pt[1], 0.35);
      if (snapped) return snapped;
    }
    return null;
  }
}

// --- Fast Timestamp Parsing ---

export function parseIsoTimestampFast(str) {
  const s = str.trim();
  const len = s.length;
  if (
    len >= 19 &&
    s.charCodeAt(4) === 45 &&
    s.charCodeAt(7) === 45 &&
    (s.charCodeAt(10) === 84 || s.charCodeAt(10) === 32) &&
    s.charCodeAt(13) === 58 &&
    s.charCodeAt(16) === 58
  ) {
    const yr =
      (s.charCodeAt(0) - 48) * 1000 +
      (s.charCodeAt(1) - 48) * 100 +
      (s.charCodeAt(2) - 48) * 10 +
      (s.charCodeAt(3) - 48);
    const mo = (s.charCodeAt(5) - 48) * 10 + (s.charCodeAt(6) - 48);
    const dy = (s.charCodeAt(8) - 48) * 10 + (s.charCodeAt(9) - 48);
    const hr = (s.charCodeAt(11) - 48) * 10 + (s.charCodeAt(12) - 48);
    const mi = (s.charCodeAt(14) - 48) * 10 + (s.charCodeAt(15) - 48);
    const sc = (s.charCodeAt(17) - 48) * 10 + (s.charCodeAt(18) - 48);

    if (yr >= 1970 && yr <= 2100 && mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
      let utcMs = Date.UTC(yr, mo - 1, dy, hr, mi, sc);
      let idx = 19;
      if (idx < len && s.charCodeAt(idx) === 46) {
        idx++;
        let frac = 0;
        let div = 1;
        while (idx < len) {
          const c = s.charCodeAt(idx);
          if (c >= 48 && c <= 57) {
            frac = frac * 10 + (c - 48);
            div *= 10;
            idx++;
          } else break;
        }
        utcMs += (frac / div) * 1000;
      }
      if (idx === len || (idx === len - 1 && (s.charCodeAt(idx) === 90 || s.charCodeAt(idx) === 122))) {
        return utcMs * 0.001;
      }
      const signCh = s.charCodeAt(idx);
      if (signCh === 43 || signCh === 45) {
        const sign = signCh === 43 ? 1 : -1;
        const rest = s.slice(idx + 1).replace(':', '');
        if (rest.length >= 4) {
          const tzH = parseInt(rest.slice(0, 2), 10);
          const tzM = parseInt(rest.slice(2, 4), 10);
          if (!Number.isNaN(tzH) && !Number.isNaN(tzM)) {
            utcMs -= sign * (tzH * 3600 + tzM * 60) * 1000;
            return utcMs * 0.001;
          }
        }
      }
    }
  }
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? NaN : ms * 0.001;
}

export function parseFlexibleTimestamp(raw) {
  if (!raw) return NaN;
  const s = raw.trim();
  if (!s) return NaN;

  const c0 = s.charCodeAt(0);
  if (c0 >= 48 && c0 <= 57) {
    let isNum = true;
    let hasDot = false;
    for (let i = 1; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 46) hasDot = true;
      else if (c < 48 || c > 57) {
        isNum = false;
        break;
      }
    }
    if (isNum) {
      // Compact 14-digit YYYYMMDDHHmmss
      if (!hasDot && s.length === 14) {
        const yr = parseInt(s.slice(0, 4), 10);
        const mo = parseInt(s.slice(4, 6), 10);
        const dy = parseInt(s.slice(6, 8), 10);
        const hr = parseInt(s.slice(8, 10), 10);
        const mi = parseInt(s.slice(10, 12), 10);
        const sc = parseInt(s.slice(12, 14), 10);
        if (
          yr >= 1970 &&
          yr <= 2099 &&
          mo >= 1 &&
          mo <= 12 &&
          dy >= 1 &&
          dy <= 31 &&
          hr <= 23 &&
          mi <= 59 &&
          sc <= 59
        ) {
          return Date.UTC(yr, mo - 1, dy, hr, mi, sc) * 0.001;
        }
      }
      const n = parseFloat(s);
      if (Number.isNaN(n)) return NaN;
      if (n > 1e16) return n * 1e-9;
      if (n > 1e13) return n * 1e-6;
      if (n > 1e11) return n * 1e-3;
      if (n > 1e8 && n < 4e9) return n;
      return NaN;
    }
  }

  if (s.length >= 10 && s.charCodeAt(4) === 47 && s.charCodeAt(7) === 47) {
    const normalized = s.slice(0, 4) + '-' + s.slice(5, 7) + '-' + s.slice(8);
    return parseIsoTimestampFast(normalized);
  }
  return parseIsoTimestampFast(s);
}

// --- Growable Typed-Array Point Collector ---

export class ChinaPointBuffer {
  constructor(initialCapacity = 32768) {
    this.cap = initialCapacity;
    this.len = 0;
    this.ts = new Float64Array(this.cap);
    this.lat = new Float32Array(this.cap);
    this.lon = new Float32Array(this.cap);
    this.speed = new Float32Array(this.cap);
    this.alt = new Float32Array(this.cap);
    this.acc = new Float32Array(this.cap);
    this.validTsCount = 0;
  }

  push(ts, lat, lon, speed, alt, acc) {
    if (this.len === this.cap) this._grow();
    const i = this.len++;
    this.ts[i] = ts;
    this.lat[i] = lat;
    this.lon[i] = lon;
    this.speed[i] = speed;
    this.alt[i] = alt;
    this.acc[i] = acc;
    if (!Number.isNaN(ts)) this.validTsCount++;
  }

  _grow() {
    const nextCap = this.cap * 2;
    const grow64 = (a) => {
      const b = new Float64Array(nextCap);
      b.set(a);
      return b;
    };
    const grow32 = (a) => {
      const b = new Float32Array(nextCap);
      b.set(a);
      return b;
    };
    this.ts = grow64(this.ts);
    this.lat = grow32(this.lat);
    this.lon = grow32(this.lon);
    this.speed = grow32(this.speed);
    this.alt = grow32(this.alt);
    this.acc = grow32(this.acc);
    this.cap = nextCap;
  }
}

// --- High-Performance O(N) Streaming GPX Parser ---

function extractAttrFloat(tagStr, attrName) {
  const len = tagStr.length;
  const aLen = attrName.length;
  let idx = tagStr.indexOf(attrName);
  while (idx >= 0) {
    if (idx === 0 || tagStr.charCodeAt(idx - 1) <= 32) {
      let p = idx + aLen;
      while (p < len && tagStr.charCodeAt(p) <= 32) p++;
      if (p < len && tagStr.charCodeAt(p) === 61) {
        p++;
        while (p < len && tagStr.charCodeAt(p) <= 32) p++;
        const q = tagStr.charCodeAt(p);
        if (q === 34 || q === 39) {
          p++;
          const end = tagStr.indexOf(q === 34 ? '"' : "'", p);
          if (end > p) return parseFloat(tagStr.slice(p, end));
        }
        return NaN;
      }
    }
    idx = tagStr.indexOf(attrName, idx + 1);
  }
  return NaN;
}

function extractTagContent(block, openTag, closeTag) {
  const s = block.indexOf(openTag);
  if (s < 0) return null;
  const start = s + openTag.length;
  const e = block.indexOf(closeTag, start);
  if (e < 0) return null;
  return block.slice(start, e);
}

function extractSpeedFromGpxBlock(block) {
  const val = extractTagContent(block, 'speed>', '<');
  if (val !== null) {
    const n = parseFloat(val);
    return Number.isNaN(n) ? -1 : n;
  }
  return -1;
}

function extractAccFromGpxBlock(block) {
  let val = extractTagContent(block, '<hAcc>', '</hAcc>');
  if (val === null) val = extractTagContent(block, '<accuracy>', '</accuracy>');
  if (val === null) val = extractTagContent(block, '<horizontalAccuracy>', '</horizontalAccuracy>');
  if (val !== null) {
    const n = parseFloat(val);
    return Number.isNaN(n) ? -1 : n;
  }
  return -1;
}

export class GpxStreamParser {
  constructor(pointBuffer) {
    this.buf = pointBuffer;
    this.carry = '';
    this.totalPoints = 0;
    this.chinaPoints = 0;
  }

  feed(chunkText) {
    const text = this.carry ? this.carry + chunkText : chunkText;
    const len = text.length;
    let pos = 0;

    // Cached next-occurrence cursors guarantee strict O(N) scanning
    let iTrk = text.indexOf('<trkpt', 0);
    let iRte = text.indexOf('<rtept', 0);
    let iWpt = text.indexOf('<wpt', 0);

    while (pos < len) {
      if (iTrk >= 0 && iTrk < pos) iTrk = text.indexOf('<trkpt', pos);
      if (iRte >= 0 && iRte < pos) iRte = text.indexOf('<rtept', pos);
      if (iWpt >= 0 && iWpt < pos) iWpt = text.indexOf('<wpt', pos);

      let start = -1;
      let tagLen = 0;
      let closeTag = '';

      if (iTrk >= 0) {
        start = iTrk;
        tagLen = 6;
        closeTag = '</trkpt>';
      }
      if (iRte >= 0 && (start < 0 || iRte < start)) {
        start = iRte;
        tagLen = 6;
        closeTag = '</rtept>';
      }
      if (iWpt >= 0 && (start < 0 || iWpt < start)) {
        start = iWpt;
        tagLen = 4;
        closeTag = '</wpt>';
      }

      if (start < 0) {
        this.carry = len > 8 ? text.slice(len - 8) : text;
        return;
      }

      if (start + tagLen < len) {
        const nextCh = text.charCodeAt(start + tagLen);
        if (nextCh > 32 && nextCh !== 62 && nextCh !== 47) {
          pos = start + tagLen;
          continue;
        }
      }

      const openEnd = text.indexOf('>', start + tagLen);
      if (openEnd < 0) {
        this.carry = text.slice(start);
        return;
      }

      const isSelfClosing = text.charCodeAt(openEnd - 1) === 47;
      let endIdx = openEnd + 1;
      let body = '';

      if (!isSelfClosing) {
        const closeIdx = text.indexOf(closeTag, openEnd + 1);
        if (closeIdx < 0) {
          this.carry = text.slice(start);
          return;
        }
        body = text.slice(openEnd + 1, closeIdx);
        endIdx = closeIdx + closeTag.length;
      }

      this.totalPoints++;
      const openTagStr = text.slice(start + tagLen, openEnd);
      const lat = extractAttrFloat(openTagStr, 'lat');
      const lon = extractAttrFloat(openTagStr, 'lon');

      if (!Number.isNaN(lat) && !Number.isNaN(lon) && isInChinaBBox(lat, lon)) {
        let ts = NaN;
        let alt = NaN;
        let speed = -1;
        let acc = -1;
        if (body) {
          const timeStr = extractTagContent(body, '<time>', '</time>');
          if (timeStr !== null) ts = parseIsoTimestampFast(timeStr);
          const eleStr = extractTagContent(body, '<ele>', '</ele>');
          if (eleStr !== null) {
            const e = parseFloat(eleStr);
            if (!Number.isNaN(e)) alt = e;
          }
          speed = extractSpeedFromGpxBlock(body);
          acc = extractAccFromGpxBlock(body);
        }
        this.buf.push(ts, lat, lon, speed, alt, acc);
        this.chinaPoints++;
      }

      pos = endIdx;
    }

    this.carry = '';
  }

  finish() {
    if (this.carry) {
      const rem = this.carry;
      this.carry = '';
      this.feed(rem + '        ');
      this.carry = '';
    }
    return {
      format: 'gpx',
      appHint: 'GPX',
      totalPoints: this.totalPoints,
      chinaPoints: this.chinaPoints,
    };
  }
}

// --- Intelligent Multi-App CSV Auto-Detector & Fast Chunked Scanner ---

function normalizeColName(name) {
  return String(name || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-().（）[\]/]+/g, '');
}

function splitCsvLine(line, delim) {
  if (line.indexOf('"') < 0) return line.split(delim);
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === delim && !inQ) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function detectDelimiter(sampleLines) {
  const candidates = [',', '\t', ';'];
  let bestDelim = ',';
  let bestScore = -1;

  for (const d of candidates) {
    const counts = [];
    for (const ln of sampleLines) {
      if (!ln.trim()) continue;
      counts.push(splitCsvLine(ln, d).length);
    }
    if (counts.length === 0) continue;
    const cols = counts[0];
    if (cols < 2) continue;
    const consistent = counts.filter((c) => c === cols).length / counts.length;
    const score = consistent * 100 + Math.min(cols, 20);
    if (score > bestScore) {
      bestScore = score;
      bestDelim = d;
    }
  }
  return bestDelim;
}

const COL_PATTERNS = {
  lat: [
    { re: /^(wgs84?lat|latitude|lat|纬度|緯度|gpslat|gpslatitude|positionlat)$/, score: 100 },
    { re: /^(latdeg|latdegree|startlat|locationlat|coordlat|pointlat|geolat)$/, score: 85 },
    { re: /(latitude|纬度|緯度)/, score: 75 },
    { re: /(^lat$|lat$)/, score: 65 },
  ],
  lon: [
    { re: /^(wgs84?lon|wgs84?lng|longitude|lon|lng|long|经度|経度|gpslon|gpslng|gpslongitude|positionlong|positionlon)$/, score: 100 },
    { re: /^(londeg|lngdeg|longdeg|startlon|locationlon|coordlon|pointlon|geolon|geolng)$/, score: 85 },
    { re: /(longitude|经度|経度)/, score: 75 },
    { re: /(^lon$|^lng$|^long$|lon$|lng$|long$)/, score: 65 },
  ],
  combinedCoord: [
    { re: /^(lonlat|latlon|latlng|lnglat|coordinates|coordinate|coord|location|wkt|geom|geometry|point|经纬度|緯度経度)$/, score: 90 },
  ],
  time: [
    { re: /^(timestamp|geotime|datatime|datetime|fixtime|isotst|tst|gpstime|utctime|utc|time|recordedat|createdat|时间|时间戳|日時|時刻|記録日時)$/, score: 100 },
    { re: /^(devicetime|timems|timesec|epoch|ts|unixtime|locatetime|locationtime|pointtime|loctime|recordtime|tracktime|localtimestamp|starttime|dateandtime)$/, score: 90 },
    { re: /^(servertime|updatetime|collecttime|ctime)$/, score: 80 },
    { re: /(timestamp|datetime|datatime|geotime|时间|日時|時刻)/, score: 75 },
    { re: /(time|date)/, score: 50 },
  ],
  dateOnly: [{ re: /^(date|day|日期|日付|年月日)$/, score: 90 }],
  timeOnly: [{ re: /^(time|clock|时间|時刻)$/, score: 85 }],
  speed: [
    { re: /^(speed|spd|velocity|vel|speedms|speedmps|enhancedspeed|速度)$/, score: 100 },
    { re: /^(speedkmh|speedkph|kmh|kph|speedmph|speedknots)$/, score: 95 },
    { re: /(speed|velocity|速度)/, score: 70 },
  ],
  alt: [
    { re: /^(altitude|alt|elevation|ele|height|enhancedaltitude|altitudem|elevationm|altm|elem|海拔|高度|標高)$/, score: 100 },
    { re: /(altitude|elevation|海拔|標高)/, score: 75 },
  ],
  acc: [
    { re: /^(accuracy|hacc|horizontalaccuracy|gpsaccuracy|accuracym|acc|precision|精度|水平精度)$/, score: 100 },
    { re: /(accuracy|hacc|精度)/, score: 75 },
  ],
};

function matchHeaderScore(normName, field) {
  let penalty = 0;
  if ((field === 'lat' || field === 'lon') && /(gcj|bd09|baidu|mars|amap)/.test(normName)) {
    penalty = 20;
  }
  if (field === 'lon' && /(along|belong|prolong|oblong)/.test(normName)) return 0;
  if (field === 'acc' && /(vertical|vacc|altitude)/.test(normName)) return 0;
  if (field === 'time' && /(vertical|zone|offset|duration|elapsed|spent|stay|daytime|grouptime)/.test(normName)) {
    return 0;
  }
  const pats = COL_PATTERNS[field];
  for (let i = 0; i < pats.length; i++) {
    if (pats[i].re.test(normName)) return Math.max(1, pats[i].score - penalty);
  }
  return 0;
}

function parseCombinedCoord(raw, preferLonFirst = false) {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;

  if (s.charCodeAt(0) === 80 || s.charCodeAt(0) === 112) {
    const m = s.match(/^point(?:\s+[zm]{1,2})?\s*\(\s*([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)/i);
    if (m) {
      const lon = parseFloat(m[1]);
      const lat = parseFloat(m[2]);
      if (!Number.isNaN(lat) && !Number.isNaN(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        return [lat, lon];
      }
    }
  }

  const m = s.match(/^([-+]?\d+(?:\.\d+)?)\s*[,/\s]\s*([-+]?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const a = parseFloat(m[1]);
  const b = parseFloat(m[2]);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;

  if (Math.abs(a) > 90 && Math.abs(b) <= 90) return [b, a];
  if (Math.abs(b) > 90 && Math.abs(a) <= 90) return [a, b];
  return preferLonFirst ? [b, a] : [a, b];
}

export function detectCsvSchema(sampleText) {
  const rawLines = sampleText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 80);

  if (rawLines.length === 0) throw new Error('CSV_EMPTY');

  const delim = detectDelimiter(rawLines);
  const firstRow = splitCsvLine(rawLines[0], delim);
  const numCols = firstRow.length;

  let nonNumericCount = 0;
  for (const cell of firstRow) {
    const t = cell.trim();
    if (t && Number.isNaN(Number(t))) nonNumericCount++;
  }
  const hasHeader = nonNumericCount >= Math.max(2, Math.ceil(numCols * 0.4));
  const headers = hasHeader ? firstRow.map((h) => h.trim()) : firstRow.map((_, i) => `col_${i}`);
  const dataRows = (hasHeader ? rawLines.slice(1) : rawLines).map((l) => splitCsvLine(l, delim));

  const cols = {
    lat: -1,
    lon: -1,
    combinedCoord: -1,
    combinedPreferLonFirst: false,
    time: -1,
    dateOnly: -1,
    timeOnly: -1,
    speed: -1,
    alt: -1,
    acc: -1,
  };

  if (hasHeader) {
    const normHeaders = headers.map(normalizeColName);
    for (const field of ['lat', 'lon', 'combinedCoord', 'time', 'speed', 'alt', 'acc']) {
      let bestIdx = -1;
      let bestSc = 0;
      for (let i = 0; i < normHeaders.length; i++) {
        const sc = matchHeaderScore(normHeaders[i], field);
        if (sc > bestSc) {
          bestSc = sc;
          bestIdx = i;
        }
      }
      cols[field] = bestIdx;
    }
    if (cols.combinedCoord >= 0) {
      const hNorm = normHeaders[cols.combinedCoord];
      cols.combinedPreferLonFirst = /(lonlat|lnglat|wkt|geom|point)/.test(hNorm);
    }

    let dateIdx = -1;
    let timeOnlyIdx = -1;
    for (let i = 0; i < normHeaders.length; i++) {
      if (matchHeaderScore(normHeaders[i], 'dateOnly') > 0 && dateIdx < 0) dateIdx = i;
      if (matchHeaderScore(normHeaders[i], 'timeOnly') > 0 && timeOnlyIdx < 0) timeOnlyIdx = i;
    }
    if (dateIdx >= 0 && timeOnlyIdx >= 0 && dateIdx !== timeOnlyIdx && dataRows.length > 0) {
      const sampleDate = (dataRows[0][dateIdx] || '').trim();
      const sampleTime = (dataRows[0][timeOnlyIdx] || '').trim();
      if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(sampleDate) && /^\d{1,2}:\d{2}/.test(sampleTime)) {
        cols.dateOnly = dateIdx;
        cols.timeOnly = timeOnlyIdx;
        cols.time = -1;
      }
    }
  }

  const sampleStats = [];
  for (let c = 0; c < numCols; c++) {
    let validNum = 0;
    let validTs = 0;
    let inLatRange = 0;
    let inLonRange = 0;
    let inChinaLat = 0;
    let inChinaLon = 0;
    let minVal = Infinity;
    let maxVal = -Infinity;
    const distinct = new Set();

    for (let r = 0; r < dataRows.length; r++) {
      const raw = (dataRows[r][c] || '').trim();
      if (!raw) continue;
      const num = Number(raw);
      if (!Number.isNaN(num)) {
        validNum++;
        distinct.add(raw);
        if (num < minVal) minVal = num;
        if (num > maxVal) maxVal = num;
        if (num >= -90 && num <= 90) inLatRange++;
        if (num >= -180 && num <= 180) inLonRange++;
        if (num >= 3.5 && num <= 54.0) inChinaLat++;
        if (num >= 73.0 && num <= 135.5) inChinaLon++;
      }
      if (!Number.isNaN(parseFlexibleTimestamp(raw))) validTs++;
    }
    sampleStats.push({
      c,
      validNum,
      validTs,
      inLatRange,
      inLonRange,
      inChinaLat,
      inChinaLon,
      minVal,
      maxVal,
      distinctCount: distinct.size,
    });
  }

  // Detect swapped lat/lon columns
  if (cols.lat >= 0 && cols.lon >= 0 && dataRows.length > 0) {
    const sLat = sampleStats[cols.lat];
    const sLon = sampleStats[cols.lon];
    if (sLat && sLon && sLat.validNum > 0 && sLon.validNum > 0) {
      if (Math.abs(sLat.maxVal) > 90 && Math.abs(sLon.maxVal) <= 90) {
        const tmp = cols.lat;
        cols.lat = cols.lon;
        cols.lon = tmp;
      }
    }
  }

  // Headerless / unknown-column statistical fallback
  if (cols.lat < 0 || cols.lon < 0) {
    const nRows = Math.max(1, dataRows.length);
    if (cols.time < 0 && cols.dateOnly < 0) {
      let bestT = -1;
      let bestTCount = 0;
      for (const st of sampleStats) {
        if (st.validTs >= nRows * 0.7 && st.validTs > bestTCount) {
          bestTCount = st.validTs;
          bestT = st.c;
        }
      }
      cols.time = bestT;
    }

    let bestLon = cols.lon;
    let bestLat = cols.lat;

    if (bestLon < 0) {
      let bestScore = 0;
      for (const st of sampleStats) {
        if (st.c === cols.time || st.c === bestLat || st.validNum < nRows * 0.7) continue;
        if (st.minVal >= -180 && st.maxVal <= 180 && st.inLonRange >= nRows * 0.8) {
          const cnBonus = st.inChinaLon > 0 ? 50 : 0;
          const eastBonus = st.minVal >= 70 && st.maxVal <= 160 ? 30 : 0;
          const decBonus = st.distinctCount > 1 ? 15 : 0;
          const notLatBonus = st.maxVal > 90 ? 40 : 0;
          const sc = cnBonus + eastBonus + decBonus + notLatBonus;
          if (sc > bestScore) {
            bestScore = sc;
            bestLon = st.c;
          }
        }
      }
    }

    if (bestLat < 0) {
      let bestScore = 0;
      for (const st of sampleStats) {
        if (st.c === cols.time || st.c === bestLon || st.validNum < nRows * 0.7) continue;
        if (st.minVal >= -90 && st.maxVal <= 90 && st.inLatRange >= nRows * 0.8) {
          const cnBonus = st.inChinaLat > 0 ? 50 : 0;
          const midLatBonus = st.minVal >= 3 && st.maxVal <= 56 ? 30 : 0;
          const decBonus = st.distinctCount > 1 ? 15 : 0;
          const sc = cnBonus + midLatBonus + decBonus;
          if (sc > bestScore) {
            bestScore = sc;
            bestLat = st.c;
          }
        }
      }
    }

    cols.lat = bestLat;
    cols.lon = bestLon;
  }

  // Combined coordinate column fallback (WKT POINT / "lat,lon")
  if (cols.lat < 0 || cols.lon < 0) {
    const nRows = Math.max(1, dataRows.length);
    if (cols.combinedCoord < 0) {
      for (let c = 0; c < numCols; c++) {
        if (c === cols.time || c === cols.dateOnly || c === cols.timeOnly) continue;
        let hits = 0;
        for (let r = 0; r < dataRows.length; r++) {
          if (parseCombinedCoord(dataRows[r][c], false)) hits++;
        }
        if (hits >= Math.max(1, Math.ceil(nRows * 0.7))) {
          cols.combinedCoord = c;
          break;
        }
      }
    } else {
      let hits = 0;
      for (let r = 0; r < dataRows.length; r++) {
        if (parseCombinedCoord(dataRows[r][cols.combinedCoord], cols.combinedPreferLonFirst)) hits++;
      }
      if (hits === 0) cols.combinedCoord = -1;
    }
  } else {
    cols.combinedCoord = -1;
  }

  if (cols.time < 0 && cols.dateOnly < 0) {
    const nRows = Math.max(1, dataRows.length);
    for (const st of sampleStats) {
      if (st.c === cols.lat || st.c === cols.lon || st.c === cols.combinedCoord) continue;
      if (st.validTs >= nRows * 0.7) {
        cols.time = st.c;
        break;
      }
    }
  }

  if ((cols.lat < 0 || cols.lon < 0) && cols.combinedCoord < 0) {
    throw new Error('CSV_NO_COORDS');
  }

  let speedScale = 1.0;
  if (cols.speed >= 0 && hasHeader) {
    const h = headers[cols.speed].toLowerCase();
    const normSet = new Set(headers.map(normalizeColName));
    if (
      h.includes('km') ||
      h.includes('kph') ||
      (normalizeColName(h) === 'vel' && (normSet.has('tst') || normSet.has('isotst')))
    ) {
      speedScale = 1 / 3.6;
    } else if (h.includes('mph')) {
      speedScale = 0.44704;
    } else if (h.includes('knot') || h.includes('kt')) {
      speedScale = 0.514444;
    }
  }

  return {
    delim,
    hasHeader,
    headers,
    cols,
    speedScale,
    appHint: 'CSV',
    columnSummary: {
      lat: cols.combinedCoord >= 0 ? headers[cols.combinedCoord] : headers[cols.lat],
      lon: cols.combinedCoord >= 0 ? headers[cols.combinedCoord] : headers[cols.lon],
      combined: cols.combinedCoord >= 0 ? headers[cols.combinedCoord] : null,
      time:
        cols.dateOnly >= 0
          ? `${headers[cols.dateOnly]} + ${headers[cols.timeOnly]}`
          : cols.time >= 0
            ? headers[cols.time]
            : null,
      speed: cols.speed >= 0 ? headers[cols.speed] : null,
      alt: cols.alt >= 0 ? headers[cols.alt] : null,
      acc: cols.acc >= 0 ? headers[cols.acc] : null,
    },
  };
}

export class CsvStreamParser {
  constructor(pointBuffer, schema) {
    this.buf = pointBuffer;
    this.schema = schema;
    this.carry = '';
    this.skippedHeader = !schema.hasHeader;
    this.totalPoints = 0;
    this.chinaPoints = 0;

    const c = schema.cols;
    this.cLat = c.lat;
    this.cLon = c.lon;
    this.cCombined = c.combinedCoord;
    this.combinedPreferLonFirst = Boolean(c.combinedPreferLonFirst);
    this.cTime = c.time;
    this.cDateOnly = c.dateOnly;
    this.cTimeOnly = c.timeOnly;
    this.cSpeed = c.speed;
    this.cAlt = c.alt;
    this.cAcc = c.acc;
    this.delim = schema.delim;
    this.speedScale = schema.speedScale;
  }

  _processLine(line) {
    const trimmed = line.endsWith('\r') ? line.slice(0, -1) : line;
    if (!trimmed) return;
    if (!this.skippedHeader) {
      this.skippedHeader = true;
      return;
    }

    const parts = splitCsvLine(trimmed, this.delim);
    let lat = NaN;
    let lon = NaN;
    if (this.cCombined >= 0) {
      const pair = parseCombinedCoord(parts[this.cCombined], this.combinedPreferLonFirst);
      if (!pair) return;
      lat = pair[0];
      lon = pair[1];
    } else {
      lat = parseFloat(parts[this.cLat]);
      lon = parseFloat(parts[this.cLon]);
    }
    if (Number.isNaN(lat) || Number.isNaN(lon)) return;

    this.totalPoints++;
    if (!isInChinaBBox(lat, lon)) return;

    let ts = NaN;
    if (this.cTime >= 0 && parts[this.cTime]) {
      ts = parseFlexibleTimestamp(parts[this.cTime]);
    } else if (this.cDateOnly >= 0 && this.cTimeOnly >= 0) {
      const combined = `${(parts[this.cDateOnly] || '').trim()} ${(parts[this.cTimeOnly] || '').trim()}`;
      ts = parseFlexibleTimestamp(combined);
    }

    let speed = -1;
    if (this.cSpeed >= 0 && parts[this.cSpeed] !== undefined && parts[this.cSpeed] !== '') {
      const s = parseFloat(parts[this.cSpeed]);
      if (!Number.isNaN(s) && s >= 0) speed = s * this.speedScale;
    }

    let alt = NaN;
    if (this.cAlt >= 0 && parts[this.cAlt] !== undefined && parts[this.cAlt] !== '') {
      const a = parseFloat(parts[this.cAlt]);
      if (!Number.isNaN(a)) alt = a;
    }

    let acc = -1;
    if (this.cAcc >= 0 && parts[this.cAcc] !== undefined && parts[this.cAcc] !== '') {
      const ac = parseFloat(parts[this.cAcc]);
      if (!Number.isNaN(ac) && ac >= 0) acc = ac;
    }

    this.buf.push(ts, lat, lon, speed, alt, acc);
    this.chinaPoints++;
  }

  feed(chunkText) {
    const text = this.carry ? this.carry + chunkText : chunkText;
    let start = 0;
    let nl = text.indexOf('\n', start);
    while (nl >= 0) {
      this._processLine(text.slice(start, nl));
      start = nl + 1;
      nl = text.indexOf('\n', start);
    }
    this.carry = start < text.length ? text.slice(start) : '';
  }

  finish() {
    if (this.carry) {
      this._processLine(this.carry);
      this.carry = '';
    }
    return {
      format: 'csv',
      appHint: this.schema.appHint,
      columnSummary: this.schema.columnSummary,
      totalPoints: this.totalPoints,
      chinaPoints: this.chinaPoints,
    };
  }
}

// --- CST (UTC+8) Visit Segmentation & Per-City Behavioral Metrics ---

const CST_OFFSET_SEC = 8 * 3600;
const DAY_SEC = 86400;

function approxDistMeters(lat1, lon1, lat2, lon2) {
  const dy = (lat2 - lat1) * 111320.0;
  const dx = (lon2 - lon1) * 111320.0 * Math.cos((lat1 + lat2) * 0.5 * DEG2RAD);
  return Math.hypot(dx, dy);
}

// Overlap seconds with CST [23:00, 06:00] night window (stationary intervals only)
function accumulateNightOverlap(t0, t1, nightOverlapMap) {
  if (t1 <= t0) return;
  const c0 = t0 + CST_OFFSET_SEC;
  const c1 = t1 + CST_OFFSET_SEC;
  const day0 = Math.floor(c0 / DAY_SEC) - 1;
  const day1 = Math.floor(c1 / DAY_SEC);
  for (let d = day0; d <= day1; d++) {
    const w0 = d * DAY_SEC + 23 * 3600;
    const w1 = w0 + 7 * 3600;
    const ov = Math.min(c1, w1) - Math.max(c0, w0);
    if (ov > 0) {
      nightOverlapMap.set(d, (nightOverlapMap.get(d) || 0) + ov);
    }
  }
}

function getOrCreateCityMetric(map, code) {
  let m = map.get(code);
  if (!m) {
    m = {
      code,
      groundPoints: 0,
      flightPoints: 0,
      fwssPixels: 0,
      visits: 0,
      slowSecTotal: 0,
      maxVisitSlowSec: 0,
      maxDailySlowSec: 0,
      dailySlowMap: new Map(),
      nightOverlapMap: new Map(),
      daysSet: new Set(),
      firstTs: Infinity,
      lastTs: -Infinity,
    };
    map.set(code, m);
  }
  return m;
}

export function analyzeChinaPoints(pointBuf, spatialIndex, onProgress = null, fwssCityPixels = null) {
  const n = pointBuf.len;
  const hasTimestamps = n > 0 && pointBuf.validTsCount >= Math.max(1, n * 0.5);

  // 1. Filter bad accuracy (> 500m) and sort by timestamp if present
  const indices = new Int32Array(n);
  let validCount = 0;
  let droppedBadAcc = 0;

  for (let i = 0; i < n; i++) {
    if (pointBuf.acc[i] > 500) {
      droppedBadAcc++;
      continue;
    }
    indices[validCount++] = i;
  }

  const sortedIdx = indices.subarray(0, validCount);
  if (hasTimestamps && validCount > 1) {
    let isSorted = true;
    const tsArr = pointBuf.ts;
    for (let k = 1; k < validCount; k++) {
      if (tsArr[sortedIdx[k]] < tsArr[sortedIdx[k - 1]]) {
        isSorted = false;
        break;
      }
    }
    if (!isSorted) {
      sortedIdx.sort((a, b) => {
        const ta = tsArr[a];
        const tb = tsArr[b];
        if (Number.isNaN(ta)) return 1;
        if (Number.isNaN(tb)) return -1;
        return ta - tb;
      });
    }
  }

  // 2. Deduplicate, detect flights, and map every point to a 6-digit city code
  const mappedT = [];
  const mappedCode = [];
  const mappedLat = [];
  const mappedLon = [];
  const mappedSpd = [];

  const metricsMap = new Map();
  let groundMatched = 0;
  let flightMatched = 0;
  let flightPointsTotal = 0;
  let unmatchedGround = 0;

  let prevT = -Infinity;
  let prevLat = 0;
  let prevLon = 0;
  const progressStep = Math.max(5000, Math.floor(validCount / 25));

  for (let k = 0; k < validCount; k++) {
    if (onProgress && k > 0 && k % progressStep === 0) {
      onProgress(k / validCount);
    }
    const i = sortedIdx[k];
    const t = pointBuf.ts[i];
    const lat = pointBuf.lat[i];
    const lon = pointBuf.lon[i];
    const spd = pointBuf.speed[i];
    const alt = pointBuf.alt[i];

    if (
      hasTimestamps &&
      !Number.isNaN(t) &&
      t === prevT &&
      Math.abs(lat - prevLat) < 1e-5 &&
      Math.abs(lon - prevLon) < 1e-5
    ) {
      continue;
    }

    let impliedSpd = -1;
    if (hasTimestamps && !Number.isNaN(t) && prevT > -Infinity) {
      const dt = t - prevT;
      if (dt > 0 && dt <= 600) {
        const dist = approxDistMeters(prevLat, prevLon, lat, lon);
        if (dist > 6000 && dt >= 25) {
          impliedSpd = dist / dt;
        }
      }
    }

    // China-calibrated flight detection:
    // - speed > 105 m/s (~378 km/h, safely above 350 km/h Fuxing HSR!)
    // - altitude > 5600m (safely above Qinghai-Tibet highways & Tanggula Pass 5,231m!)
    // - impliedSpd > 125 m/s (~450 km/h)
    const isFlight = spd > 105.0 || (!Number.isNaN(alt) && alt > 5600.0) || impliedSpd > 125.0;

    prevT = !Number.isNaN(t) ? t : prevT;
    prevLat = lat;
    prevLon = lon;

    if (isFlight) {
      flightPointsTotal++;
      const code = spatialIndex.lookup(lat, lon, false);
      if (code) {
        flightMatched++;
        const m = getOrCreateCityMetric(metricsMap, code);
        m.flightPoints++;
        if (!Number.isNaN(t)) {
          if (t < m.firstTs) m.firstTs = t;
          if (t > m.lastTs) m.lastTs = t;
        }
      }
      continue;
    }

    const code = spatialIndex.lookup(lat, lon, true);
    if (!code) {
      unmatchedGround++;
      continue;
    }
    groundMatched++;

    if (!hasTimestamps || Number.isNaN(t)) {
      const m = getOrCreateCityMetric(metricsMap, code);
      m.groundPoints++;
      continue;
    }

    mappedT.push(t);
    mappedCode.push(code);
    mappedLat.push(lat);
    mappedLon.push(lon);
    mappedSpd.push(spd);
  }

  // 3. Suppress isolated single-point GPS teleport glitches (A -> B (<25s, >45 m/s) -> A)
  const mLen = mappedCode.length;
  const keep = new Uint8Array(mLen);
  keep.fill(1);
  for (let i = 1; i < mLen - 1; i++) {
    if (mappedCode[i] !== mappedCode[i - 1] && mappedCode[i - 1] === mappedCode[i + 1]) {
      const span = mappedT[i + 1] - mappedT[i - 1];
      if (span <= 25) {
        const d1 = approxDistMeters(mappedLat[i - 1], mappedLon[i - 1], mappedLat[i], mappedLon[i]);
        const d2 = approxDistMeters(mappedLat[i], mappedLon[i], mappedLat[i + 1], mappedLon[i + 1]);
        const jumpSpd = Math.min(d1, d2) / Math.max(1, span * 0.5);
        if (jumpSpd > 45) keep[i] = 0;
      }
    }
  }

  // 4. Segment continuous visits per city (with border-bounce smoothing)
  const visits = [];
  for (let i = 0; i < mLen; i++) {
    if (!keep[i]) continue;
    const t = mappedT[i];
    const code = mappedCode[i];
    const lat = mappedLat[i];
    const lon = mappedLon[i];
    const spd = mappedSpd[i];

    let targetVisit = null;
    if (visits.length > 0 && visits[visits.length - 1].code === code) {
      const prev = visits[visits.length - 1];
      const dt = t - prev.lastT;
      const dist = approxDistMeters(prev.lastLat, prev.lastLon, lat, lon);
      if (dt <= 2700 || (dt <= 18 * 3600 && dist <= 1500)) {
        targetVisit = prev;
      }
    } else if (visits.length >= 2 && visits[visits.length - 2].code === code) {
      const prevSame = visits[visits.length - 2];
      const blip = visits[visits.length - 1];
      const blipDur = blip.lastT - blip.startT;
      const dt = t - prevSame.lastT;
      const dist = approxDistMeters(prevSame.lastLat, prevSame.lastLon, lat, lon);
      if (blipDur <= 300 && dt <= 600 && dist <= 1500) {
        targetVisit = prevSame;
      }
    }

    if (targetVisit) {
      const dt = t - targetVisit.lastT;
      const dist = approxDistMeters(targetVisit.lastLat, targetVisit.lastLon, lat, lon);
      if (dt > 0) {
        const impSpd = dist / dt;
        const effSpd = spd >= 0 ? Math.min(spd, impSpd) : impSpd;
        let slowAdd = 0;
        if (dt <= 1800) {
          if (effSpd <= 3.5) slowAdd = dt; // <= 12.6 km/h: walking / sightseeing / dining / resting
        } else {
          // Stationary indoor/sleep gap (already verified dist <= 1500m)
          slowAdd = dt;
        }
        if (slowAdd > 0) {
          targetVisit.slowSec += slowAdd;
          const dayId = Math.floor((targetVisit.lastT + dt * 0.5 + CST_OFFSET_SEC) / DAY_SEC);
          targetVisit.dailySlow.set(dayId, (targetVisit.dailySlow.get(dayId) || 0) + slowAdd);
        }
        // Stationary overnight overlap (prevents sleeper trains passing at 02:00 from counting as nights!)
        if (dist <= 1500 || impSpd <= 2.5) {
          accumulateNightOverlap(targetVisit.lastT, t, targetVisit.nightOverlap);
        }
      }
      targetVisit.lastT = t;
      targetVisit.lastLat = lat;
      targetVisit.lastLon = lon;
      targetVisit.pts++;
    } else {
      visits.push({
        code,
        startT: t,
        lastT: t,
        lastLat: lat,
        lastLon: lon,
        pts: 1,
        slowSec: 0,
        dailySlow: new Map(),
        nightOverlap: new Map(),
      });
    }
  }

  // 5. Aggregate visits into per-city summaries
  for (let i = 0; i < visits.length; i++) {
    const v = visits[i];
    const m = getOrCreateCityMetric(metricsMap, v.code);
    m.groundPoints += v.pts;
    m.visits++;
    m.slowSecTotal += v.slowSec;
    if (v.slowSec > m.maxVisitSlowSec) m.maxVisitSlowSec = v.slowSec;
    if (v.startT < m.firstTs) m.firstTs = v.startT;
    if (v.lastT > m.lastTs) m.lastTs = v.lastT;

    for (const [dayId, sec] of v.dailySlow.entries()) {
      const next = (m.dailySlowMap.get(dayId) || 0) + sec;
      m.dailySlowMap.set(dayId, next);
      if (next > m.maxDailySlowSec) m.maxDailySlowSec = next;
    }

    for (const [nightId, sec] of v.nightOverlap.entries()) {
      m.nightOverlapMap.set(nightId, (m.nightOverlapMap.get(nightId) || 0) + sec);
    }

    const d0 = Math.floor((v.startT + CST_OFFSET_SEC) / DAY_SEC);
    const d1 = Math.floor((v.lastT + CST_OFFSET_SEC) / DAY_SEC);
    for (let d = d0; d <= d1; d++) m.daysSet.add(d);
  }

  // 5.5 Merge Fog of World (.fwss) revealed coverage (no timestamps -> geographic presence only)
  let fwssMatchedCities = 0;
  let fwssTotalPixels = 0;
  if (fwssCityPixels && fwssCityPixels.size > 0) {
    for (const [code, px] of fwssCityPixels.entries()) {
      if (px <= 0) continue;
      const m = getOrCreateCityMetric(metricsMap, code);
      m.fwssPixels += px;
      fwssMatchedCities++;
      fwssTotalPixels += px;
    }
  }

  // 6. Serialize compact plain objects
  const cities = [];
  for (const m of metricsMap.values()) {
    const nightHoursList = [];
    for (const sec of m.nightOverlapMap.values()) {
      if (sec >= 5400) {
        nightHoursList.push(Math.round((sec / 3600) * 100) / 100);
      }
    }
    let activeDays = 0;
    for (const sec of m.dailySlowMap.values()) {
      if (sec >= 1800) activeDays++;
    }
    const spanDays =
      m.firstTs < Infinity && m.lastTs > -Infinity
        ? Math.max(1, Math.round((m.lastTs - m.firstTs) / DAY_SEC) + 1)
        : 0;

    cities.push({
      code: m.code,
      groundPoints: m.groundPoints,
      flightPoints: m.flightPoints,
      fwssPixels: m.fwssPixels,
      visits: m.visits,
      distinctDays: m.daysSet.size,
      activeDays,
      spanDays,
      maxVisitSlowMin: Math.round((m.maxVisitSlowSec / 60) * 10) / 10,
      maxDailySlowMin: Math.round((m.maxDailySlowSec / 60) * 10) / 10,
      totalSlowMin: Math.round((m.slowSecTotal / 60) * 10) / 10,
      nightHoursList,
      firstTs: m.firstTs < Infinity ? m.firstTs : null,
      lastTs: m.lastTs > -Infinity ? m.lastTs : null,
    });
  }

  return {
    hasTimestamps,
    hasGpxCsvData: n > 0,
    hasFwssData: fwssMatchedCities > 0,
    stats: {
      chinaPointsRaw: n,
      droppedBadAcc,
      flightPointsTotal,
      groundMatched,
      flightMatched,
      unmatchedGround,
      fwssMatchedCities,
      fwssTotalPixels,
    },
    cities,
  };
}

// --- China 5-Tier Rule Presets (5 居住 / 4 短居 / 3 游玩 / 2 出差 / 1 路过) ---

export const RULE_PRESETS = {
  standard: {
    ignoreFlights: true,
    livedNights: 120,
    livedDays: 180,
    livedSpanDays: 270,
    shortStayNights: 20,
    shortStayActiveDays: 25,
    nightMinHours: 4.0,
    travelNights: 2,
    travelMinMinutes: 180,
    travelTotalMinutes: 300,
    briefMinMinutes: 30,
  },
  strict: {
    ignoreFlights: true,
    livedNights: 180,
    livedDays: 240,
    livedSpanDays: 330,
    shortStayNights: 30,
    shortStayActiveDays: 35,
    nightMinHours: 5.0,
    travelNights: 2,
    travelMinMinutes: 240,
    travelTotalMinutes: 420,
    briefMinMinutes: 60,
  },
  relaxed: {
    ignoreFlights: true,
    livedNights: 60,
    livedDays: 100,
    livedSpanDays: 180,
    shortStayNights: 10,
    shortStayActiveDays: 14,
    nightMinHours: 3.0,
    travelNights: 1,
    travelMinMinutes: 120,
    travelTotalMinutes: 180,
    briefMinMinutes: 15,
  },
};

export function classifyCities(analysis, customRules = {}) {
  const rules = { ...RULE_PRESETS.standard, ...customRules };
  const results = [];
  const tierCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let totalScore = 0;

  for (let i = 0; i < analysis.cities.length; i++) {
    const m = analysis.cities[i];
    const hasGround = m.groundPoints > 0;
    const hasFwss = (m.fwssPixels || 0) > 0;
    const hasFlight = m.flightPoints > 0;

    if (!hasGround && !hasFwss && (rules.ignoreFlights || !hasFlight)) {
      continue;
    }

    let level = 1;
    let nights = 0;
    let reasonKey = 'passed';

    if (!hasGround) {
      if (hasFwss) {
        // .fwss contains no timestamp/duration data -> strictly Level 1 (路过)
        level = 1;
        reasonKey = 'fwss';
      } else {
        level = 1;
        reasonKey = 'flight';
      }
    } else if (!analysis.hasTimestamps) {
      if (m.groundPoints >= 300) {
        level = 3;
        reasonKey = 'noTimeHigh';
      } else if (m.groundPoints >= 40) {
        level = 2;
        reasonKey = 'noTimeMid';
      } else {
        level = 1;
        reasonKey = 'noTimeLow';
      }
    } else {
      for (let j = 0; j < m.nightHoursList.length; j++) {
        if (m.nightHoursList[j] >= rules.nightMinHours) nights++;
      }

      if (
        nights >= rules.livedNights ||
        (m.distinctDays >= rules.livedDays && m.spanDays >= rules.livedSpanDays)
      ) {
        level = 5; // 居住（住过一年以上）
        reasonKey = 'lived';
      } else if (
        nights >= rules.shortStayNights ||
        m.activeDays >= rules.shortStayActiveDays ||
        (nights >= Math.max(10, Math.round(rules.shortStayNights * 0.7)) && m.spanDays >= 30)
      ) {
        level = 4; // 短居（住过一个月以上）
        reasonKey = 'shortStay';
      } else if (
        nights >= rules.travelNights ||
        m.maxDailySlowMin >= rules.travelMinMinutes ||
        m.maxVisitSlowMin >= rules.travelMinMinutes ||
        m.totalSlowMin >= rules.travelTotalMinutes
      ) {
        level = 3; // 游玩（旅行过）
        reasonKey = 'travel';
      } else if (
        nights >= 1 ||
        m.maxDailySlowMin >= rules.briefMinMinutes ||
        m.maxVisitSlowMin >= rules.briefMinMinutes
      ) {
        level = 2; // 出差（去过但没怎么玩）
        reasonKey = 'brief';
      } else {
        level = 1; // 路过（路过或经停）
        reasonKey = 'passed';
      }
    }

    tierCounts[level]++;
    totalScore += level;
    results.push({
      code: m.code,
      level,
      nights,
      reasonKey,
      distinctDays: m.distinctDays,
      activeDays: m.activeDays,
      spanDays: m.spanDays,
      maxDailySlowMin: m.maxDailySlowMin,
      totalSlowMin: m.totalSlowMin,
      groundPoints: m.groundPoints,
      flightPoints: m.flightPoints,
      fwssPixels: m.fwssPixels || 0,
      visits: m.visits,
    });
  }

  results.sort((a, b) => {
    if (b.level !== a.level) return b.level - a.level;
    if (b.nights !== a.nights) return b.nights - a.nights;
    if (b.totalSlowMin !== a.totalSlowMin) return b.totalSlowMin - a.totalSlowMin;
    if (b.groundPoints !== a.groundPoints) return b.groundPoints - a.groundPoints;
    return b.fwssPixels - a.fwssPixels;
  });

  return {
    items: results,
    tierCounts,
    totalCount: results.length,
    totalScore,
  };
}
