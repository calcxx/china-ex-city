// GPX / CSV / FWSS 足迹自动导入界面（100% 本地 Web Worker 解析）
import { LEVELS } from './levels.js';
import { allLevels, replaceAll, viewing } from './store.js';
import { units, unitByCode, provinceByCode, loadFine } from './map.js';
import { RULE_PRESETS, classifyCities } from './footprint-core.js';
import { toast } from './toast.js';
import { $ } from './dom.js';

const SHORT_LABELS = { 5: '居', 4: '短', 3: '游', 2: '差', 1: '路', 0: '略' };
const LEVEL_COLORS = Object.fromEntries(LEVELS.map((l) => [l.value, l.color]));
const LEVEL_NAMES = Object.fromEntries(LEVELS.map((l) => [l.value, l.name]));

const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatDuration = (min) => {
  if (!min || min < 1) return '<1 分钟';
  if (min < 60) return `${Math.round(min)} 分钟`;
  const h = min / 60;
  return h >= 10 ? `${Math.round(h)} 小时` : `${h.toFixed(1)} 小时`;
};

const formatReason = (item) => {
  switch (item.reasonKey) {
    case 'lived':
      return item.nights > 0
        ? `过夜 ${item.nights} 晚 · 到访 ${item.distinctDays} 天（跨 ${item.spanDays} 天）`
        : `到访 ${item.distinctDays} 天（跨 ${item.spanDays} 天）`;
    case 'shortStay':
      return item.nights > 0
        ? `过夜 ${item.nights} 晚 · 活跃 ${item.activeDays} 天`
        : `活跃停留 ${item.activeDays} 天`;
    case 'travel':
      return item.nights > 0
        ? `过夜 ${item.nights} 晚 · 单日慢速 ${formatDuration(item.maxDailySlowMin)}`
        : `单日慢速 ${formatDuration(item.maxDailySlowMin)} · 累计 ${formatDuration(item.totalSlowMin)}`;
    case 'brief':
      return item.nights > 0
        ? `过夜 ${item.nights} 晚（短暂停留）`
        : `慢速停留 ${formatDuration(item.maxDailySlowMin)}`;
    case 'fwss':
      return `FWSS 迷雾覆盖（约 ${item.fwssPixels.toLocaleString()} 像素，无时间信息）`;
    case 'flight':
      return `仅航线飞越（${item.flightPoints} 点）`;
    case 'noTimeHigh':
    case 'noTimeMid':
    case 'noTimeLow':
      return `无时间戳 · 匹配 ${item.groundPoints.toLocaleString()} 个坐标点`;
    default:
      return item.maxDailySlowMin >= 1
        ? `途径经停 · 慢速 ${formatDuration(item.maxDailySlowMin)}（${item.groundPoints} 点）`
        : `高速路过（${item.groundPoints} 点）`;
  }
};

const errorMessage = (code) => {
  const map = {
    CSV_EMPTY: 'CSV 文件为空，未找到有效数据。',
    CSV_NO_COORDS: '未能从 CSV 中识别到经纬度列，请检查文件是否包含坐标信息。',
    FWSS_INVALID_ZIP: '无法读取 .fwss 压缩包，文件可能已损坏或格式不受支持。',
    FWSS_NO_TILES: '压缩包内未找到有效的世界迷雾瓦片数据。',
    FWSS_NO_DECOMPRESSION_STREAM: '当前浏览器不支持原生解压（DecompressionStream），请升级浏览器后重试。',
    INDEX_NOT_READY: '地图边界索引尚未就绪，请稍后再试。',
    NO_FILES: '请先选择至少一个轨迹文件。',
  };
  return map[code] || `解析失败：${code}`;
};

