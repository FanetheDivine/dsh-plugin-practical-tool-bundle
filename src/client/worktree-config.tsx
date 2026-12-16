/**
 * 「Worktree 配置」区块：嵌入「官方插件配置」面板中部，使用 DSH 原生 `Input`、`Button` 与 `Tag`
 * 配置 `@deepseek-ai/dsh-experimental-worktree` 的相对工作树目录，默认值为 `worktrees`。
 */
import {
  Button,
  IconRefreshOutlineRegular,
  Input,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { WORKTREE_CONFIG_PATH } from '../rows.ts';
import type { NS, PracticalToolKey } from './locales.ts';

/** Worktree 目录默认值。 */
export const DEFAULT_WORKTREE_DIRECTORY = 'worktrees';

/** Worktree 配置路由相对路径。 */
const WORKTREE_API = WORKTREE_CONFIG_PATH.replace(/^\//, '');

/** Worktree 配置对象。 */
export interface WorktreeValues {
  readonly directory: string;
}

/** 路由返回载荷。 */
export interface WorktreePayload {
  readonly ok?: boolean;
  readonly available?: boolean;
  readonly hostRowActive?: boolean;
  readonly writable?: boolean;
  readonly config?: WorktreeValues;
  readonly defaults?: WorktreeValues;
  readonly error?: string;
  readonly message?: string;
}

/** 区块对外的读写接口，测试可替换。 */
export interface WorktreeConfigApi {
  read(): Promise<WorktreePayload>;
  save(values: WorktreeValues): Promise<WorktreePayload>;
}

/** 路由错误码到文案键的映射。 */
const ERROR_KEY: Readonly<Record<string, PracticalToolKey>> = {
  'invalid-request': 'worktreeConfig.error.invalid',
  unavailable: 'worktreeConfig.error.unavailable',
  'apply-failed': 'worktreeConfig.error.apply',
};

/**
 * 保存失败时对应的文案键。
 * @param code - 路由错误码。
 */
export function worktreeErrorKey(code: string | undefined): PracticalToolKey {
  return (code === undefined ? undefined : ERROR_KEY[code]) ?? 'worktreeConfig.error.unknown';
}

/**
 * 解析并校验用户在输入框填写的 Worktree 目录路径。
 * 规则与宿主 `@deepseek-ai/dsh-experimental-worktree` 一致：非空相对路径，不含 `\` 与 `:`，分段不含空段、`.` 或 `..`。
 * @param draft - 输入框草稿文本。
 * @returns 校验通过的配置对象，或 `null`。
 */
export function parseDraftWorktreeDirectory(draft: string): WorktreeValues | null {
  const directory = draft.trim();
  if (directory.length === 0 || directory.includes('\\') || directory.includes(':')) return null;
  const valid = directory
    .split('/')
    .every((part) => part.length > 0 && part !== '.' && part !== '..');
  return valid ? { directory } : null;
}

/** 路由失败时抛出的错误，附带结构化错误码。 */
export class WorktreeConfigError extends Error {
  readonly code: string | undefined;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'WorktreeConfigError';
    this.code = code;
  }
}

/** 同源请求封装。 */
async function request(url: string, init?: RequestInit): Promise<WorktreePayload> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
  });
  const payload = (await response.json().catch(() => null)) as WorktreePayload | null;
  if (payload === null) throw new WorktreeConfigError(`HTTP ${response.status}`);
  if (!response.ok || payload.ok === false) {
    throw new WorktreeConfigError(payload.message ?? `HTTP ${response.status}`, payload.error);
  }
  return payload;
}

/** 默认读写接口实现。 */
export const defaultWorktreeConfigApi: WorktreeConfigApi = {
  read: () => request(WORKTREE_API),
  save: (values) =>
    request(WORKTREE_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(values),
    }),
};

/** 区块显示状态。 */
export type WorktreePanelState = 'loading' | 'failed' | 'ready';

