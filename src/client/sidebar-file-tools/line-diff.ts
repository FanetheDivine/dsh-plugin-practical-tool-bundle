/**
 * 零依赖轻量逐行 Diff 计算：
 * 先做 O(N) 前缀/后缀裁剪，再对剩余差异窗口做紧凑 Int32Array LCS（超大规模回退行哈希匹配），
 * 为左右分栏 Diff 视图提供毫秒级行级差异集合。
 */

/** 左右两侧发生差异的 1-based 行号集合。 */
export interface LineDiffResult {
  readonly leftChanged: ReadonlySet<number>;
  readonly rightChanged: ReadonlySet<number>;
  readonly hasDiff: boolean;
}

const MAX_DP_CELLS = 250_000;

function splitNormalizedLines(text: string): readonly string[] {
  if (text.length === 0) return [];
  return text.replace(/\r\n/g, '\n').split('\n');
}

/**
 * 计算两段文本的行级差异。
 * @returns 左侧（草稿）与右侧（磁盘/编辑中）各自变更的 1-based 行号集合。
 */
export function computeLineDiff(leftText: string, rightText: string): LineDiffResult {
  if (leftText === rightText) {
    return { leftChanged: new Set(), rightChanged: new Set(), hasDiff: false };
  }

  const left = splitNormalizedLines(leftText);
  const right = splitNormalizedLines(rightText);

  // 1. O(N) 裁剪公共前缀
  let prefix = 0;
  const minLen = Math.min(left.length, right.length);
  while (prefix < minLen && left[prefix] === right[prefix]) {
    prefix += 1;
  }

  // 2. O(N) 裁剪公共后缀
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

  const m = leftEnd - leftStart;
  const n = rightEnd - rightStart;

  if (m === 0 && n === 0) {
    // 仅存在换行符风格差异（\r\n vs \n），视为有差异但标记首行提示
    return { leftChanged, rightChanged, hasDiff: leftText !== rightText };
  }
  if (m === 0) {
    for (let j = rightStart; j < rightEnd; j += 1) rightChanged.add(j + 1);
    return { leftChanged, rightChanged, hasDiff: true };
  }
  if (n === 0) {
    for (let i = leftStart; i < leftEnd; i += 1) leftChanged.add(i + 1);
    return { leftChanged, rightChanged, hasDiff: true };
  }

  if (m * n <= MAX_DP_CELLS) {
    // 3. 紧凑扁平 Int32Array LCS 回溯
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
    while (i < m && j < n) {
      if (left[leftStart + i] === right[rightStart + j]) {
        i += 1;
        j += 1;
      } else if ((dp[(i + 1) * cols + j] ?? 0) >= (dp[i * cols + j + 1] ?? 0)) {
        leftChanged.add(leftStart + i + 1);
        i += 1;
      } else {
        rightChanged.add(rightStart + j + 1);
        j += 1;
      }
    }
    while (i < m) {
      leftChanged.add(leftStart + i + 1);
      i += 1;
    }
    while (j < n) {
      rightChanged.add(rightStart + j + 1);
      j += 1;
    }
  } else {
    // 4. 超大差异窗口保底：按行内容出现次数快速比对，避免主线程卡顿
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
    hasDiff: leftChanged.size > 0 || rightChanged.size > 0 || leftText !== rightText,
  };
}
