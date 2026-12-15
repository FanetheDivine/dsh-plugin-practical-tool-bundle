/**
 * 零依赖轻量逐行 Diff 计算与向右整行替换工具：
 * 1. O(N) 前缀/后缀裁剪 + 紧凑 Int32Array LCS，毫秒级产出左右差异行集合与对齐差异块（hunks）。
 * 2. 提供 VS Code 风格的 `applyLeftLineToRight`，将左侧草稿指定差异行精确替换或插入到右侧真实文件。
 */

/** 左右对齐的单个连续差异块（1-based 行号）。 */
export interface LineDiffHunk {
  /** 左侧差异起始行（1-based）。 */
  readonly leftStart: number;
  /** 左侧差异行数（0 表示右侧纯新增）。 */
  readonly leftCount: number;
  /** 右侧差异起始行（1-based）。 */
  readonly rightStart: number;
  /** 右侧差异行数（0 表示右侧纯删除）。 */
  readonly rightCount: number;
}

/** 逐行 Diff 计算结果。 */
export interface LineDiffResult {
  readonly leftChanged: ReadonlySet<number>;
  readonly rightChanged: ReadonlySet<number>;
  readonly hunks: readonly LineDiffHunk[];
  readonly hasDiff: boolean;
}

const MAX_DP_CELLS = 250_000;

function splitNormalizedLines(text: string): readonly string[] {
  if (text.length === 0) return [];
  return text.replace(/\r\n/g, '\n').split('\n');
}

/**
 * 计算两段文本的行级差异与对齐差异块。
 * @returns 左侧与右侧变更的 1-based 行号集合及连续差异块列表。
 */