/** 展示组件属性。 */
export interface WorktreeConfigViewProps {
  readonly t: TranslateNS<typeof NS>;
  readonly state: WorktreePanelState;
  readonly available: boolean;
  readonly hostRowActive: boolean;
  readonly writable: boolean;
  readonly directoryDraft: string;
  readonly busy: boolean;
  readonly saved: boolean;
  readonly error: PracticalToolKey | null;
  onDirectoryChange(value: string): void;
  onSave(): void;
  onRetry(): void;
}

/** 纯展示：「Worktree 配置」分节标题、目录输入框、保存按钮与状态反馈。 */
export function WorktreeConfigView({
  t,
  state,
  available,
  hostRowActive,
  writable,
  directoryDraft,
  busy,
  saved,
  error,
  onDirectoryChange,
  onSave,
  onRetry,
}: WorktreeConfigViewProps) {
  const inputsDisabled = busy || !available || !writable;
  const parsed = parseDraftWorktreeDirectory(directoryDraft);
  return (
    <section style={styles.section} data-worktree-config-panel="true">
      <div style={styles.sectionHead}>
        <div style={styles.titleRow}>
          <h4 style={styles.sectionTitle}>{t('worktreeConfig.title')}</h4>
          {state === 'ready' && !hostRowActive ? (
            <Tag tone="neutral">{t('worktreeConfig.hostInactiveTag')}</Tag>
          ) : null}
        </div>
        <p style={styles.sectionHint}>{t('worktreeConfig.hint')}</p>
      </div>

      {state === 'loading' ? <p style={styles.statusMuted}>{t('worktreeConfig.loading')}</p> : null}

      {state === 'failed' ? (
        <div style={styles.errorRow} role="alert">
          <span>{t('worktreeConfig.loadFailed')}</span>
          <Button
            variant="outline"
            size="sm"
            icon={<IconRefreshOutlineRegular size={13} />}
            onClick={onRetry}
          >
            {t('worktreeConfig.retry')}
          </Button>
        </div>
      ) : null}

      {state === 'ready' ? (
        <div style={styles.card}>
          {!available ? (
            <p style={styles.notice} role="status">
              {t('worktreeConfig.unavailable')}
            </p>
          ) : !writable ? (
            <p style={styles.notice} role="status">
              {t('worktreeConfig.readOnly')}
            </p>
          ) : !hostRowActive ? (
            <p style={styles.notice} role="status">
              {t('worktreeConfig.hostInactiveHint')}
            </p>
          ) : null}

          <div style={styles.field}>
            <label htmlFor="dsh-worktree-directory" style={styles.label}>
              {t('worktreeConfig.directoryLabel')}
            </label>
            <div style={styles.inputBox}>
              <Input
                id="dsh-worktree-directory"
                name="directory"
                type="text"
                placeholder={t('worktreeConfig.placeholder')}
                value={directoryDraft}
                disabled={inputsDisabled}
                aria-invalid={parsed === null && available && writable}
                data-worktree-directory-input="true"
                onChange={(event) => onDirectoryChange(event.currentTarget.value)}
              />
            </div>
            <p style={styles.fieldHint}>{t('worktreeConfig.directoryHint')}</p>
          </div>

          <div style={styles.footer}>
            <Button
              variant="primary"
              size="sm"
              data-worktree-save="true"
              disabled={inputsDisabled || parsed === null}
              onClick={onSave}
            >
              {busy ? t('worktreeConfig.saving') : t('worktreeConfig.save')}
            </Button>
            {saved ? (
              <span style={styles.saved} role="status" data-worktree-saved="true">
                {t('worktreeConfig.saved')}
              </span>
            ) : null}
          </div>

          {parsed === null && available && writable ? (
            <p style={styles.errorText} role="alert">
              {t('worktreeConfig.error.invalid')}
            </p>
          ) : null}

          {error === null ? null : (
            <div style={styles.errorRow} role="alert">
              <span>{t(error)}</span>
              <Button
                variant="outline"
                size="sm"
                icon={<IconRefreshOutlineRegular size={13} />}
                onClick={onRetry}
              >
                {t('worktreeConfig.retry')}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** 区块主体：加载当前 Worktree 目录配置并提交保存。 */
export function WorktreeConfigSection({
  t,
  api = defaultWorktreeConfigApi,
}: {
  readonly t: TranslateNS<typeof NS>;
  readonly api?: WorktreeConfigApi;
}) {
  const [state, setState] = useState<WorktreePanelState>('loading');
  const [available, setAvailable] = useState(true);
  const [hostRowActive, setHostRowActive] = useState(true);
  const [writable, setWritable] = useState(true);
  const [directoryDraft, setDirectoryDraft] = useState(DEFAULT_WORKTREE_DIRECTORY);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<PracticalToolKey | null>(null);
  const live = useRef(true);

  const applyPayload = useCallback((payload: WorktreePayload) => {
    const directory = payload.config?.directory ?? DEFAULT_WORKTREE_DIRECTORY;
    setAvailable(payload.available !== false);
    setHostRowActive(payload.hostRowActive !== false);
    setWritable(payload.writable !== false);
    setDirectoryDraft(directory);
    setState('ready');
  }, []);

  const refresh = useCallback(async () => {
    try {
      const payload = await api.read();
      if (!live.current) return;
      applyPayload(payload);
      setError(null);
    } catch {
      if (!live.current) return;
      setState((prev) => (prev === 'ready' ? 'ready' : 'failed'));
    }
  }, [api, applyPayload]);

  useEffect(() => {
    live.current = true;
    void refresh();
    return () => {
      live.current = false;
    };
  }, [refresh]);

  const onSave = useCallback(async () => {
    const parsed = parseDraftWorktreeDirectory(directoryDraft);
    if (parsed === null) {
      setError('worktreeConfig.error.invalid');
      setSaved(false);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const payload = await api.save(parsed);
      if (!live.current) return;
      applyPayload(payload);
      setSaved(true);
    } catch (failure) {
      if (!live.current) return;
      setError(worktreeErrorKey(failure instanceof WorktreeConfigError ? failure.code : undefined));
    } finally {
      if (live.current) setBusy(false);
    }
  }, [api, applyPayload, directoryDraft]);

  return (
    <WorktreeConfigView
      t={t}
      state={state}
      available={available}
      hostRowActive={hostRowActive}
      writable={writable}
      directoryDraft={directoryDraft}
      busy={busy}
      saved={saved}
      error={error}
      onDirectoryChange={(value) => {
        setDirectoryDraft(value);
        setSaved(false);
        setError(null);
      }}
      onSave={() => void onSave()}
      onRetry={() => void refresh()}
    />
  );
}

/** 对齐 DSH 插件详情页风格的区块样式。 */
const styles = {
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  } as CSSProperties,
  sectionHead: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  } as CSSProperties,
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  } as CSSProperties,
  sectionTitle: {
    margin: 0,
    fontSize: 14,
    fontWeight: 500,
    lineHeight: '20px',
    color: 'var(--dsw-alias-label-primary)',
  } as CSSProperties,
  sectionHint: {
    margin: 0,
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-label-tertiary)',
  } as CSSProperties,
  statusMuted: {
    margin: 0,
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-label-tertiary)',
  } as CSSProperties,
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
    padding: '14px 16px',
    borderRadius: 'var(--dsw-radius-lg, 12px)',
    border: '0.5px solid var(--dsw-alias-border-l2)',
    background: 'var(--dsw-alias-bg-layer-2, transparent)',
  } as CSSProperties,
  notice: {
    margin: 0,
    padding: '8px 10px',
    borderRadius: 'var(--dsw-radius-md, 8px)',
    background: 'var(--dsw-alias-bg-module-platform, transparent)',
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-label-secondary)',
  } as CSSProperties,
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  } as CSSProperties,
  label: {
    fontSize: 13,
    fontWeight: 500,
    lineHeight: '20px',
    color: 'var(--dsw-alias-label-primary)',
  } as CSSProperties,
  inputBox: {
    display: 'flex',
    maxWidth: 320,
  } as CSSProperties,
  fieldHint: {
    margin: 0,
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-label-tertiary)',
  } as CSSProperties,
  footer: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  } as CSSProperties,
  saved: {
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-state-success-primary)',
  } as CSSProperties,
  errorRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-state-error-primary)',
  } as CSSProperties,
  errorText: {
    margin: 0,
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-state-error-primary)',
  } as CSSProperties,
};
