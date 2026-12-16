/**
 * 「上下文压缩配置」区块：嵌入「官方插件配置」面板首部，使用 DSH 原生 `Input` 与 `Button` 组件
 * 提供 `thresholdRatio`（默认 0.4）与 `retainRatio`（默认 0.05）的查看、校验与持久化保存。
 */
import { Button, IconRefreshOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { COMPACTION_CONFIG_PATH } from '../rows.ts';
import type { NS, PracticalToolKey } from './locales.ts';

/** 默认触发阈值比例。 */
export const DEFAULT_THRESHOLD_RATIO = 0.4;

/** 默认保留比例。 */
export const DEFAULT_RETAIN_RATIO = 0.05;

/** 压缩参数路由相对路径。 */
const COMPACTION_API = COMPACTION_CONFIG_PATH.replace(/^\//, '');

/** 阈值参数对。 */
export interface CompactionValues {
  readonly thresholdRatio: number;
  readonly retainRatio: number;
}

/** 路由返回载荷。 */
export interface CompactionPayload {
  readonly ok?: boolean;
  readonly available?: boolean;
  readonly writable?: boolean;
  readonly config?: CompactionValues;
  readonly defaults?: CompactionValues;
  readonly error?: string;
  readonly message?: string;
}

/** 面板对外的读写接口，测试可替换。 */
export interface CompactionConfigApi {
  read(): Promise<CompactionPayload>;
  save(values: CompactionValues): Promise<CompactionPayload>;
}

/** 路由错误码到文案键的映射。 */
const ERROR_KEY: Readonly<Record<string, PracticalToolKey>> = {
  'invalid-request': 'compactionConfig.error.invalid',
  unavailable: 'compactionConfig.error.unavailable',
  'apply-failed': 'compactionConfig.error.apply',
};

/**
 * 保存失败时对应的文案键。
 * @param code - 路由错误码。
 */
export function compactionErrorKey(code: string | undefined): PracticalToolKey {
  return (code === undefined ? undefined : ERROR_KEY[code]) ?? 'compactionConfig.error.unknown';
}

/**
 * 解析并校验用户在输入框填写的阈值字符串。
 * @param thresholdText - `thresholdRatio` 文本。
 * @param retainText - `retainRatio` 文本。
 * @returns 合法的数值对，或 `null`。
 */
export function parseDraftThresholds(
  thresholdText: string,
  retainText: string,
): CompactionValues | null {
  if (thresholdText.trim() === '' || retainText.trim() === '') return null;
  const thresholdRatio = Number(thresholdText.trim());
  const retainRatio = Number(retainText.trim());
  if (!Number.isFinite(thresholdRatio) || !Number.isFinite(retainRatio)) return null;
  if (thresholdRatio <= 0 || thresholdRatio > 1) return null;
  if (retainRatio <= 0 || retainRatio > 1) return null;
  if (retainRatio >= thresholdRatio) return null;
  return { thresholdRatio, retainRatio };
}

/** 路由失败时抛出的错误，附带结构化错误码。 */
export class CompactionConfigError extends Error {
  readonly code: string | undefined;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'CompactionConfigError';
    this.code = code;
  }
}

/** 同源请求封装。 */
async function request(url: string, init?: RequestInit): Promise<CompactionPayload> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
  });
  const payload = (await response.json().catch(() => null)) as CompactionPayload | null;
  if (payload === null) throw new CompactionConfigError(`HTTP ${response.status}`);
  if (!response.ok || payload.ok === false) {
    throw new CompactionConfigError(payload.message ?? `HTTP ${response.status}`, payload.error);
  }
  return payload;
}

/** 默认读写接口实现。 */
export const defaultCompactionConfigApi: CompactionConfigApi = {
  read: () => request(COMPACTION_API),
  save: (values) =>
    request(COMPACTION_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(values),
    }),
};

/** 面板显示状态。 */
export type CompactionPanelState = 'loading' | 'failed' | 'ready';

/** 展示组件属性。 */
export interface CompactionConfigViewProps {
  readonly t: TranslateNS<typeof NS>;
  readonly state: CompactionPanelState;
  readonly available: boolean;
  readonly writable: boolean;
  readonly thresholdDraft: string;
  readonly retainDraft: string;
  readonly busy: boolean;
  readonly saved: boolean;
  readonly error: PracticalToolKey | null;
  onThresholdChange(value: string): void;
  onRetainChange(value: string): void;
  onSave(): void;
  onRetry(): void;
}

