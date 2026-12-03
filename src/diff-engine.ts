import { createTwoFilesPatch, diffArrays, diffLines, diffWordsWithSpace } from 'diff';

export interface DiffOptions {
  jsonSmartMode: boolean;
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
  collapseUnchanged: boolean;
}

export const DEFAULT_DIFF_OPTIONS: DiffOptions = {
  jsonSmartMode: false,
  ignoreWhitespace: false,
  ignoreCase: false,
  collapseUnchanged: false,
};

export interface InlineToken {
  text: string;
  kind: 'same' | 'added' | 'removed';
}

export type SplitRowKind = 'equal' | 'modified' | 'added' | 'removed' | 'collapsed';

export interface SplitDiffRow {
  kind: SplitRowKind;
  hunkIndex?: number;
  leftLineNo: number | null;
  rightLineNo: number | null;
  leftText: string;
  rightText: string;
  leftTokens?: InlineToken[];
  rightTokens?: InlineToken[];
  collapsedCount?: number;
}

export interface UnifiedDiffRow {
  kind: 'equal' | 'added' | 'removed' | 'collapsed';
  hunkIndex?: number;
  leftLineNo: number | null;
  rightLineNo: number | null;
  text: string;
  tokens?: InlineToken[];
  collapsedCount?: number;
}

export interface DiffStats {
  additions: number;
  deletions: number;
  modified: number;
  unchanged: number;
  hunkCount: number;
  isIdentical: boolean;
}

export interface DiffResult {
  leftPrepared: string;
  rightPrepared: string;
  jsonError: string | null;
  splitRows: SplitDiffRow[];
  unifiedRows: UnifiedDiffRow[];
  stats: DiffStats;
  unifiedPatch: string;
}

function sortJsonDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonDeep);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort((a, b) =>
      a.localeCompare(b),
    )) {
      sorted[key] = sortJsonDeep((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalizeJsonText(raw: string): { formatted: string; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { formatted: '', error: null };
  try {
    const parsed = JSON.parse(trimmed);
    return { formatted: JSON.stringify(sortJsonDeep(parsed), null, 2), error: null };
  } catch (err) {
    return {
      formatted: raw,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax',
    };
  }
}

function splitToLines(chunkValue: string): string[] {
  if (!chunkValue) return [];
  const normalized = chunkValue.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

function buildInlineTokens(
  leftLine: string,
  rightLine: string,
  ignoreCase: boolean,
): { leftTokens: InlineToken[]; rightTokens: InlineToken[] } {
  const changes = diffWordsWithSpace(leftLine, rightLine, { ignoreCase });
  const leftTokens: InlineToken[] = [];
  const rightTokens: InlineToken[] = [];

  for (const part of changes) {
    if (part.removed) {
      leftTokens.push({ text: part.value, kind: 'removed' });
    } else if (part.added) {
      rightTokens.push({ text: part.value, kind: 'added' });
    } else {
      leftTokens.push({ text: part.value, kind: 'same' });
      rightTokens.push({ text: part.value, kind: 'same' });
    }
  }
  return { leftTokens, rightTokens };
}

function collapseSplitRows(rows: SplitDiffRow[], context = 3): SplitDiffRow[] {
  const keep = new Array<boolean>(rows.length).fill(false);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].kind !== 'equal') {
      const start = Math.max(0, i - context);
      const end = Math.min(rows.length - 1, i + context);
      for (let j = start; j <= end; j++) keep[j] = true;
    }
  }

  const out: SplitDiffRow[] = [];
  let hiddenRun = 0;
  for (let i = 0; i < rows.length; i++) {
    if (keep[i]) {
      if (hiddenRun > 0) {
        out.push({
          kind: 'collapsed',
          leftLineNo: null,
          rightLineNo: null,
          leftText: '',
          rightText: '',
          collapsedCount: hiddenRun,
        });
        hiddenRun = 0;
      }
      out.push(rows[i]);
    } else {
      hiddenRun++;
    }
  }
  if (hiddenRun > 0) {
    out.push({
      kind: 'collapsed',
      leftLineNo: null,
      rightLineNo: null,
      leftText: '',
      rightText: '',
      collapsedCount: hiddenRun,
    });
  }
  return out;
}

function collapseUnifiedRows(rows: UnifiedDiffRow[], context = 3): UnifiedDiffRow[] {
  const keep = new Array<boolean>(rows.length).fill(false);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].kind !== 'equal') {
      const start = Math.max(0, i - context);
      const end = Math.min(rows.length - 1, i + context);
      for (let j = start; j <= end; j++) keep[j] = true;
    }
  }

  const out: UnifiedDiffRow[] = [];
  let hiddenRun = 0;
  for (let i = 0; i < rows.length; i++) {
    if (keep[i]) {
      if (hiddenRun > 0) {
        out.push({
          kind: 'collapsed',
          leftLineNo: null,
          rightLineNo: null,
          text: '',
          collapsedCount: hiddenRun,
        });
        hiddenRun = 0;
      }
      out.push(rows[i]);
    } else {
      hiddenRun++;
    }
  }
  if (hiddenRun > 0) {
    out.push({
      kind: 'collapsed',
      leftLineNo: null,
      rightLineNo: null,
      text: '',
      collapsedCount: hiddenRun,
    });
  }
  return out;
}

