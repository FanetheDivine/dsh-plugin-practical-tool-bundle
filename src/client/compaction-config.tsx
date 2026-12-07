/**
 * 「配置压缩参数」面板：为本包 `compaction-config` 行（`@deepseek-ai/dsh-compaction-basic`）
 * 提供 `thresholdRatio`（默认 0.4）与 `retainRatio`（默认 0.05）的图形化查看、校验、保存与恢复默认。
 */
import type { Context } from '@deepseek-ai/cordis';
// Type-only：拉取 plugins.row.config 槽位声明与其 owner props。
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client';
// Type-only：拉取 ctx.slots 服务。
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { COMPACTION_CONFIG_PATH, PLUGIN_NAME, ROW_IDS } from '../rows.ts';
import { NS, type PracticalToolKey } from './locales.ts';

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
  reset(): Promise<CompactionPayload>;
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
  reset: () =>
    request(COMPACTION_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reset: true }),
    }),
};

/** 面板属性。 */
export interface CompactionConfigPanelProps extends PluginConfigViewProps {
  readonly t: TranslateNS<typeof NS>;
}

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
  onReset(): void;
  onRetry(): void;
}

/** 纯展示：「配置压缩参数」标题、说明、阈值输入框、保存与恢复默认按钮及状态提示。 */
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
  onReset,
  onRetry,
}: CompactionConfigViewProps) {
  const inputsDisabled = busy || !available || !writable;
  const parsed = parseDraftThresholds(thresholdDraft, retainDraft);
  return (
    <div style={styles.panel} data-compaction-config-panel>
      <div style={styles.heading}>{t('compactionConfig.title')}</div>
      <div style={styles.hint}>{t('compactionConfig.hint')}</div>
      {state === 'loading' ? <div style={styles.hint}>{t('compactionConfig.loading')}</div> : null}
      {state === 'failed' ? (
        <div style={styles.error}>
          <span>{t('compactionConfig.loadFailed')}</span>
          <button type="button" style={styles.secondaryButton} onClick={onRetry}>
            {t('compactionConfig.retry')}
          </button>
        </div>
      ) : null}
      {state === 'ready' ? (
        <>
          {!available ? (
            <div style={styles.notice}>{t('compactionConfig.unavailable')}</div>
          ) : !writable ? (
            <div style={styles.notice}>{t('compactionConfig.readOnly')}</div>
          ) : null}
          <div style={styles.field}>
            <label htmlFor="dsh-compaction-threshold-ratio" style={styles.label}>
              {t('compactionConfig.thresholdLabel')}
            </label>
            <input
              id="dsh-compaction-threshold-ratio"
              name="thresholdRatio"
              type="number"
              step="0.01"
              min="0.01"
              max="1"
              value={thresholdDraft}
              disabled={inputsDisabled}
              onChange={(event) => onThresholdChange(event.currentTarget.value)}
              style={styles.input}
            />
            <span style={styles.detail}>{t('compactionConfig.thresholdHint')}</span>
          </div>
          <div style={styles.field}>
            <label htmlFor="dsh-compaction-retain-ratio" style={styles.label}>
              {t('compactionConfig.retainLabel')}
            </label>
            <input
              id="dsh-compaction-retain-ratio"
              name="retainRatio"
              type="number"
              step="0.01"
              min="0.01"
              max="0.99"
              value={retainDraft}
              disabled={inputsDisabled}
              onChange={(event) => onRetainChange(event.currentTarget.value)}
              style={styles.input}
            />
            <span style={styles.detail}>{t('compactionConfig.retainHint')}</span>
          </div>
          <div style={styles.actions}>
            <button
              type="button"
              data-compaction-save
              disabled={inputsDisabled || parsed === null}
              onClick={onSave}
              style={{
                ...styles.primaryButton,
                ...(inputsDisabled || parsed === null ? styles.buttonDisabled : {}),
              }}
            >
              {busy ? t('compactionConfig.saving') : t('compactionConfig.save')}
            </button>
            <button
              type="button"
              data-compaction-reset
              disabled={inputsDisabled}
              onClick={onReset}
              style={{
                ...styles.secondaryButton,
                ...(inputsDisabled ? styles.buttonDisabled : {}),
              }}
            >
              {t('compactionConfig.reset')}
            </button>
          </div>
          {parsed === null && available && writable ? (
            <div style={styles.error} role="alert">
              {t('compactionConfig.error.invalid')}
            </div>
          ) : null}
          {saved ? (
            <div style={styles.saved} role="status" data-compaction-saved>
              {t('compactionConfig.saved')}
            </div>
          ) : null}
          {error === null ? null : (
            <div style={styles.error} role="alert">
              <span>{t(error)}</span>
              <button type="button" style={styles.secondaryButton} onClick={onRetry}>
                {t('compactionConfig.retry')}
              </button>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

/** 面板主体：加载当前配置并提交保存/恢复默认。 */
export function CompactionConfigBody({
  t,
  api = defaultCompactionConfigApi,
}: {
  t: TranslateNS<typeof NS>;
  api?: CompactionConfigApi;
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

  const onReset = useCallback(async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const payload = await api.reset();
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
  }, [api, applyPayload]);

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
      onReset={() => void onReset()}
      onRetry={() => void refresh()}
    />
  );
}

/** 槽位组件：summary 返回一句话简介，page 渲染完整配置面板。 */
export function CompactionConfigPanel({
  t,
  view,
  api = defaultCompactionConfigApi,
}: CompactionConfigPanelProps & { readonly api?: CompactionConfigApi }) {
  if (view === 'summary') return <span>{t('compactionConfig.summary')}</span>;
  return <CompactionConfigBody t={t} api={api} />;
}

/** 面板样式。 */
const styles = {
  panel: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    padding: '4px 0 8px',
    color: 'var(--dsw-alias-label-primary)',
    fontSize: 13,
  } as CSSProperties,
  heading: {
    fontSize: 15,
    fontWeight: 600,
    lineHeight: 1.4,
  } as CSSProperties,
  hint: {
    color: 'var(--dsw-alias-label-secondary)',
    lineHeight: 1.6,
  } as CSSProperties,
  notice: {
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid var(--dsw-alias-border-l1)',
    background: 'var(--dsw-alias-bg-layer-2, transparent)',
    fontSize: 12,
    lineHeight: 1.5,
  } as CSSProperties,
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    paddingTop: 8,
    borderTop: '1px solid var(--dsw-alias-border-l1)',
  } as CSSProperties,
  label: {
    fontWeight: 500,
    lineHeight: 1.5,
  } as CSSProperties,
  input: {
    width: 180,
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid var(--dsw-alias-border-l1)',
    background: 'var(--dsw-alias-bg-layer-1, transparent)',
    color: 'var(--dsw-alias-label-primary)',
    font: 'inherit',
  } as CSSProperties,
  detail: {
    color: 'var(--dsw-alias-label-secondary)',
    fontSize: 12,
    lineHeight: 1.5,
  } as CSSProperties,
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
  } as CSSProperties,
  primaryButton: {
    border: 'none',
    borderRadius: 8,
    padding: '6px 14px',
    background: 'var(--dsw-alias-brand-primary, #4c6ef5)',
    color: '#ffffff',
    font: 'inherit',
    fontWeight: 500,
    cursor: 'pointer',
  } as CSSProperties,
  secondaryButton: {
    border: '1px solid var(--dsw-alias-border-l1)',
    borderRadius: 8,
    padding: '5px 12px',
    background: 'transparent',
    color: 'var(--dsw-alias-label-primary)',
    font: 'inherit',
    cursor: 'pointer',
  } as CSSProperties,
  buttonDisabled: {
    opacity: 0.45,
    cursor: 'not-allowed',
  } as CSSProperties,
  saved: {
    color: 'var(--dsw-alias-state-success-primary, #2b8a3e)',
    fontSize: 12,
    lineHeight: 1.5,
  } as CSSProperties,
  error: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    color: 'var(--dsw-alias-state-error-primary, #c92a2a)',
    fontSize: 12,
    lineHeight: 1.5,
  } as CSSProperties,
};

/** 槽位键：本包 `compaction-config` 行的配置页。 */
export const COMPACTION_ROW_CONFIG_KEY = `${PLUGIN_NAME}#${ROW_IDS.compactionConfig}`;

/**
 * 把「配置压缩参数」面板注册到 Plugins 页的行配置槽位。
 * @param ctx - 前端上下文。
 */
export function installCompactionConfig(ctx: Context): void {
  ctx.effect(
    () =>
      ctx.slots.inject('plugins.row.config', () =>
        ctx.slots.register(
          { name: 'plugins.row.config', key: COMPACTION_ROW_CONFIG_KEY, locale: NS },
          CompactionConfigPanel,
        ),
      ),
    'compaction-config: row config',
  );
}
