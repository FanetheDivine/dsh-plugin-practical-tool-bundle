/**
 * 「小工具」行配置面板与客户端分包入口：在 Plugins 页行配置槽位
 * 使用宿主配置表单与 DSH 原生开关、按钮编辑重启按钮与清理会话按钮开关。
 */
import type { Context } from '@deepseek-ai/cordis';
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client';
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import { PLUGIN_NAME, ROW_IDS, ROW_STATUS_REFRESH_EVENT } from '../rows.ts';
import { NS } from './locales.ts';

/** 槽位键：本包 `widgets` 行的配置页。 */
export const WIDGETS_ROW_CONFIG_KEY = `${PLUGIN_NAME}#${ROW_IDS.widgets}`;

/** 配置面板的本地草稿。 */
export interface WidgetsConfigDraft {
  readonly restart: boolean;
  readonly sweeper: boolean;
}

/** 写入宿主配置命名空间的一项路径操作。 */
export interface WidgetsConfigOp {
  readonly op: 'set';
  readonly path: string[];
  readonly value: boolean;
}

/** 默认配置草稿：两个按钮开关全部开启。 */
export const DEFAULT_WIDGETS_DRAFT: WidgetsConfigDraft = {
  restart: true,
  sweeper: true,
};

/** 开关字段顺序。 */
const SWITCH_FIELDS = ['restart', 'sweeper'] as const;

/** 判断未知值是否为普通对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 从宿主配置值生成草稿，缺失与非法值按默认开启处理。
 * @param value - 宿主配置值快照。
 * @returns 规范化草稿。
 */
export function widgetsDraftFromConfig(value: unknown): WidgetsConfigDraft {
  if (!isRecord(value)) return { ...DEFAULT_WIDGETS_DRAFT };
  return {
    restart: value.restart !== false,
    sweeper: value.sweeper !== false,
  };
}

/**
 * 计算草稿相对基线的差异写入操作。
 * @param draft - 当前草稿。
 * @param baseline - 宿主当前生效值对应的草稿。
 * @returns 需要提交的路径操作列表。
 */
export function widgetsConfigOps(
  draft: WidgetsConfigDraft,
  baseline: WidgetsConfigDraft,
): WidgetsConfigOp[] {
  const ops: WidgetsConfigOp[] = [];
  for (const field of SWITCH_FIELDS) {
    if (draft[field] !== baseline[field]) {
      ops.push({ op: 'set', path: [field], value: draft[field] });
    }
  }
  return ops;
}

/** 面板样式，沿用宿主 `--dsw-*` 主题令牌。 */
const styles = {
  root: { display: 'flex', flexDirection: 'column', gap: 16, fontSize: 13 },
  notice: { margin: 0, fontSize: 12, color: 'var(--dsw-alias-state-warning-primary)' },
  muted: { margin: 0, fontSize: 12, color: 'var(--dsw-alias-label-tertiary)' },
  section: { display: 'flex', flexDirection: 'column', gap: 12 },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 24,
    padding: '4px 0',
  },
  text: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
  label: {
    fontSize: 13,
    fontWeight: 500,
    lineHeight: 1.5,
    color: 'var(--dsw-alias-label-primary)',
  },
  hint: { margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary)' },
  footer: { display: 'flex', alignItems: 'center', gap: 12 },
  error: { margin: 0, fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' },
  saved: { margin: 0, fontSize: 12, color: 'var(--dsw-alias-state-success-primary)' },
} satisfies Record<string, CSSProperties>;

/** 配置表单内部属性。 */
interface WidgetsConfigFormProps {
  readonly form: NonNullable<PluginConfigViewProps['form']>;
  readonly t: TranslateNS<typeof NS>;
}

