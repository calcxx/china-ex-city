// Dedicated Web Worker for high-performance client-side GPX / CSV / FWSS parsing & spatial indexing.
// Zero file data ever leaves the user's browser.
import {
  ChinaSpatialIndex,
  ChinaPointBuffer,
  GpxStreamParser,
  CsvStreamParser,
  detectCsvSchema,
  analyzeChinaPoints,
} from './footprint-core.js';
import { parseFwssArchive, isZipBuffer } from './fwss-parser.js';

let spatialIndex = null;
const CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB streaming chunks

function detectEncoding(sampleBytes) {
  if (sampleBytes.length >= 3 && sampleBytes[0] === 0xef && sampleBytes[1] === 0xbb && sampleBytes[2] === 0xbf) {
    return 'utf-8';
  }
  if (sampleBytes.length >= 2 && sampleBytes[0] === 0xff && sampleBytes[1] === 0xfe) {
    return 'utf-16le';
  }
  if (sampleBytes.length >= 2 && sampleBytes[0] === 0xfe && sampleBytes[1] === 0xff) {
    return 'utf-16be';
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sampleBytes);
    return 'utf-8';
  } catch {
    for (const enc of ['gb18030', 'shift_jis', 'utf-8']) {
      try {
        new TextDecoder(enc, { fatal: true }).decode(sampleBytes);
        return enc;
      } catch {
        // try next
      }
    }
    return 'utf-8';
  }
}

async function parseSingleFile(file, pointBuf, fwssCityPixels, fileIdx, totalFiles, onProgress) {
  const headSlice = await file.slice(0, Math.min(file.size, 65536)).arrayBuffer();
  const headBytes = new Uint8Array(headSlice);
  const lowerName = (file.name || '').toLowerCase();

  // Detect Fog of World .fwss (or zipped Sync archive)
  const isFwss =
    lowerName.endsWith('.fwss') ||
    (lowerName.endsWith('.zip') && isZipBuffer(headBytes)) ||
    isZipBuffer(headBytes);

  if (isFwss) {
    const fullBuf = await file.arrayBuffer();
    const res = await parseFwssArchive(fullBuf, spatialIndex, (frac) => {
      onProgress((fileIdx + frac) / totalFiles);
    });
    for (const [code, px] of res.cityPixels.entries()) {
      fwssCityPixels.set(code, (fwssCityPixels.get(code) || 0) + px);
    }
    return {
      fileName: file.name,
      fileSize: file.size,
      format: 'fwss',
      appHint: 'FWSS',
      totalTiles: res.totalTiles,
      chinaTiles: res.chinaTiles,
      chinaPixels: res.chinaPixels,
      matchedCities: res.cityPixels.size,
      totalPoints: res.chinaPixels,
      chinaPoints: res.chinaPixels,
    };
  }

  const encoding = detectEncoding(headBytes);
  const sampleText = new TextDecoder(encoding).decode(headBytes);
  const trimmedSample = sampleText.trimStart();

  const isGpx =
    lowerName.endsWith('.gpx') ||
    lowerName.endsWith('.xml') ||
    trimmedSample.startsWith('<?xml') ||
    trimmedSample.indexOf('<gpx') >= 0 ||
    trimmedSample.indexOf('<trkpt') >= 0;

  let parser;
  if (isGpx) {
    parser = new GpxStreamParser(pointBuf);
  } else {
    const schema = detectCsvSchema(sampleText);
    parser = new CsvStreamParser(pointBuf, schema);
  }

  const decoder = new TextDecoder(encoding);
  const totalSize = Math.max(1, file.size);
  let offset = 0;

  while (offset < file.size) {
    const end = Math.min(file.size, offset + CHUNK_BYTES);
    const buf = await file.slice(offset, end).arrayBuffer();
    const isLast = end >= file.size;
    const text = decoder.decode(buf, { stream: !isLast });
    parser.feed(text);
    offset = end;
    onProgress((fileIdx + offset / totalSize) / totalFiles);
  }

  const info = parser.finish();
  return {
    fileName: file.name,
    fileSize: file.size,
    encoding,
    ...info,
  };
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg) return;

  try {
    if (msg.type === 'init') {
      const t0 = performance.now();
      spatialIndex = new ChinaSpatialIndex(msg.unitPaths);
      self.postMessage({
        type: 'ready',
        initMs: Math.round(performance.now() - t0),
        cityCount: spatialIndex.polys.length,
      });
      return;
    }

    if (msg.type === 'parse') {
      if (!spatialIndex) throw new Error('INDEX_NOT_READY');
      const files = msg.files || [];
      if (files.length === 0) throw new Error('NO_FILES');

      const tStart = performance.now();
      const pointBuf = new ChinaPointBuffer(32768);
      const fwssCityPixels = new Map();
      const fileReports = [];

      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        self.postMessage({
          type: 'progress',
          stage: 'parse',
          fileName: f.name,
          fileIndex: i,
          totalFiles: files.length,
          ratio: (i / files.length) * 0.65,
        });

        const rep = await parseSingleFile(f, pointBuf, fwssCityPixels, i, files.length, (frac) => {
          self.postMessage({
            type: 'progress',
            stage: 'parse',
            fileName: f.name,
            fileIndex: i,
            totalFiles: files.length,
            ratio: frac * 0.65,
          });
        });
        fileReports.push(rep);
      }

      const tParsed = performance.now();
      self.postMessage({
        type: 'progress',
        stage: 'analyze',
        ratio: 0.68,
      });

      const analysis = analyzeChinaPoints(
        pointBuf,
        spatialIndex,
        (frac) => {
          self.postMessage({
            type: 'progress',
            stage: 'analyze',
            ratio: 0.68 + frac * 0.31,
          });
        },
        fwssCityPixels
      );

      const tDone = performance.now();
      self.postMessage({
        type: 'result',
        analysis,
        fileReports,
        timing: {
          parseMs: Math.round(tParsed - tStart),
          analyzeMs: Math.round(tDone - tParsed),
          totalMs: Math.round(tDone - tStart),
        },
      });
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      code: err && err.message ? err.message : 'UNKNOWN_ERROR',
    });
  }
};