export function computeDiff(
  leftRaw: string,
  rightRaw: string,
  options: DiffOptions,
  leftName = 'original.txt',
  rightName = 'modified.txt',
): DiffResult {
  let leftPrepared = leftRaw.replace(/\r\n/g, '\n');
  let rightPrepared = rightRaw.replace(/\r\n/g, '\n');
  let jsonError: string | null = null;

  if (options.jsonSmartMode) {
    const l = canonicalizeJsonText(leftPrepared);
    const r = canonicalizeJsonText(rightPrepared);
    if (l.error || r.error) {
      jsonError = [l.error ? `Original JSON: ${l.error}` : '', r.error ? `Modified JSON: ${r.error}` : '']
        .filter(Boolean)
        .join(' · ');
    } else {
      leftPrepared = l.formatted;
      rightPrepared = r.formatted;
    }
  }

  interface LineChunk {
    lines: string[];
    added?: boolean;
    removed?: boolean;
  }

  let chunks: LineChunk[];
  if (options.ignoreCase) {
    const leftArr = leftPrepared.length > 0 ? leftPrepared.split('\n') : [];
    const rightArr = rightPrepared.length > 0 ? rightPrepared.split('\n') : [];
    const norm = (s: string) =>
      options.ignoreWhitespace ? s.trim().toLowerCase() : s.toLowerCase();
    chunks = diffArrays(leftArr, rightArr, {
      comparator: (a, b) => norm(a) === norm(b),
    }).map((c) => ({ lines: c.value, added: c.added, removed: c.removed }));
  } else {
    chunks = diffLines(leftPrepared, rightPrepared, {
      ignoreWhitespace: options.ignoreWhitespace,
      ignoreNewlineAtEof: true,
    }).map((c) => ({ lines: splitToLines(c.value), added: c.added, removed: c.removed }));
  }

  const splitRows: SplitDiffRow[] = [];
  const unifiedRows: UnifiedDiffRow[] = [];

  let leftLineNo = 1;
  let rightLineNo = 1;
  let additions = 0;
  let deletions = 0;
  let modified = 0;
  let unchanged = 0;
  let hunkCount = 0;

  let i = 0;
  while (i < chunks.length) {
    const change = chunks[i];

    // Pair consecutive removed + added blocks so modified lines align side-by-side with word diffs
    if (change.removed && i + 1 < chunks.length && chunks[i + 1].added) {
      const remLines = change.lines;
      const addLines = chunks[i + 1].lines;
      const currentHunk = hunkCount++;
      const pairCount = Math.min(remLines.length, addLines.length);

      for (let k = 0; k < pairCount; k++) {
        const lText = remLines[k];
        const rText = addLines[k];
        const { leftTokens, rightTokens } = buildInlineTokens(lText, rText, options.ignoreCase);
        modified++;
        splitRows.push({
          kind: 'modified',
          hunkIndex: k === 0 ? currentHunk : undefined,
          leftLineNo: leftLineNo,
          rightLineNo: rightLineNo,
          leftText: lText,
          rightText: rText,
          leftTokens,
          rightTokens,
        });
        unifiedRows.push({
          kind: 'removed',
          hunkIndex: k === 0 ? currentHunk : undefined,
          leftLineNo: leftLineNo,
          rightLineNo: null,
          text: lText,
          tokens: leftTokens,
        });
        unifiedRows.push({
          kind: 'added',
          leftLineNo: null,
          rightLineNo: rightLineNo,
          text: rText,
          tokens: rightTokens,
        });
        leftLineNo++;
        rightLineNo++;
      }

      for (let k = pairCount; k < remLines.length; k++) {
        deletions++;
        splitRows.push({
          kind: 'removed',
          leftLineNo: leftLineNo,
          rightLineNo: null,
          leftText: remLines[k],
          rightText: '',
        });
        unifiedRows.push({
          kind: 'removed',
          leftLineNo: leftLineNo,
          rightLineNo: null,
          text: remLines[k],
        });
        leftLineNo++;
      }

      for (let k = pairCount; k < addLines.length; k++) {
        additions++;
        splitRows.push({
          kind: 'added',
          leftLineNo: null,
          rightLineNo: rightLineNo,
          leftText: '',
          rightText: addLines[k],
        });
        unifiedRows.push({
          kind: 'added',
          leftLineNo: null,
          rightLineNo: rightLineNo,
          text: addLines[k],
        });
        rightLineNo++;
      }

      i += 2;
      continue;
    }

    const lines = change.lines;
    if (change.removed) {
      const currentHunk = hunkCount++;
      lines.forEach((line, idx) => {
        deletions++;
        splitRows.push({
          kind: 'removed',
          hunkIndex: idx === 0 ? currentHunk : undefined,
          leftLineNo: leftLineNo,
          rightLineNo: null,
          leftText: line,
          rightText: '',
        });
        unifiedRows.push({
          kind: 'removed',
          hunkIndex: idx === 0 ? currentHunk : undefined,
          leftLineNo: leftLineNo,
          rightLineNo: null,
          text: line,
        });
        leftLineNo++;
      });
    } else if (change.added) {
      const currentHunk = hunkCount++;
      lines.forEach((line, idx) => {
        additions++;
        splitRows.push({
          kind: 'added',
          hunkIndex: idx === 0 ? currentHunk : undefined,
          leftLineNo: null,
          rightLineNo: rightLineNo,
          leftText: '',
          rightText: line,
        });
        unifiedRows.push({
          kind: 'added',
          hunkIndex: idx === 0 ? currentHunk : undefined,
          leftLineNo: null,
          rightLineNo: rightLineNo,
          text: line,
        });
        rightLineNo++;
      });
    } else {
      lines.forEach((line) => {
        unchanged++;
        splitRows.push({
          kind: 'equal',
          leftLineNo: leftLineNo,
          rightLineNo: rightLineNo,
          leftText: line,
          rightText: line,
        });
        unifiedRows.push({
          kind: 'equal',
          leftLineNo: leftLineNo,
          rightLineNo: rightLineNo,
          text: line,
        });
        leftLineNo++;
        rightLineNo++;
      });
    }
    i++;
  }

  const isIdentical = additions === 0 && deletions === 0 && modified === 0;
  const finalSplit =
    options.collapseUnchanged && !isIdentical ? collapseSplitRows(splitRows) : splitRows;
  const finalUnified =
    options.collapseUnchanged && !isIdentical ? collapseUnifiedRows(unifiedRows) : unifiedRows;

  const unifiedPatch = createTwoFilesPatch(
    leftName,
    rightName,
    leftPrepared,
    rightPrepared,
    'Original',
    'Modified',
    { ignoreWhitespace: options.ignoreWhitespace },
  );

  return {
    leftPrepared,
    rightPrepared,
    jsonError,
    splitRows: finalSplit,
    unifiedRows: finalUnified,
    stats: {
      additions,
      deletions,
      modified,
      unchanged,
      hunkCount,
      isIdentical,
    },
    unifiedPatch,
  };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportDiffHtmlReport(
  result: DiffResult,
  leftName: string,
  rightName: string,
): string {
  const rowsHtml = result.splitRows
    .map((row) => {
      if (row.kind === 'collapsed') {
        return `<tr class="collapsed"><td colspan="4">... ${row.collapsedCount ?? 0} unchanged lines hidden ...</td></tr>`;
      }
      const lClass = row.kind === 'removed' || row.kind === 'modified' ? 'rem' : '';
      const rClass = row.kind === 'added' || row.kind === 'modified' ? 'add' : '';
      return `<tr>
        <td class="ln ${lClass}">${row.leftLineNo ?? ''}</td>
        <td class="code ${lClass}">${escapeHtml(row.leftText)}</td>
        <td class="ln ${rClass}">${row.rightLineNo ?? ''}</td>
        <td class="code ${rClass}">${escapeHtml(row.rightText)}</td>
      </tr>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>DiffLens Report: ${escapeHtml(leftName)} vs ${escapeHtml(rightName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 24px; color: #0f172a; background: #fff; }
  h1 { font-size: 18px; margin: 0 0 6px; }
  .meta { font-size: 13px; color: #475569; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12.5px; border: 1px solid #cbd5e1; }
  td { padding: 3px 8px; vertical-align: top; white-space: pre-wrap; word-break: break-word; border-bottom: 1px solid #f1f5f9; }
  td.ln { width: 44px; text-align: right; color: #64748b; background: #f8fafc; user-select: none; border-right: 1px solid #e2e8f0; }
  td.code { width: 46%; }
  td.rem { background: #ffe4e6; color: #881337; }
  td.add { background: #dcfce7; color: #14532d; }
  tr.collapsed td { text-align: center; background: #f1f5f9; color: #475569; font-style: italic; padding: 6px; }
</style>
</head>
<body>
  <h1>DiffLens Comparison Report</h1>
  <div class="meta">${escapeHtml(leftName)} &rarr; ${escapeHtml(rightName)} &middot; +${result.stats.additions} added, -${result.stats.deletions} removed, ~${result.stats.modified} modified, ${result.stats.unchanged} unchanged</div>
  <table><tbody>${rowsHtml}</tbody></table>
</body>
</html>`;
}