export function initFootprintUI() {
  if (viewing) return; // 查看模式下禁用导入

  const dialog = $('#footprint-dialog');
  if (!dialog) return;

  const openTopBtn = $('#footprint-open');
  const openPanelBtn = $('#footprint-open-panel');
  const closeBtn = $('#fp-close');
  const cancelBtn = $('#fp-cancel');
  const dropzone = $('#fp-dropzone');
  const fileInput = $('#fp-file-input');
  const progressBox = $('#fp-progress');
  const progressBar = $('#fp-progress-bar');
  const progressText = $('#fp-progress-text');
  const errorBox = $('#fp-error');
  const resultsBox = $('#fp-results');
  const fileSummaryEl = $('#fp-file-summary');
  const fwssNoticeEl = $('#fp-fwss-notice');
  const filterBar = $('#fp-filter-bar');
  const searchInput = $('#fp-search');
  const listEl = $('#fp-list');
  const applyBtn = $('#fp-apply');
  const resetBtn = $('#fp-reset');
  const ignoreFlightsCb = $('#fp-ignore-flights');
  const presetBtns = [...dialog.querySelectorAll('[data-fp-preset]')];
  const mergeRadios = [...dialog.querySelectorAll('input[name="fp-merge"]')];

  const threshInputs = {
    livedNights: $('#fp-th-lived'),
    shortStayNights: $('#fp-th-short'),
    nightMinHours: $('#fp-th-night-h'),
    travelMinMinutes: $('#fp-th-travel'),
    briefMinMinutes: $('#fp-th-brief'),
  };

  let worker = null;
  let workerReadyPromise = null;
  let fullFontPromise = null;
  const loadFullFont = () => (fullFontPromise ??= import('./fonts/name.css').catch(() => {}));
  let busy = false;
  let currentAnalysis = null;
  let currentFileReports = [];
  let currentTiming = null;
  let currentClassified = null;
  let activePreset = 'standard';
  let customRules = { ...RULE_PRESETS.standard };
  let overrides = new Map(); // code -> level (0..5)
  let activeFilter = 'all'; // 'all' | '5'..'1'
  let searchQuery = '';

  const ensureWorker = () => {
    if (workerReadyPromise) return workerReadyPromise;
    workerReadyPromise = (async () => {
      let unitPaths;
      try {
        const fine = await loadFine();
        unitPaths = fine.units;
      } catch {
        unitPaths = Object.fromEntries(units.map((u) => [u.code, u.d]));
      }
      worker = new Worker(new URL('./footprint-worker.js', import.meta.url), { type: 'module' });
      return new Promise((resolve, reject) => {
        const onInit = (ev) => {
          const msg = ev.data;
          if (msg?.type === 'ready') {
            worker.removeEventListener('message', onInit);
            resolve();
          } else if (msg?.type === 'error') {
            worker.removeEventListener('message', onInit);
            reject(new Error(msg.code || 'WORKER_INIT_FAILED'));
          }
        };
        worker.addEventListener('message', onInit);
        worker.addEventListener('error', (e) => reject(new Error(e.message || 'WORKER_ERROR')));
        worker.postMessage({ type: 'init', unitPaths });
      });
    })();
    return workerReadyPromise;
  };

  const syncThresholdInputs = () => {
    ignoreFlightsCb.checked = Boolean(customRules.ignoreFlights);
    threshInputs.livedNights.value = customRules.livedNights;
    threshInputs.shortStayNights.value = customRules.shortStayNights;
    threshInputs.nightMinHours.value = customRules.nightMinHours;
    threshInputs.travelMinMinutes.value = customRules.travelMinMinutes;
    threshInputs.briefMinMinutes.value = customRules.briefMinMinutes;
    for (const btn of presetBtns) {
      const isAct = btn.dataset.fpPreset === activePreset;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-pressed', String(isAct));
    }
  };

  const getEffectiveLevel = (item) => (overrides.has(item.code) ? overrides.get(item.code) : item.level);

  const computeEffectiveSummary = () => {
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let totalCount = 0;
    let totalScore = 0;
    if (!currentClassified) return { counts, totalCount, totalScore };
    for (const item of currentClassified.items) {
      const lv = getEffectiveLevel(item);
      if (lv >= 1 && lv <= 5) {
        counts[lv]++;
        totalCount++;
        totalScore += lv;
      }
    }
    return { counts, totalCount, totalScore };
  };

  const renderFilterAndApply = () => {
    const { counts, totalCount, totalScore } = computeEffectiveSummary();
    const allCount = currentClassified ? currentClassified.items.length : 0;

    const chips = [
      `<button type="button" class="fp-chip${activeFilter === 'all' ? ' active' : ''}" data-filter="all">全部 <b>${allCount}</b></button>`,
      ...[5, 4, 3, 2, 1].map(
        (lv) =>
          `<button type="button" class="fp-chip${activeFilter === String(lv) ? ' active' : ''}" data-filter="${lv}" style="--c:${LEVEL_COLORS[lv]}"><i></i>${LEVEL_NAMES[lv]} <b>${counts[lv]}</b></button>`
      ),
    ];
    filterBar.innerHTML = chips.join('');

    applyBtn.disabled = totalCount === 0;
    applyBtn.textContent =
      totalCount > 0 ? `应用到地图（${totalCount} 城 · ${totalScore} 分）` : '无可应用城市';
  };

  const renderList = () => {
    if (!currentClassified) return;
    const q = searchQuery.trim().toLowerCase();
    const filtered = currentClassified.items.filter((item) => {
      const lv = getEffectiveLevel(item);
      if (activeFilter !== 'all' && lv !== Number(activeFilter)) return false;
      if (!q) return true;
      const u = unitByCode.get(item.code);
      if (!u) return false;
      const p = provinceByCode.get(u.province);
      return (
        u.name.toLowerCase().includes(q) ||
        u.short.toLowerCase().includes(q) ||
        (u.py && u.py.includes(q)) ||
        (u.pi && u.pi.includes(q)) ||
        (p && p.name.toLowerCase().includes(q))
      );
    });

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="fp-empty">当前筛选条件下没有匹配的城市</div>';
      return;
    }

    const html = filtered
      .map((item) => {
        const u = unitByCode.get(item.code);
        const p = u ? provinceByCode.get(u.province) : null;
        const cityName = u ? u.name : item.code;
        const provName = p && !p.single ? p.short : '';
        const lv = getEffectiveLevel(item);
        const isOverridden = overrides.has(item.code);
        const btns = [5, 4, 3, 2, 1, 0]
          .map(
            (v) =>
              `<button type="button" class="fp-lv-btn${lv === v ? ' active' : ''}" data-code="${item.code}" data-lv="${v}" style="--c:${LEVEL_COLORS[v]}" title="${LEVEL_NAMES[v]}">${SHORT_LABELS[v]}</button>`
          )
          .join('');
        return `<div class="fp-row${lv === 0 ? ' skipped' : ''}">
          <div class="fp-row-info">
            <div class="fp-row-title"><b>${escapeHtml(cityName)}</b>${provName ? `<span class="fp-prov">${escapeHtml(provName)}</span>` : ''}${isOverridden ? '<span class="fp-edited">已手动调整</span>' : ''}</div>
            <div class="fp-row-reason">${escapeHtml(formatReason(item))}</div>
          </div>
          <div class="fp-row-btns" role="group" aria-label="${escapeHtml(cityName)}等级">${btns}</div>
        </div>`;
      })
      .join('');
    listEl.innerHTML = html;
  };

  const reclassifyAndRender = () => {
    if (!currentAnalysis) return;
    currentClassified = classifyCities(currentAnalysis, customRules);
    renderFilterAndApply();
    renderList();
  };

  const renderFileSummary = () => {
    const parts = currentFileReports.map((rep) => {
      const sizeMB = (rep.fileSize / (1024 * 1024)).toFixed(rep.fileSize >= 1024 * 1024 ? 1 : 2);
      if (rep.format === 'fwss') {
        return `<div class="fp-file-pill"><b>${escapeHtml(rep.fileName)}</b><span>FWSS · ${sizeMB} MB · 中国区 ${rep.chinaTiles} 瓦片 · 命中 ${rep.matchedCities} 城</span></div>`;
      }
      const cols = rep.columnSummary
        ? ` · 识别列：${rep.columnSummary.combined || `${rep.columnSummary.lat}/${rep.columnSummary.lon}`}${rep.columnSummary.time ? ` + ${rep.columnSummary.time}` : ''}`
        : '';
      return `<div class="fp-file-pill"><b>${escapeHtml(rep.fileName)}</b><span>${rep.format.toUpperCase()} · ${sizeMB} MB · 总 ${rep.totalPoints.toLocaleString()} 点（中国区 ${rep.chinaPoints.toLocaleString()} 点）${escapeHtml(cols)}</span></div>`;
    });

    if (currentTiming && currentAnalysis) {
      const st = currentAnalysis.stats;
      const flightInfo =
        st.flightPointsTotal > 0 ? ` · 过滤航线 ${st.flightPointsTotal.toLocaleString()} 点` : '';
      parts.push(
        `<div class="fp-perf-line">本地解析耗时 ${(currentTiming.totalMs / 1000).toFixed(2)} 秒${flightInfo}</div>`
      );
    }
    fileSummaryEl.innerHTML = parts.join('');
    fwssNoticeEl.hidden = !currentAnalysis?.hasFwssData;
  };

  const showError = (msg) => {
    errorBox.textContent = msg;
    errorBox.hidden = false;
  };

  const clearError = () => {
    errorBox.textContent = '';
    errorBox.hidden = true;
  };

  const resetToUpload = () => {
    currentAnalysis = null;
    currentClassified = null;
    currentFileReports = [];
    currentTiming = null;
    overrides.clear();
    activeFilter = 'all';
    searchQuery = '';
    searchInput.value = '';
    clearError();
    progressBox.hidden = true;
    resultsBox.hidden = true;
    dropzone.hidden = false;
    resetBtn.hidden = true;
    applyBtn.disabled = true;
    applyBtn.textContent = '应用到地图';
  };

  const handleFiles = async (fileList) => {
    const files = [...(fileList || [])].filter(Boolean);
    if (!files.length || busy) return;

    busy = true;
    clearError();
    dropzone.hidden = true;
    resultsBox.hidden = true;
    resetBtn.hidden = true;
    applyBtn.disabled = true;
    progressBox.hidden = false;
    progressBar.style.width = '4%';
    progressText.textContent = '正在准备全国 391 城精细边界索引…';

    try {
      await ensureWorker();
    } catch (err) {
      busy = false;
      progressBox.hidden = true;
      dropzone.hidden = false;
      showError(errorMessage(err.message));
      return;
    }

    const onMessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'progress') {
        const pct = Math.max(4, Math.min(99, Math.round((msg.ratio || 0) * 100)));
        progressBar.style.width = `${pct}%`;
        if (msg.stage === 'parse') {
          progressText.textContent = `正在解析 (${msg.fileIndex + 1}/${msg.totalFiles}) ${msg.fileName}… ${pct}%`;
        } else {
          progressText.textContent = `正在进行城市空间匹配与停留分析… ${pct}%`;
        }
      } else if (msg.type === 'result') {
        worker.removeEventListener('message', onMessage);
        busy = false;
        progressBar.style.width = '100%';
        progressBox.hidden = true;

        currentAnalysis = msg.analysis;
        currentFileReports = msg.fileReports || [];
        currentTiming = msg.timing || null;
        overrides.clear();
        activeFilter = 'all';
        searchQuery = '';
        searchInput.value = '';

        renderFileSummary();
        reclassifyAndRender();

        resultsBox.hidden = false;
        resetBtn.hidden = false;

        if (!currentClassified.items.length) {
          showError('文件中未匹配到中国境内城市轨迹点，请确认文件包含中国区域的坐标数据。');
        }
      } else if (msg.type === 'error') {
        worker.removeEventListener('message', onMessage);
        busy = false;
        progressBox.hidden = true;
        dropzone.hidden = false;
        showError(errorMessage(msg.code));
      }
    };

    worker.addEventListener('message', onMessage);
    worker.postMessage({ type: 'parse', files });
  };

  // --- Event Listeners ---
  const openDialog = () => {
    loadFullFont();
    syncThresholdInputs();
    if (!currentAnalysis) resetToUpload();
    dialog.showModal();
  };

  openTopBtn?.addEventListener('click', openDialog);
  openPanelBtn?.addEventListener('click', openDialog);
  closeBtn.addEventListener('click', () => dialog.close());
  cancelBtn.addEventListener('click', () => dialog.close());
  resetBtn.addEventListener('click', () => {
    if (busy) return;
    resetToUpload();
  });

  dropzone.addEventListener('click', () => {
    if (!busy) fileInput.click();
  });
  dropzone.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && !busy) {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
  });

  fileInput.addEventListener('change', () => {
    const files = fileInput.files;
    if (files && files.length) handleFiles(files);
    fileInput.value = '';
  });

  for (const btn of presetBtns) {
    btn.addEventListener('click', () => {
      const key = btn.dataset.fpPreset;
      if (!RULE_PRESETS[key]) return;
      activePreset = key;
      customRules = { ...RULE_PRESETS[key], ignoreFlights: ignoreFlightsCb.checked };
      syncThresholdInputs();
      reclassifyAndRender();
    });
  }

  ignoreFlightsCb.addEventListener('change', () => {
    customRules.ignoreFlights = ignoreFlightsCb.checked;
    reclassifyAndRender();
  });

  for (const [key, input] of Object.entries(threshInputs)) {
    input.addEventListener('change', () => {
      const val = parseFloat(input.value);
      if (Number.isNaN(val) || val < 0) return;
      customRules[key] = val;
      activePreset = 'custom';
      syncThresholdInputs();
      reclassifyAndRender();
    });
  }

  filterBar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-filter]');
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    renderFilterAndApply();
    renderList();
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderList();
  });

  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button.fp-lv-btn');
    if (!btn) return;
    const code = btn.dataset.code;
    const lv = Number(btn.dataset.lv);
    const orig = currentClassified?.items.find((x) => x.code === code);
    if (!orig) return;
    if (lv === orig.level) overrides.delete(code);
    else overrides.set(code, lv);
    renderFilterAndApply();
    renderList();
  });

  applyBtn.addEventListener('click', () => {
    if (!currentClassified) return;
    const mode = mergeRadios.find((r) => r.checked)?.value || 'merge';
    const current = allLevels();
    const next = mode === 'replace' ? {} : { ...current };
    let applied = 0;

    for (const item of currentClassified.items) {
      const lv = getEffectiveLevel(item);
      if (lv < 1 || lv > 5) continue;
      if (mode === 'replace') {
        next[item.code] = lv;
        applied++;
      } else if (mode === 'fill') {
        if (!next[item.code]) {
          next[item.code] = lv;
          applied++;
        }
      } else {
        // 智能合并：同一城市取较高等级
        const prev = next[item.code] ?? 0;
        if (lv > prev) {
          next[item.code] = lv;
          applied++;
        }
      }
    }

    replaceAll(next);
    dialog.close();
    const totalAfter = Object.keys(next).length;
    toast(`足迹导入完成：更新 ${applied} 城，当前共点亮 ${totalAfter} 座城市`, 4000);
  });

  syncThresholdInputs();
  // 空闲时预载完整版得意黑分块表（只注册 @font-face，浏览器按需下载实际缺字分块）
  if ('requestIdleCallback' in window) requestIdleCallback(() => loadFullFont(), { timeout: 2500 });
  else setTimeout(() => loadFullFont(), 800);
}