/** 两个小工具按钮开关的宿主配置表单。 */
function WidgetsConfigForm({ form, t }: WidgetsConfigFormProps) {
  const snapshot = form.state;
  const [draft, setDraft] = useState<WidgetsConfigDraft>(() =>
    widgetsDraftFromConfig(snapshot.value),
  );
  const [baseline, setBaseline] = useState<WidgetsConfigDraft>(() =>
    widgetsDraftFromConfig(snapshot.value),
  );
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const revisionRef = useRef(snapshot.revision);

  useEffect(() => {
    if (revisionRef.current === snapshot.revision) return;
    revisionRef.current = snapshot.revision;
    const next = widgetsDraftFromConfig(snapshot.value);
    setBaseline(next);
    setDraft(next);
    setFailed(false);
  }, [snapshot.revision, snapshot.value]);

  const updateDraft = (patch: Partial<WidgetsConfigDraft>): void => {
    setDraft((previous) => ({ ...previous, ...patch }));
    setSaved(false);
    setFailed(false);
  };

  const ops = widgetsConfigOps(draft, baseline);
  const dirty = ops.length > 0;
  const disabled = !snapshot.writable || saving;

  const handleSave = (): void => {
    if (disabled || !dirty) return;
    setSaving(true);
    setFailed(false);
    setSaved(false);
    void form.mutate(ops, snapshot.revision).then(
      (accepted: boolean) => {
        setSaving(false);
        if (accepted) {
          setBaseline(draft);
          setSaved(true);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event(ROW_STATUS_REFRESH_EVENT));
          }
        } else {
          setFailed(true);
        }
      },
      () => {
        setSaving(false);
        setFailed(true);
      },
    );
  };

  return (
    <div style={styles.root} data-widgets-config="true">
      {!snapshot.writable ? (
        <p style={styles.notice} role="status">
          {t('widgets.readOnly')}
        </p>
      ) : null}
      <div style={styles.section}>
        {SWITCH_FIELDS.map((field) => (
          <div key={field} style={styles.row}>
            <div style={styles.text}>
              <span style={styles.label}>{t(`widgets.${field}.label`)}</span>
              <p style={styles.hint}>{t(`widgets.${field}.hint`)}</p>
            </div>
            <Switch
              checked={draft[field]}
              disabled={disabled}
              label={t(`widgets.${field}.label`)}
              onChange={(next) => updateDraft({ [field]: next })}
            />
          </div>
        ))}
      </div>
      <div style={styles.footer}>
        <Button variant="primary" size="sm" disabled={disabled || !dirty} onClick={handleSave}>
          {saving ? t('widgets.saving') : t('widgets.save')}
        </Button>
        {failed ? (
          <p style={styles.error} role="alert">
            {t('widgets.saveFailed')}
          </p>
        ) : null}
        {saved && !dirty ? (
          <p style={styles.saved} role="status">
            {t('widgets.saved')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** 配置面板属性。 */
export interface WidgetsConfigPanelProps extends PluginConfigViewProps {
  readonly t: TranslateNS<typeof NS>;
}

/**
 * Plugins 页「小工具」行配置面板入口。
 * @param props - 视图模式、宿主配置表单与翻译函数。
 */
export function WidgetsConfigPanel(props: WidgetsConfigPanelProps) {
  if (props.view === 'summary') return <span>{props.t('widgets.summary')}</span>;
  const form = props.form;
  if (form === undefined || form.state.status === 'loading') {
    return <p style={styles.muted}>{props.t('widgets.loading')}</p>;
  }
  if (form.state.status === 'unavailable') {
    return <p style={styles.muted}>{props.t('widgets.unavailable')}</p>;
  }
  return <WidgetsConfigForm form={form} t={props.t} />;
}

/**
 * 把「小工具」配置面板注册到 Plugins 页行配置槽位。
 * @param ctx - 前端上下文。
 */
export function installWidgets(ctx: Context): void {
  ctx.effect(
    () =>
      ctx.slots.inject('plugins.row.config', () =>
        ctx.slots.register(
          { name: 'plugins.row.config', key: WIDGETS_ROW_CONFIG_KEY, locale: NS },
          WidgetsConfigPanel,
        ),
      ),
    'widgets: row config',
  );
}
