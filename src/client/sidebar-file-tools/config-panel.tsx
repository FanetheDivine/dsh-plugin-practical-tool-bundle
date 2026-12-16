/**
 * 「文件能力增强」插件行配置面板：挂载在 `plugins.row.config` 槽位，
 * 使用 DSH 原生 `Input` 与 `Button` 提供右侧文本预览与编辑正文字号的查看、校验与保存。
 */
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client';
import { Button, IconRefreshOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives';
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

/** 纯展示组件属性。 */
export interface SidebarFileToolsConfigViewProps {
  readonly t: TranslateNS<typeof NS>;
  readonly state: PanelState;
  readonly available: boolean;
  readonly writable: boolean;
  readonly draft: string;
  readonly busy: boolean;
  readonly saved: boolean;
  readonly error: PracticalToolKey | null;
  onDraftChange(value: string): void;
  onSave(): void;
  onRetry(): void;
}

/** 纯展示：字号输入框、保存按钮与状态反馈，不含重复标题、步进加减号与恢复默认。 */
export function SidebarFileToolsConfigView({
  t,
  state,
  available,
  writable,
  draft,
  busy,
  saved,
  error,
  onDraftChange,
  onSave,
  onRetry,
}: SidebarFileToolsConfigViewProps) {
  const canEdit = available && writable && !busy;
  const parsedDraft = parseFontSizeDraft(draft);

  return (
    <div style={styles.root} data-sft-config-panel="true">
      {state === 'loading' ? (
        <p style={styles.statusMuted}>{t('sidebarFileTools.config.loading')}</p>
      ) : null}

      {state === 'error' ? (
        <div style={styles.errorRow} role="alert">
          <span>{t(error ?? 'sidebarFileTools.config.loadFailed')}</span>
          <Button
            variant="outline"
            size="sm"
            icon={<IconRefreshOutlineRegular size={13} />}
            onClick={onRetry}
          >
            {t('sidebarFileTools.config.retry')}
          </Button>
        </div>
      ) : null}

      {state === 'ready' ? (
        <div style={styles.card}>
          {!available ? (
            <p style={styles.notice} role="status">
              {t('sidebarFileTools.config.unavailable')}
            </p>
          ) : !writable ? (
            <p style={styles.notice} role="status">
              {t('sidebarFileTools.config.readOnly')}
            </p>
          ) : null}

          <div style={styles.field}>
            <label htmlFor="dsh-sft-font-size" style={styles.label}>
              {t('sidebarFileTools.config.fontSizeLabel')}
            </label>
            <div style={styles.inputBox}>
              <Input
                id="dsh-sft-font-size"
                type="number"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                step={1}
                placeholder={t('sidebarFileTools.config.placeholder')}
                value={draft}
                disabled={!canEdit}
                aria-invalid={parsedDraft === undefined && available && writable}
                data-sft-font-input="true"
                onChange={(event) => onDraftChange(event.currentTarget.value)}
              />
            </div>
            <p style={styles.fieldHint}>{t('sidebarFileTools.config.fontSizeHint')}</p>
          </div>

          <div style={styles.footer}>
            <Button
              variant="primary"
              size="sm"
              disabled={!canEdit || parsedDraft === undefined}
              data-sft-font-save="true"
              onClick={onSave}
            >
              {busy ? t('sidebarFileTools.config.saving') : t('sidebarFileTools.config.save')}
            </Button>
            {saved ? (
              <span style={styles.saved} role="status" data-sft-font-saved="true">
                {t('sidebarFileTools.config.saved')}
              </span>
            ) : null}
          </div>

          {parsedDraft === undefined && available && writable ? (
            <p style={styles.errorText} role="alert" data-sft-font-error="true">
              {t('sidebarFileTools.config.error.invalid')}
            </p>
          ) : error === null ? null : (
            <div style={styles.errorRow} role="alert" data-sft-font-error="true">
              <span>{t(error)}</span>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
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

  return (
    <SidebarFileToolsConfigView
      t={t}
      state={state}
      available={available}
      writable={writable}
      draft={draft}
      busy={busy}
      saved={saved}
      error={error}
      onDraftChange={(value) => {
        setDraft(value);
        setSaved(false);
        setError(null);
      }}
      onSave={() => void handleSave()}
      onRetry={() => void load()}
    />
  );
}

/** 挂载到 `plugins.row.config` 的配置面板入口组件。 */
export function SidebarFileToolsConfigPanel({
  t,
  view,
}: Partial<PluginConfigViewProps> & { readonly t: TranslateNS<typeof NS> }) {
  if (view === 'summary') return <span>{t('sidebarFileTools.config.summary')}</span>;
  return <SidebarFileToolsConfigBody t={t} />;
}

/** 对齐 DSH 插件详情页风格的样式表。 */
const styles = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    padding: '4px 0 12px',
    color: 'var(--dsw-alias-label-primary)',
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
