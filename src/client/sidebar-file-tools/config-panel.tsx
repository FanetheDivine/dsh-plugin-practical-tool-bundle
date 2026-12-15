/**
 * 「右侧文件栏增强」插件行配置面板：挂载在 `plugins.row.config` 槽位，
 * 提供右侧文本预览与编辑正文字号配置、步进微调、保存与恢复默认。
 */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { PLUGIN_NAME, ROW_IDS } from '../../rows.ts';
import type { NS, PracticalToolKey } from '../locales.ts';
import {
  applyFontSizeStyle,
  defaultSidebarFileToolsConfigApi,
  isValidFontSize,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  parseFontSizeDraft,
  type SidebarFileToolsConfigApi,
  type SidebarFileToolsConfigPayload,
} from './font-size.ts';

/** 槽位键：本包 `sidebar-file-tools` 行的配置页。 */
export const SIDEBAR_FILE_TOOLS_ROW_CONFIG_KEY = `${PLUGIN_NAME}#${ROW_IDS.sidebarFileTools}`;

/** 配置面板加载状态。 */
type PanelState = 'loading' | 'ready' | 'error';

/** 把配置接口错误码映射为前端字典键。 */
export function mapConfigErrorKey(code: string | undefined): PracticalToolKey {
  switch (code) {
    case 'invalid-request':
      return 'sidebarFileTools.config.error.invalid';
    case 'unavailable':
      return 'sidebarFileTools.config.error.unavailable';
    case 'apply-failed':
      return 'sidebarFileTools.config.error.apply';
    default:
      return 'sidebarFileTools.config.error.unknown';
  }
}

/** 根据当前草稿与步进方向计算下一个合法字号文本。 */
export function stepFontSizeDraft(draft: string, delta: -1 | 1): string {
  const parsed = parseFontSizeDraft(draft);
  const base = typeof parsed === 'number' ? parsed : 14;
  const clamped = Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, base + delta));
  return String(clamped);
}

