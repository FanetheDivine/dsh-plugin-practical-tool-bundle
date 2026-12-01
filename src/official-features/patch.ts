/**
 * profile `cordis.patch.yml` 读写辅助：检测哪些宿主行在 profile 中被显式禁用，
 * 以及在不写入 `disabled: false` 的前提下安全移除条件停用行的显式 `disabled: true` 覆写。
 */
import { readFileSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { isMap, isNode, isScalar, isSeq, parseDocument } from 'yaml';

/** 解析带 `!!js` 自定义标签的 profile 补丁文档。 */
function parsePatchDocument(text: string) {
  const doc = parseDocument(text.replace(/^\uFEFF/, ''), {
    customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value: string) => value }],
  });
  return doc;
}

/**
 * 读取 profile `cordis.patch.yml` 中显式设置了 `disabled: true` 的宿主行 id 集合。
 * 文件不存在或解析失败时返回空集合，避免阻塞状态读取。
 * @param patchPath - profile 的 `cordis.patch.yml` 绝对路径。
 */
export function readProfileDisabledIds(patchPath: string | undefined): ReadonlySet<string> {
  if (patchPath === undefined) return new Set();
  let text: string;
  try {
    text = readFileSync(patchPath, 'utf8');
  } catch {
    return new Set();
  }
  const doc = parsePatchDocument(text);
  if (doc.errors.length > 0 || !isSeq(doc.contents)) return new Set();

  const stateById = new Map<string, boolean>();
  const items = doc.contents.items;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!isMap(item) || item.has('insert')) continue;
    const id = doc.getIn([index, 'id']);
    if (typeof id !== 'string' || id.length === 0) continue;
    const disabled = doc.getIn([index, 'disabled']);
    if (typeof disabled === 'boolean') stateById.set(id, disabled);
  }

  const disabledIds = new Set<string>();
  for (const [id, disabled] of stateById) {
    if (disabled) disabledIds.add(id);
  }
  return disabledIds;
}

/**
 * 从 profile `cordis.patch.yml` 中移除指定宿主行的 `disabled` 覆写，使该行回归 bundle 原始声明（含 `!!js` 条件表达式）。
 * 仅移除无锚点且只含 `id`/`disabled` 的覆写条目，或仅删掉该条目的 `disabled` 字段，绝不写入 `disabled: false`。
 * @param patchPath - profile 的 `cordis.patch.yml` 绝对路径。
 * @param rowId - 目标宿主行 id。
 * @returns 文件是否发生实际修改。
 */
export async function clearProfileDisableOverride(
  patchPath: string,
  rowId: string,
): Promise<boolean> {
  let text: string;
  try {
    text = await readFile(patchPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
  const doc = parsePatchDocument(text);
  if (doc.errors[0] !== undefined) throw doc.errors[0];
  if (!isSeq(doc.contents)) throw new Error('Profile patch must be a YAML sequence');

  const items = doc.contents.items;
  let changed = false;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (!isMap(item) || item.has('insert')) continue;
    if (doc.getIn([index, 'id']) !== rowId) continue;
    if (!item.has('disabled')) continue;

    const onlySwitch =
      item.anchor === undefined &&
      item.items.every(
        (pair) =>
          isScalar(pair.key) &&
          isScalar(pair.value) &&
          pair.key.anchor === undefined &&
          pair.value.anchor === undefined &&
          (pair.key.value === 'id' || pair.key.value === 'disabled'),
      );
    if (onlySwitch) {
      const comment = item.commentBefore;
      doc.deleteIn([index]);
      const next = items[index];
      if (comment && isNode(next)) {
        next.commentBefore = next.commentBefore ? `${comment}\n${next.commentBefore}` : comment;
      } else if (comment && items.length === 0) {
        doc.contents.commentBefore = comment;
      } else if (comment) {
        doc.comment = doc.comment ? `${comment}\n${doc.comment}` : comment;
      }
    } else {
      item.delete('disabled');
    }
    changed = true;
  }

  if (!changed) return false;
  const tmpPath = `${patchPath}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmpPath, String(doc), 'utf8');
  await rename(tmpPath, patchPath);
  return true;
}
