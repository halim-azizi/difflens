import './styles.css';
import {
  DEFAULT_DIFF_OPTIONS,
  DiffOptions,
  DiffResult,
  InlineToken,
  computeDiff,
  exportDiffHtmlReport,
} from './diff-engine';
import { DIFF_SAMPLES } from './samples';

type ViewMode = 'split' | 'unified';

interface AppState {
  theme: 'dark' | 'light';
  viewMode: ViewMode;
  inputsCollapsed: boolean;
  leftName: string;
  rightName: string;
  leftText: string;
  rightText: string;
  options: DiffOptions;
  activeHunk: number;
  toast: string | null;
}

const THEME_KEY = 'difflens.theme.v1';

function loadTheme(): 'dark' | 'light' {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    // ignore
  }
  return 'dark';
}

const initialSample = DIFF_SAMPLES[0];
const state: AppState = {
  theme: loadTheme(),
  viewMode: 'split',
  inputsCollapsed: false,
  leftName: initialSample.leftName,
  rightName: initialSample.rightName,
  leftText: initialSample.left,
  rightText: initialSample.right,
  options: { ...DEFAULT_DIFF_OPTIONS },
  activeHunk: 0,
  toast: null,
};

let latestResult: DiffResult | null = null;
let toastTimer: number | null = null;

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg: string): void {
  state.toast = msg;
  const existing = document.getElementById('dl-toast-el');
  if (existing) {
    existing.textContent = msg;
  } else {
    const el = document.createElement('div');
    el.id = 'dl-toast-el';
    el.className = 'dl-toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
  }
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = null;
    document.getElementById('dl-toast-el')?.remove();
  }, 2400);
}

function renderTokens(tokens: InlineToken[] | undefined, fallbackText: string): string {
  if (!tokens || tokens.length === 0) {
    return esc(fallbackText) || '&nbsp;';
  }
  const html = tokens
    .map((t) => {
      if (t.kind === 'removed') return `<mark class="tok-rem">${esc(t.text)}</mark>`;
      if (t.kind === 'added') return `<mark class="tok-add">${esc(t.text)}</mark>`;
      return esc(t.text);
    })
    .join('');
  return html || '&nbsp;';
}

function renderDiffOutputHtml(res: DiffResult): string {
  if (res.stats.isIdentical) {
    return `<div class="dl-identical-banner" data-testid="identical-banner">✓ Both inputs are 100% identical (${res.stats.unchanged} lines compared).</div>`;
  }

  if (state.viewMode === 'split') {
    const rows = res.splitRows
      .map((row) => {
        if (row.kind === 'collapsed') {
          return `<tr class="dl-collapsed-row"><td colspan="4">··· ${row.collapsedCount ?? 0} unchanged lines collapsed ···</td></tr>`;
        }
        const hunkAttr =
          row.hunkIndex !== undefined ? ` data-hunk="${row.hunkIndex}"` : '';
        const activeCls =
          row.hunkIndex !== undefined && row.hunkIndex === state.activeHunk
            ? ' class="active-hunk"'
            : '';

        const leftCellCls =
          row.kind === 'removed' || row.kind === 'modified'
            ? 'cell-rem'
            : row.kind === 'added'
              ? 'cell-empty'
              : '';
        const leftLnCls =
          row.kind === 'removed' || row.kind === 'modified' ? 'ln-rem' : '';
        const rightCellCls =
          row.kind === 'added' || row.kind === 'modified'
            ? 'cell-add'
            : row.kind === 'removed'
              ? 'cell-empty'
              : '';
        const rightLnCls =
          row.kind === 'added' || row.kind === 'modified' ? 'ln-add' : '';

        return `<tr${hunkAttr}${activeCls}>
          <td class="dl-ln ${leftLnCls}">${row.leftLineNo ?? ''}</td>
          <td class="dl-code ${leftCellCls}">${row.kind === 'added' ? '&nbsp;' : renderTokens(row.leftTokens, row.leftText)}</td>
          <td class="dl-ln dl-split-divider ${rightLnCls}">${row.rightLineNo ?? ''}</td>
          <td class="dl-code ${rightCellCls}">${row.kind === 'removed' ? '&nbsp;' : renderTokens(row.rightTokens, row.rightText)}</td>
        </tr>`;
      })
      .join('');

    return `<table class="dl-table" data-testid="diff-split-table"><tbody>${rows}</tbody></table>`;
  }

  const rows = res.unifiedRows
    .map((row) => {
      if (row.kind === 'collapsed') {
        return `<tr class="dl-collapsed-row"><td colspan="4">··· ${row.collapsedCount ?? 0} unchanged lines collapsed ···</td></tr>`;
      }
      const hunkAttr =
        row.hunkIndex !== undefined ? ` data-hunk="${row.hunkIndex}"` : '';
      const activeCls =
        row.hunkIndex !== undefined && row.hunkIndex === state.activeHunk
          ? ' class="active-hunk"'
          : '';
      const cls = row.kind === 'added' ? 'cell-add' : row.kind === 'removed' ? 'cell-rem' : '';
      const lnCls = row.kind === 'added' ? 'ln-add' : row.kind === 'removed' ? 'ln-rem' : '';
      const sign = row.kind === 'added' ? '+' : row.kind === 'removed' ? '-' : ' ';
      return `<tr${hunkAttr}${activeCls}>
        <td class="dl-ln ${lnCls}">${row.leftLineNo ?? ''}</td>
        <td class="dl-ln ${lnCls}">${row.rightLineNo ?? ''}</td>
        <td class="dl-sign ${cls}">${sign}</td>
        <td class="dl-code ${cls}">${renderTokens(row.tokens, row.text)}</td>
      </tr>`;
    })
    .join('');

  return `<table class="dl-table" data-testid="diff-unified-table"><tbody>${rows}</tbody></table>`;
}