export function computeLineDiff(leftText: string, rightText: string): LineDiffResult {
  if (leftText === rightText) {
    return { leftChanged: new Set(), rightChanged: new Set(), hunks: [], hasDiff: false };
  }

  const left = splitNormalizedLines(leftText);
  const right = splitNormalizedLines(rightText);

  let prefix = 0;
  const minLen = Math.min(left.length, right.length);
  while (prefix < minLen && left[prefix] === right[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    left[left.length - 1 - suffix] === right[right.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const leftStart = prefix;
  const leftEnd = left.length - suffix;
  const rightStart = prefix;
  const rightEnd = right.length - suffix;

  const leftChanged = new Set<number>();
  const rightChanged = new Set<number>();
  const hunks: LineDiffHunk[] = [];

  const m = leftEnd - leftStart;
  const n = rightEnd - rightStart;

  if (m === 0 && n === 0) {
    return { leftChanged, rightChanged, hunks, hasDiff: leftText !== rightText };
  }
  if (m === 0) {
    for (let j = rightStart; j < rightEnd; j += 1) rightChanged.add(j + 1);
    hunks.push({
      leftStart: leftStart + 1,
      leftCount: 0,
      rightStart: rightStart + 1,
      rightCount: n,
    });
    return { leftChanged, rightChanged, hunks, hasDiff: true };
  }
  if (n === 0) {
    for (let i = leftStart; i < leftEnd; i += 1) leftChanged.add(i + 1);
    hunks.push({
      leftStart: leftStart + 1,
      leftCount: m,
      rightStart: rightStart + 1,
      rightCount: 0,
    });
    return { leftChanged, rightChanged, hunks, hasDiff: true };
  }

  if (m * n <= MAX_DP_CELLS) {
    const cols = n + 1;
    const dp = new Int32Array((m + 1) * cols);
    for (let i = m - 1; i >= 0; i -= 1) {
      const a = left[leftStart + i];
      const row = i * cols;
      const nextRow = (i + 1) * cols;
      for (let j = n - 1; j >= 0; j -= 1) {
        if (a === right[rightStart + j]) {
          dp[row + j] = (dp[nextRow + j + 1] ?? 0) + 1;
        } else {
          const down = dp[nextRow + j] ?? 0;
          const across = dp[row + j + 1] ?? 0;
          dp[row + j] = down >= across ? down : across;
        }
      }
    }

    let i = 0;
    let j = 0;
    let hunkLeftStart = -1;
    let hunkRightStart = -1;
    let hunkLeftCount = 0;
    let hunkRightCount = 0;

    const flushHunk = (): void => {
      if (hunkLeftCount === 0 && hunkRightCount === 0) return;
      hunks.push({
        leftStart: leftStart + hunkLeftStart + 1,
        leftCount: hunkLeftCount,
        rightStart: rightStart + hunkRightStart + 1,
        rightCount: hunkRightCount,
      });
      hunkLeftStart = -1;
      hunkRightStart = -1;
      hunkLeftCount = 0;
      hunkRightCount = 0;
    };

    const ensureHunk = (curI: number, curJ: number): void => {
      if (hunkLeftStart === -1) {
        hunkLeftStart = curI;
        hunkRightStart = curJ;
      }
    };

    while (i < m && j < n) {
      if (left[leftStart + i] === right[rightStart + j]) {
        flushHunk();
        i += 1;
        j += 1;
      } else if ((dp[(i + 1) * cols + j] ?? 0) >= (dp[i * cols + j + 1] ?? 0)) {
        ensureHunk(i, j);
        leftChanged.add(leftStart + i + 1);
        hunkLeftCount += 1;
        i += 1;
      } else {
        ensureHunk(i, j);
        rightChanged.add(rightStart + j + 1);
        hunkRightCount += 1;
        j += 1;
      }
    }
    while (i < m) {
      ensureHunk(i, j);
      leftChanged.add(leftStart + i + 1);
      hunkLeftCount += 1;
      i += 1;
    }
    while (j < n) {
      ensureHunk(i, j);
      rightChanged.add(rightStart + j + 1);
      hunkRightCount += 1;
      j += 1;
    }
    flushHunk();
  } else {
    // 超大差异窗口：单块保底并按行计数标记差异
    hunks.push({
      leftStart: leftStart + 1,
      leftCount: m,
      rightStart: rightStart + 1,
      rightCount: n,
    });
    const rightCounts = new Map<string, number>();
    for (let j = rightStart; j < rightEnd; j += 1) {
      const line = right[j] ?? '';
      rightCounts.set(line, (rightCounts.get(line) ?? 0) + 1);
    }
    const leftCounts = new Map<string, number>();
    for (let i = leftStart; i < leftEnd; i += 1) {
      const line = left[i] ?? '';
      leftCounts.set(line, (leftCounts.get(line) ?? 0) + 1);
      const rem = rightCounts.get(line) ?? 0;
      if (rem > 0) {
        rightCounts.set(line, rem - 1);
      } else {
        leftChanged.add(i + 1);
      }
    }
    for (let j = rightStart; j < rightEnd; j += 1) {
      const line = right[j] ?? '';
      const rem = leftCounts.get(line) ?? 0;
      if (rem > 0) {
        leftCounts.set(line, rem - 1);
      } else {
        rightChanged.add(j + 1);
      }
    }
  }

  return {
    leftChanged,
    rightChanged,
    hunks,
    hasDiff: leftChanged.size > 0 || rightChanged.size > 0 || leftText !== rightText,
  };
}

/**
 * 将左侧草稿指定的 1-based 差异行精确替换或插入到右侧文本的对应位置（参考 VS Code 向右箭头）。
 * 保留右侧文本原有换行风格（CRLF / LF）。
 */
export function applyLeftLineToRight(
  leftText: string,
  rightText: string,
  leftLineNumber: number,
): string {
  const leftLines = splitNormalizedLines(leftText);
  if (leftLineNumber < 1 || leftLineNumber > leftLines.length) return rightText;

  const diff = computeLineDiff(leftText, rightText);
  if (!diff.leftChanged.has(leftLineNumber)) return rightText;

  const hunk = diff.hunks.find(
    (h) => leftLineNumber >= h.leftStart && leftLineNumber < h.leftStart + h.leftCount,
  );
  if (hunk === undefined) return rightText;

  const eol = rightText.includes('\r\n') ? '\r\n' : '\n';
  const rightLines = rightText.length === 0 ? [] : rightText.replace(/\r\n/g, '\n').split('\n');
  const sourceLine = leftLines[leftLineNumber - 1] ?? '';
  const offset = leftLineNumber - hunk.leftStart;

  if (offset < hunk.rightCount) {
    // 对齐的修改行：替换右侧对应整行
    const targetIdx = hunk.rightStart - 1 + offset;
    if (targetIdx >= 0 && targetIdx < rightLines.length) {
      rightLines[targetIdx] = sourceLine;
    } else {
      rightLines.push(sourceLine);
    }
  } else {
    // 右侧缺失的删除行：在对齐位置插入整行
    const insertIdx = Math.min(
      rightLines.length,
      Math.max(0, hunk.rightStart - 1 + hunk.rightCount),
    );
    rightLines.splice(insertIdx, 0, sourceLine);
  }

  return rightLines.join(eol);
}