/** 纯展示：「上下文压缩配置」分节标题、阈值输入框、保存按钮与状态反馈。 */
export function CompactionConfigView({
  t,
  state,
  available,
  writable,
  thresholdDraft,
  retainDraft,
  busy,
  saved,
  error,
  onThresholdChange,
  onRetainChange,
  onSave,
  onRetry,
}: CompactionConfigViewProps) {
  const inputsDisabled = busy || !available || !writable;
  const parsed = parseDraftThresholds(thresholdDraft, retainDraft);
  return (
    <section style={styles.section} data-compaction-config-panel="true">
      <div style={styles.sectionHead}>
        <h4 style={styles.sectionTitle}>{t('compactionConfig.title')}</h4>
        <p style={styles.sectionHint}>{t('compactionConfig.hint')}</p>
      </div>

      {state === 'loading' ? (
        <p style={styles.statusMuted}>{t('compactionConfig.loading')}</p>
      ) : null}

      {state === 'failed' ? (
        <div style={styles.errorRow} role="alert">
          <span>{t('compactionConfig.loadFailed')}</span>
          <Button
            variant="outline"
            size="sm"
            icon={<IconRefreshOutlineRegular size={13} />}
            onClick={onRetry}
          >
            {t('compactionConfig.retry')}
          </Button>
        </div>
      ) : null}

      {state === 'ready' ? (
        <div style={styles.card}>
          {!available ? (
            <p style={styles.notice} role="status">
              {t('compactionConfig.unavailable')}
            </p>
          ) : !writable ? (
            <p style={styles.notice} role="status">
              {t('compactionConfig.readOnly')}
            </p>
          ) : null}

          <div style={styles.fieldRow}>
            <div style={styles.field}>
              <label htmlFor="dsh-compaction-threshold-ratio" style={styles.label}>
                {t('compactionConfig.thresholdLabel')}
              </label>
              <div style={styles.inputBox}>
                <Input
                  id="dsh-compaction-threshold-ratio"
                  name="thresholdRatio"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="1"
                  value={thresholdDraft}
                  disabled={inputsDisabled}
                  aria-invalid={parsed === null && available && writable}
                  onChange={(event) => onThresholdChange(event.currentTarget.value)}
                />
              </div>
              <p style={styles.fieldHint}>{t('compactionConfig.thresholdHint')}</p>
            </div>

            <div style={styles.field}>
              <label htmlFor="dsh-compaction-retain-ratio" style={styles.label}>
                {t('compactionConfig.retainLabel')}
              </label>
              <div style={styles.inputBox}>
                <Input
                  id="dsh-compaction-retain-ratio"
                  name="retainRatio"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="0.99"
                  value={retainDraft}
                  disabled={inputsDisabled}
                  aria-invalid={parsed === null && available && writable}
                  onChange={(event) => onRetainChange(event.currentTarget.value)}
                />
              </div>
              <p style={styles.fieldHint}>{t('compactionConfig.retainHint')}</p>
            </div>
          </div>

          <div style={styles.footer}>
            <Button
              variant="primary"
              size="sm"
              data-compaction-save="true"
              disabled={inputsDisabled || parsed === null}
              onClick={onSave}
            >
              {busy ? t('compactionConfig.saving') : t('compactionConfig.save')}
            </Button>
            {saved ? (
              <span style={styles.saved} role="status" data-compaction-saved="true">
                {t('compactionConfig.saved')}
              </span>
            ) : null}
          </div>

          {parsed === null && available && writable ? (
            <p style={styles.errorText} role="alert">
              {t('compactionConfig.error.invalid')}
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
                {t('compactionConfig.retry')}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** 区块主体：加载当前压缩配置并提交保存。 */
export function CompactionConfigSection({
  t,
  api = defaultCompactionConfigApi,
}: {
  readonly t: TranslateNS<typeof NS>;
  readonly api?: CompactionConfigApi;
}) {
  const [state, setState] = useState<CompactionPanelState>('loading');
  const [available, setAvailable] = useState(true);
  const [writable, setWritable] = useState(true);
  const [thresholdDraft, setThresholdDraft] = useState(String(DEFAULT_THRESHOLD_RATIO));
  const [retainDraft, setRetainDraft] = useState(String(DEFAULT_RETAIN_RATIO));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<PracticalToolKey | null>(null);
  const live = useRef(true);

  const applyPayload = useCallback((payload: CompactionPayload) => {
    const config = payload.config ?? {
      thresholdRatio: DEFAULT_THRESHOLD_RATIO,
      retainRatio: DEFAULT_RETAIN_RATIO,
    };
    setAvailable(payload.available !== false);
    setWritable(payload.writable !== false);
    setThresholdDraft(String(config.thresholdRatio));
    setRetainDraft(String(config.retainRatio));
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
    const parsed = parseDraftThresholds(thresholdDraft, retainDraft);
    if (parsed === null) {
      setError('compactionConfig.error.invalid');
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
      setError(
        compactionErrorKey(failure instanceof CompactionConfigError ? failure.code : undefined),
      );
    } finally {
      if (live.current) setBusy(false);
    }
  }, [api, applyPayload, retainDraft, thresholdDraft]);

  return (
    <CompactionConfigView
      t={t}
      state={state}
      available={available}
      writable={writable}
      thresholdDraft={thresholdDraft}
      retainDraft={retainDraft}
      busy={busy}
      saved={saved}
      error={error}
      onThresholdChange={(value) => {
        setThresholdDraft(value);
        setSaved(false);
        setError(null);
      }}
      onRetainChange={(value) => {
        setRetainDraft(value);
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
  fieldRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: 16,
  } as CSSProperties,
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    minWidth: 0,
  } as CSSProperties,
  label: {
    fontSize: 13,
    fontWeight: 500,
    lineHeight: '20px',
    color: 'var(--dsw-alias-label-primary)',
  } as CSSProperties,
  inputBox: {
    display: 'flex',
    maxWidth: 220,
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