function updateDiffRegionOnly(): void {
  const res = computeDiff(
    state.leftText,
    state.rightText,
    state.options,
    state.leftName || 'original.txt',
    state.rightName || 'modified.txt',
  );
  latestResult = res;
  if (state.activeHunk >= res.stats.hunkCount) {
    state.activeHunk = 0;
  }

  const statsEl = document.getElementById('dl-stats-pills');
  const hunkEl = document.getElementById('dl-hunk-label');
  const jsonErrEl = document.getElementById('dl-json-err');
  const diffWrap = document.getElementById('dl-diff-wrap');
  const prevBtn = document.getElementById('dl-prev-hunk') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('dl-next-hunk') as HTMLButtonElement | null;

  if (statsEl) {
    statsEl.innerHTML = `
      <span class="dl-pill dl-pill--add" data-testid="stat-add">+${res.stats.additions} added</span>
      <span class="dl-pill dl-pill--rem" data-testid="stat-rem">-${res.stats.deletions} removed</span>
      <span class="dl-pill dl-pill--mod" data-testid="stat-mod">~${res.stats.modified} modified</span>
      <span class="dl-pill dl-pill--eq">${res.stats.unchanged} unchanged</span>
    `;
  }

  if (hunkEl) {
    hunkEl.textContent =
      res.stats.hunkCount > 0 ? `Change ${state.activeHunk + 1} / ${res.stats.hunkCount}` : '0 changes';
  }
  if (prevBtn) prevBtn.disabled = res.stats.hunkCount === 0;
  if (nextBtn) nextBtn.disabled = res.stats.hunkCount === 0;

  if (jsonErrEl) {
    if (res.jsonError) {
      jsonErrEl.style.display = 'block';
      jsonErrEl.textContent = `JSON Smart Mode fallback (showing raw line diff): ${res.jsonError}`;
    } else {
      jsonErrEl.style.display = 'none';
      jsonErrEl.textContent = '';
    }
  }

  if (diffWrap) {
    diffWrap.innerHTML = renderDiffOutputHtml(res);
  }
}

