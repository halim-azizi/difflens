import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DIFF_OPTIONS,
  canonicalizeJsonText,
  computeDiff,
  exportDiffHtmlReport,
} from './diff-engine';

describe('DiffLens engine', () => {
  it('detects identical texts accurately and respects ignoreCase', () => {
    const res = computeDiff('line 1\nline 2', 'line 1\nline 2', DEFAULT_DIFF_OPTIONS);
    expect(res.stats.isIdentical).toBe(true);
    expect(res.stats.unchanged).toBe(2);
    expect(res.stats.hunkCount).toBe(0);

    const ci = computeDiff('Hello World', 'hello world', {
      ...DEFAULT_DIFF_OPTIONS,
      ignoreCase: true,
    });
    expect(ci.stats.isIdentical).toBe(true);
  });

  it('aligns modified lines side-by-side with inline word-level tokens', () => {
    const res = computeDiff(
      'const timeout = 3000;\nconst retries = 2;',
      'const timeout = 5000;\nconst retries = 2;',
      DEFAULT_DIFF_OPTIONS,
    );
    expect(res.stats.isIdentical).toBe(false);
    expect(res.stats.modified).toBe(1);
    expect(res.stats.unchanged).toBe(1);

    const modRow = res.splitRows.find((r) => r.kind === 'modified');
    expect(modRow).toBeDefined();
    expect(modRow?.leftTokens?.some((t) => t.kind === 'removed' && t.text.includes('3000'))).toBe(true);
    expect(modRow?.rightTokens?.some((t) => t.kind === 'added' && t.text.includes('5000'))).toBe(true);
  });

  it('canonicalizes JSON with recursive key sorting so reordered keys diff as identical', () => {
    const a = '{"z": 1, "a": {"d": 4, "c": 3}}';
    const b = '{"a": {"c": 3, "d": 4}, "z": 1}';
    expect(canonicalizeJsonText(a).error).toBeNull();

    const res = computeDiff(a, b, { ...DEFAULT_DIFF_OPTIONS, jsonSmartMode: true });
    expect(res.jsonError).toBeNull();
    expect(res.stats.isIdentical).toBe(true);

    const changed = computeDiff(
      a,
      '{"a": {"c": 99, "d": 4}, "z": 1}',
      { ...DEFAULT_DIFF_OPTIONS, jsonSmartMode: true },
    );
    expect(changed.stats.isIdentical).toBe(false);
    expect(changed.stats.modified).toBe(1);
  });

  it('falls back gracefully on invalid JSON when JSON Smart Mode is enabled', () => {
    const res = computeDiff('{bad json', '{"ok": true}', {
      ...DEFAULT_DIFF_OPTIONS,
      jsonSmartMode: true,
    });
    expect(res.jsonError).toContain('Original JSON');
    expect(res.splitRows.length).toBeGreaterThan(0);
  });

  it('collapses long unchanged stretches when collapseUnchanged is enabled', () => {
    const base = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`);
    const next = [...base];
    next[18] = 'line 19 CHANGED';
    const res = computeDiff(base.join('\n'), next.join('\n'), {
      ...DEFAULT_DIFF_OPTIONS,
      collapseUnchanged: true,
    });
    const collapsed = res.splitRows.find((r) => r.kind === 'collapsed');
    expect(collapsed).toBeDefined();
    expect(collapsed?.collapsedCount).toBeGreaterThan(10);
  });

  it('generates standard unified .diff patches and standalone HTML reports', () => {
    const res = computeDiff('a\nb\n', 'a\nc\n', DEFAULT_DIFF_OPTIONS, 'old.txt', 'new.txt');
    expect(res.unifiedPatch).toContain('--- old.txt');
    expect(res.unifiedPatch).toContain('+++ new.txt');
    expect(res.unifiedPatch).toContain('-b');
    expect(res.unifiedPatch).toContain('+c');

    const html = exportDiffHtmlReport(res, 'old.txt', 'new.txt');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('DiffLens Comparison Report');
  });
});