/** 字号配置表单主体，支持单测注入桩 API。 */
export function SidebarFileToolsConfigBody({
  t,
  api = defaultSidebarFileToolsConfigApi,
}: {
  readonly t: TranslateNS<typeof NS>;
  readonly api?: SidebarFileToolsConfigApi;
}) {
  const [state, setState] = useState<PanelState>('loading');
  const [available, setAvailable] = useState(true);
  const [writable, setWritable] = useState(true);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<PracticalToolKey | null>(null);
  const live = useRef(true);

  const applyPayload = useCallback((payload: SidebarFileToolsConfigPayload) => {
    const raw = payload.config?.fontSize ?? null;
    const valid = isValidFontSize(raw) ? raw : null;
    setAvailable(payload.available !== false);
    setWritable(payload.writable !== false);
    setDraft(valid === null ? '' : String(valid));
    applyFontSizeStyle(valid);
  }, []);

  const load = useCallback(async () => {
    setState('loading');
    setError(null);
    try {
      const payload = await api.read();
      if (!live.current) return;
      if (payload.ok === false) {
        setState('error');
        setError('sidebarFileTools.config.loadFailed');
        return;
      }
      applyPayload(payload);
      setState('ready');
    } catch {
      if (!live.current) return;
      setState('error');
      setError('sidebarFileTools.config.loadFailed');
    }
  }, [api, applyPayload]);

  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
  }, [load]);

  const handleSave = useCallback(async () => {
    const parsed = parseFontSizeDraft(draft);
    if (parsed === undefined) {
      setError('sidebarFileTools.config.error.invalid');
      return;
    }
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const payload = await api.save(parsed);
      if (!live.current) return;
      if (payload.ok === false) {
        setError(mapConfigErrorKey(payload.error));
        return;
      }
      applyPayload(payload);
      setSaved(true);
    } catch {
      if (!live.current) return;
      setError('sidebarFileTools.config.error.unknown');
    } finally {
      if (live.current) setBusy(false);
    }
  }, [api, applyPayload, draft]);

  const handleReset = useCallback(async () => {
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const payload = await api.reset();
      if (!live.current) return;
      if (payload.ok === false) {
        setError(mapConfigErrorKey(payload.error));
        return;
      }
      applyPayload(payload);
      setSaved(true);
    } catch {
      if (!live.current) return;
      setError('sidebarFileTools.config.error.unknown');
    } finally {
      if (live.current) setBusy(false);
    }
  }, [api, applyPayload]);

  const canEdit = available && writable && !busy;

  return (
    <div style={styles.root} data-sft-config-panel="true">
      <div style={styles.header}>
        <h3 style={styles.title}>{t('sidebarFileTools.config.title')}</h3>
        <p style={styles.hint}>{t('sidebarFileTools.config.hint')}</p>
      </div>

      {state === 'loading' ? (
        <p style={styles.hint}>{t('sidebarFileTools.config.loading')}</p>
      ) : null}

      {state === 'error' ? (
        <div style={styles.error} role="alert">
          <span>{t(error ?? 'sidebarFileTools.config.loadFailed')}</span>
          <button type="button" style={styles.secondaryButton} onClick={() => void load()}>
            {t('sidebarFileTools.config.retry')}
          </button>
        </div>
      ) : null}

      {state === 'ready' ? (
        <>
          {!available ? (
            <p style={styles.notice}>{t('sidebarFileTools.config.unavailable')}</p>
          ) : !writable ? (
            <p style={styles.notice}>{t('sidebarFileTools.config.readOnly')}</p>
          ) : null}

          <label style={styles.field}>
            <span style={styles.label}>{t('sidebarFileTools.config.fontSizeLabel')}</span>
            <div style={styles.inputRow}>
              <button
                type="button"
                style={styles.stepButton}
                disabled={!canEdit}
                data-sft-font-dec="true"
                onClick={() => {
                  setDraft((cur) => stepFontSizeDraft(cur, -1));
                  setSaved(false);
                  setError(null);
                }}
              >
                -
              </button>
              <input
                type="number"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                step={1}
                placeholder={t('sidebarFileTools.config.placeholder')}
                value={draft}
                disabled={!canEdit}
                data-sft-font-input="true"
                style={styles.input}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setSaved(false);
                  setError(null);
                }}
              />
              <button
                type="button"
                style={styles.stepButton}
                disabled={!canEdit}
                data-sft-font-inc="true"
                onClick={() => {
                  setDraft((cur) => stepFontSizeDraft(cur, 1));
                  setSaved(false);
                  setError(null);
                }}
              >
                +
              </button>
            </div>
            <span style={styles.fieldHint}>{t('sidebarFileTools.config.fontSizeHint')}</span>
          </label>

          <div style={styles.actions}>
            <button
              type="button"
              style={styles.primaryButton}
              disabled={!canEdit}
              data-sft-font-save="true"
              onClick={() => void handleSave()}
            >
              {busy ? t('sidebarFileTools.config.saving') : t('sidebarFileTools.config.save')}
            </button>
            <button
              type="button"
              style={styles.secondaryButton}
              disabled={!canEdit}
              data-sft-font-reset="true"
              onClick={() => void handleReset()}
            >
              {t('sidebarFileTools.config.reset')}
            </button>
          </div>

          {saved ? (
            <div style={styles.saved} role="status" data-sft-font-saved="true">
              {t('sidebarFileTools.config.saved')}
            </div>
          ) : null}

          {error === null ? null : (
            <div style={styles.error} role="alert" data-sft-font-error="true">
              <span>{t(error)}</span>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

/** 挂载到 `plugins.row.config` 的配置面板入口组件。 */
export function SidebarFileToolsConfigPanel({ t }: { readonly t: TranslateNS<typeof NS> }) {
  return <SidebarFileToolsConfigBody t={t} />;
}

/** 对齐宿主与 `compaction-config` 面板风格的样式表。 */
const styles = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
    maxWidth: 460,
    padding: '4px 0',
  } as CSSProperties,
  header: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  } as CSSProperties,
  title: {
    margin: 0,
    fontSize: 15,
    fontWeight: 600,
    color: 'var(--dsw-color-text-primary, inherit)',
  } as CSSProperties,
  hint: {
    margin: 0,
    fontSize: 12,
    lineHeight: 1.5,
    color: 'var(--dsw-color-text-secondary, #666)',
  } as CSSProperties,
  notice: {
    margin: 0,
    padding: '8px 10px',
    borderRadius: 8,
    fontSize: 12,
    background: 'var(--dsw-color-surface-secondary, rgba(127,127,127,0.08))',
    color: 'var(--dsw-color-text-secondary, inherit)',
  } as CSSProperties,
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  } as CSSProperties,
  label: {
    fontSize: 13,
    fontWeight: 500,
    color: 'var(--dsw-color-text-primary, inherit)',
  } as CSSProperties,
  inputRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  } as CSSProperties,
  input: {
    width: 140,
    height: 32,
    padding: '0 10px',
    borderRadius: 8,
    border: '1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.28))',
    background: 'var(--dsw-color-surface-primary, transparent)',
    color: 'var(--dsw-color-text-primary, inherit)',
    fontSize: 13,
  } as CSSProperties,
  stepButton: {
    width: 32,
    height: 32,
    borderRadius: 8,
    border: '1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.28))',
    background: 'transparent',
    color: 'var(--dsw-color-text-primary, inherit)',
    fontSize: 15,
    cursor: 'pointer',
  } as CSSProperties,
  fieldHint: {
    fontSize: 12,
    lineHeight: 1.5,
    color: 'var(--dsw-color-text-tertiary, #888)',
  } as CSSProperties,
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  } as CSSProperties,
  primaryButton: {
    height: 32,
    padding: '0 14px',
    borderRadius: 8,
    border: 'none',
    background: 'var(--dsw-color-accent-primary, #3e5ce6)',
    color: '#ffffff',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  } as CSSProperties,
  secondaryButton: {
    height: 32,
    padding: '0 14px',
    borderRadius: 8,
    border: '1px solid var(--dsw-color-border-subtle, rgba(127,127,127,0.28))',
    background: 'transparent',
    color: 'var(--dsw-color-text-primary, inherit)',
    fontSize: 13,
    cursor: 'pointer',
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