function downloadText(content: string, fileName: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function jumpToHunk(delta: number): void {
  if (!latestResult || latestResult.stats.hunkCount === 0) return;
  const total = latestResult.stats.hunkCount;
  state.activeHunk = (state.activeHunk + delta + total) % total;
  updateDiffRegionOnly();
  const row = document.querySelector(`[data-hunk="${state.activeHunk}"]`);
  row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderApp(): void {
  document.documentElement.setAttribute('data-theme', state.theme);
  const root = document.getElementById('app');
  if (!root) return;

  root.innerHTML = `
    <header class="dl-header">
      <div class="dl-header-inner">
        <a href="#top" class="dl-brand">
          <div class="dl-logo" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <rect x="3" y="4" width="7.5" height="16" rx="1.8"/>
              <rect x="13.5" y="4" width="7.5" height="16" rx="1.8"/>
              <path d="M5.5 9.5h2.5M5.5 14h2.5M16 9.5h2.5M16 14h2.5"/>
            </svg>
          </div>
          <div>
            <span class="dl-brand-title">DiffLens</span>
            <span class="dl-brand-sub">Private Text, Code &amp; JSON Diff Checker</span>
          </div>
        </a>

        <div class="dl-header-actions">
          <div class="dl-sample-strip">
            <span style="font-size:12px;color:var(--text-muted);font-weight:600;">Samples:</span>
            ${DIFF_SAMPLES.map(
              (s) =>
                `<button type="button" class="dl-btn dl-btn--sm" data-load-sample="${s.id}">${esc(s.label)}</button>`,
            ).join('')}
          </div>
          <button type="button" class="dl-btn dl-btn--icon" id="dl-theme-btn" aria-label="Toggle color theme" title="Toggle Dark/Light Theme">
            ${state.theme === 'dark' ? '☀' : '☾'}
          </button>
          <a href="https://halim-azizi.github.io/#my-apps" class="dl-btn dl-btn--sm">← Portfolio</a>
        </div>
      </div>
    </header>

    <main class="dl-main">
      <div class="dl-privacy-bar">
        <div><strong>100% Local Diffing:</strong> Safe for confidential code, API payloads, and <code>.env</code> secrets — nothing ever leaves your browser.</div>
        <div class="dl-header-actions">
          <button type="button" class="dl-btn dl-btn--sm" id="dl-toggle-inputs-btn">
            ${state.inputsCollapsed ? 'Show Input Editors' : 'Focus Diff View'}
          </button>
          <button type="button" class="dl-btn dl-btn--sm" id="dl-swap-btn" data-testid="swap-btn">⇄ Swap</button>
          <button type="button" class="dl-btn dl-btn--sm" id="dl-clear-btn">Clear</button>
        </div>
      </div>

      ${
        state.inputsCollapsed
          ? ''
          : `
        <section class="dl-inputs-grid" aria-label="Original and modified inputs">
          <div class="dl-pane-card" id="dl-drop-left">
            <div class="dl-pane-head">
              <input type="text" class="dl-pane-name" id="dl-left-name" aria-label="Original filename" value="${esc(state.leftName)}" />
              <button type="button" class="dl-btn dl-btn--sm" id="dl-upload-left-btn">Open File</button>
              <input type="file" id="dl-left-file" class="sr-only" />
            </div>
            <textarea class="dl-editor-area" id="dl-left-input" data-testid="left-input" spellcheck="false" placeholder="Paste or drop original text, code, JSON, or .env here...">${esc(state.leftText)}</textarea>
          </div>

          <div class="dl-pane-card" id="dl-drop-right">
            <div class="dl-pane-head">
              <input type="text" class="dl-pane-name" id="dl-right-name" aria-label="Modified filename" value="${esc(state.rightName)}" />
              <button type="button" class="dl-btn dl-btn--sm" id="dl-upload-right-btn">Open File</button>
              <input type="file" id="dl-right-file" class="sr-only" />
            </div>
            <textarea class="dl-editor-area" id="dl-right-input" data-testid="right-input" spellcheck="false" placeholder="Paste or drop modified text, code, JSON, or .env here...">${esc(state.rightText)}</textarea>
          </div>
        </section>`
      }

      <section aria-label="Diff results">
        <div class="dl-toolbar">
          <div class="dl-toolbar-group">
            <div class="dl-segmented" role="tablist" aria-label="Diff layout">
              <button type="button" class="${state.viewMode === 'split' ? 'active' : ''}" data-view="split" data-testid="view-split-btn">Side-by-Side</button>
              <button type="button" class="${state.viewMode === 'unified' ? 'active' : ''}" data-view="unified" data-testid="view-unified-btn">Unified</button>
            </div>

            <label class="dl-toggle ${state.options.jsonSmartMode ? 'on' : ''}">
              <input type="checkbox" data-opt="jsonSmartMode" data-testid="opt-json" ${state.options.jsonSmartMode ? 'checked' : ''} />
              JSON Smart Sort
            </label>
            <label class="dl-toggle ${state.options.ignoreWhitespace ? 'on' : ''}">
              <input type="checkbox" data-opt="ignoreWhitespace" ${state.options.ignoreWhitespace ? 'checked' : ''} />
              Ignore Whitespace
            </label>
            <label class="dl-toggle ${state.options.ignoreCase ? 'on' : ''}">
              <input type="checkbox" data-opt="ignoreCase" ${state.options.ignoreCase ? 'checked' : ''} />
              Ignore Case
            </label>
            <label class="dl-toggle ${state.options.collapseUnchanged ? 'on' : ''}">
              <input type="checkbox" data-opt="collapseUnchanged" data-testid="opt-collapse" ${state.options.collapseUnchanged ? 'checked' : ''} />
              Only Changes
            </label>
          </div>

          <div class="dl-toolbar-group">
            <button type="button" class="dl-btn dl-btn--sm" id="dl-copy-patch-btn" data-testid="copy-patch-btn">Copy .diff</button>
            <button type="button" class="dl-btn dl-btn--sm" id="dl-dl-patch-btn" data-testid="dl-patch-btn">Download .diff</button>
            <button type="button" class="dl-btn dl-btn--sm dl-btn--primary" id="dl-dl-html-btn" data-testid="dl-html-btn">HTML Report</button>
          </div>
        </div>

        <div class="dl-stats-bar">
          <div class="dl-stat-pills" id="dl-stats-pills"></div>
          <div class="dl-toolbar-group">
            <span id="dl-hunk-label" style="color:var(--text-muted);font-weight:600;"></span>
            <button type="button" class="dl-btn dl-btn--sm" id="dl-prev-hunk" title="Previous change">↑ Prev</button>
            <button type="button" class="dl-btn dl-btn--sm" id="dl-next-hunk" title="Next change">↓ Next</button>
          </div>
        </div>

        <div class="dl-json-err" id="dl-json-err" style="display:none;" role="alert"></div>
        <div class="dl-diff-wrap" id="dl-diff-wrap"></div>
      </section>
    </main>
  `;

  bindEvents();
  updateDiffRegionOnly();
}

function attachFileReader(
  side: 'left' | 'right',
  dropEl: HTMLElement | null,
  inputEl: HTMLInputElement | null,
  btnEl: HTMLElement | null,
): void {
  const loadFile = async (file: File) => {
    const text = await file.text();
    if (side === 'left') {
      state.leftName = file.name;
      state.leftText = text;
    } else {
      state.rightName = file.name;
      state.rightText = text;
    }
    if (file.name.toLowerCase().endsWith('.json')) {
      state.options.jsonSmartMode = true;
    }
    renderApp();
    showToast(`Loaded "${file.name}" locally.`);
  };

  btnEl?.addEventListener('click', () => inputEl?.click());
  inputEl?.addEventListener('change', () => {
    const f = inputEl.files?.[0];
    if (f) void loadFile(f);
  });
  dropEl?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropEl.classList.add('dragging');
  });
  dropEl?.addEventListener('dragleave', () => dropEl.classList.remove('dragging'));
  dropEl?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropEl.classList.remove('dragging');
    const f = e.dataTransfer?.files?.[0];
    if (f) void loadFile(f);
  });
}

function bindEvents(): void {
  document.getElementById('dl-theme-btn')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(THEME_KEY, state.theme);
    } catch {
      // ignore
    }
    renderApp();
  });

  document.querySelectorAll<HTMLElement>('[data-load-sample]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-load-sample');
      const sample = DIFF_SAMPLES.find((s) => s.id === id);
      if (!sample) return;
      state.leftName = sample.leftName;
      state.rightName = sample.rightName;
      state.leftText = sample.left;
      state.rightText = sample.right;
      state.options.jsonSmartMode = sample.jsonMode;
      state.activeHunk = 0;
      renderApp();
      showToast(`Loaded "${sample.label}" sample.`);
    });
  });

  document.getElementById('dl-toggle-inputs-btn')?.addEventListener('click', () => {
    state.inputsCollapsed = !state.inputsCollapsed;
    renderApp();
  });

  document.getElementById('dl-swap-btn')?.addEventListener('click', () => {
    [state.leftText, state.rightText] = [state.rightText, state.leftText];
    [state.leftName, state.rightName] = [state.rightName, state.leftName];
    renderApp();
    showToast('Swapped Original and Modified sides.');
  });

  document.getElementById('dl-clear-btn')?.addEventListener('click', () => {
    state.leftText = '';
    state.rightText = '';
    state.leftName = 'original.txt';
    state.rightName = 'modified.txt';
    renderApp();
  });

  const leftInput = document.getElementById('dl-left-input') as HTMLTextAreaElement | null;
  const rightInput = document.getElementById('dl-right-input') as HTMLTextAreaElement | null;
  leftInput?.addEventListener('input', () => {
    state.leftText = leftInput.value;
    updateDiffRegionOnly();
  });
  rightInput?.addEventListener('input', () => {
    state.rightText = rightInput.value;
    updateDiffRegionOnly();
  });

  const leftNameEl = document.getElementById('dl-left-name') as HTMLInputElement | null;
  const rightNameEl = document.getElementById('dl-right-name') as HTMLInputElement | null;
  leftNameEl?.addEventListener('input', () => {
    state.leftName = leftNameEl.value;
  });
  rightNameEl?.addEventListener('input', () => {
    state.rightName = rightNameEl.value;
  });

  attachFileReader(
    'left',
    document.getElementById('dl-drop-left'),
    document.getElementById('dl-left-file') as HTMLInputElement | null,
    document.getElementById('dl-upload-left-btn'),
  );
  attachFileReader(
    'right',
    document.getElementById('dl-drop-right'),
    document.getElementById('dl-right-file') as HTMLInputElement | null,
    document.getElementById('dl-upload-right-btn'),
  );

  document.querySelectorAll<HTMLElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.viewMode = btn.getAttribute('data-view') as ViewMode;
      renderApp();
    });
  });

  document.querySelectorAll<HTMLInputElement>('[data-opt]').forEach((el) => {
    const key = el.getAttribute('data-opt') as keyof DiffOptions;
    el.addEventListener('change', () => {
      state.options[key] = el.checked;
      renderApp();
    });
  });

  document.getElementById('dl-prev-hunk')?.addEventListener('click', () => jumpToHunk(-1));
  document.getElementById('dl-next-hunk')?.addEventListener('click', () => jumpToHunk(1));

  document.getElementById('dl-copy-patch-btn')?.addEventListener('click', () => {
    if (!latestResult) return;
    void navigator.clipboard
      ?.writeText(latestResult.unifiedPatch)
      .then(() => showToast('Copied unified .diff patch to clipboard!'));
  });

  document.getElementById('dl-dl-patch-btn')?.addEventListener('click', () => {
    if (!latestResult) return;
    downloadText(latestResult.unifiedPatch, 'difflens-changes.diff', 'text/plain;charset=utf-8');
    showToast('Downloaded difflens-changes.diff.');
  });

  document.getElementById('dl-dl-html-btn')?.addEventListener('click', () => {
    if (!latestResult) return;
    const html = exportDiffHtmlReport(latestResult, state.leftName, state.rightName);
    downloadText(html, 'difflens-report.html', 'text/html;charset=utf-8');
    showToast('Downloaded standalone HTML diff report.');
  });
}

renderApp();
