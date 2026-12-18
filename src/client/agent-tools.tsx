/**
 * 「优化Agent工具」行配置面板与客户端分包入口：在 Plugins 页行配置槽位
 * 使用宿主配置表单与 DSH 原生开关、输入框、按钮编辑三个能力开关与可选 Git Bash 路径。
 */
import type { Context } from '@deepseek-ai/cordis';
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client';
import { Button, Input, Switch } from '@deepseek-ai/dsh-client-ui-primitives';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';

import { PLUGIN_NAME, ROW_IDS } from '../rows.ts';
import { NS } from './locales.ts';

/** 槽位键：本包 `agent-tools` 行的配置页。 */
export const AGENT_TOOLS_ROW_CONFIG_KEY = `${PLUGIN_NAME}#${ROW_IDS.agentTools}`;

/** 配置面板的本地草稿。 */
export interface AgentToolsConfigDraft {
  readonly slimToolSchema: boolean;
  readonly jobBackgroundWait: boolean;
  readonly bashInsteadOfPwsh: boolean;
  readonly changeWorkdir: boolean;
  readonly bashPath: string;
}

/** 写入宿主配置命名空间的一项路径操作。 */
export type AgentToolsConfigOp =
  | { readonly op: 'set'; readonly path: string[]; readonly value: boolean | string }
  | { readonly op: 'unset'; readonly path: string[] };

/** 默认配置草稿：四个开关开启、路径为空。 */
export const DEFAULT_AGENT_TOOLS_DRAFT: AgentToolsConfigDraft = {
  slimToolSchema: true,
  jobBackgroundWait: true,
  bashInsteadOfPwsh: true,
  changeWorkdir: true,
  bashPath: '',
};

/** 判断未知值是否为普通对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 从宿主配置值生成草稿，缺失开关按默认开启处理。
 * @param value - 宿主配置值快照。
 * @returns 规范化草稿。
 */
export function agentToolsDraftFromConfig(value: unknown): AgentToolsConfigDraft {
  if (!isRecord(value)) return { ...DEFAULT_AGENT_TOOLS_DRAFT };
  return {
    slimToolSchema: value.slimToolSchema !== false,
    jobBackgroundWait: value.jobBackgroundWait !== false,
    bashInsteadOfPwsh: value.bashInsteadOfPwsh !== false,
    changeWorkdir: value.changeWorkdir !== false,
    bashPath: typeof value.bashPath === 'string' ? value.bashPath : '',
  };
}

/**
 * 计算草稿相对基线的差异写入操作。
 * @param draft - 当前草稿。
 * @param baseline - 宿主当前生效值对应的草稿。
 * @returns 需要提交的路径操作列表。
 */
export function agentToolsConfigOps(
  draft: AgentToolsConfigDraft,
  baseline: AgentToolsConfigDraft,
): AgentToolsConfigOp[] {
  const ops: AgentToolsConfigOp[] = [];
  for (const field of [
    'slimToolSchema',
    'jobBackgroundWait',
    'bashInsteadOfPwsh',
    'changeWorkdir',
  ] as const) {
    if (draft[field] !== baseline[field]) {
      ops.push({ op: 'set', path: [field], value: draft[field] });
    }
  }
  const nextPath = draft.bashPath.trim();
  const currentPath = baseline.bashPath.trim();
  if (nextPath !== currentPath) {
    ops.push(
      nextPath === ''
        ? { op: 'unset', path: ['bashPath'] }
        : { op: 'set', path: ['bashPath'], value: nextPath },
    );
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
  field: { display: 'flex', flexDirection: 'column', gap: 6 },
  footer: { display: 'flex', alignItems: 'center', gap: 12 },
  error: { margin: 0, fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' },
  saved: { margin: 0, fontSize: 12, color: 'var(--dsw-alias-state-success-primary)' },
} satisfies Record<string, CSSProperties>;

/** 配置表单内部属性。 */
interface AgentToolsConfigFormProps {
  readonly form: NonNullable<PluginConfigViewProps['form']>;
  readonly t: TranslateNS<typeof NS>;
}

/** 可写状态下的三个能力开关与 Git Bash 路径表单。 */
function AgentToolsConfigForm({ form, t }: AgentToolsConfigFormProps) {
  const snapshot = form.state;
  const [draft, setDraft] = useState<AgentToolsConfigDraft>(() =>
    agentToolsDraftFromConfig(snapshot.value),
  );
  const [baseline, setBaseline] = useState<AgentToolsConfigDraft>(() =>
    agentToolsDraftFromConfig(snapshot.value),
  );
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const revisionRef = useRef(snapshot.revision);
  const bashPathId = useId();
  const bashPathHintId = useId();

  useEffect(() => {
    if (revisionRef.current === snapshot.revision) return;
    revisionRef.current = snapshot.revision;
    const next = agentToolsDraftFromConfig(snapshot.value);
    setBaseline(next);
    setDraft(next);
    setFailed(false);
  }, [snapshot.revision, snapshot.value]);

  const updateDraft = (patch: Partial<AgentToolsConfigDraft>): void => {
    setDraft((previous) => ({ ...previous, ...patch }));
    setSaved(false);
    setFailed(false);
  };

  const ops = agentToolsConfigOps(draft, baseline);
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
          const next = { ...draft, bashPath: draft.bashPath.trim() };
          setDraft(next);
          setBaseline(next);
          setSaved(true);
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
    <div style={styles.root} data-agent-tools-config="true">
      {!snapshot.writable ? (
        <p style={styles.notice} role="status">
          {t('agentTools.readOnly')}
        </p>
      ) : null}
      <div style={styles.section}>
        <div style={styles.row}>
          <div style={styles.text}>
            <span style={styles.label}>{t('agentTools.slimToolSchema.label')}</span>
            <p style={styles.hint}>{t('agentTools.slimToolSchema.hint')}</p>
          </div>
          <Switch
            checked={draft.slimToolSchema}
            disabled={disabled}
            label={t('agentTools.slimToolSchema.label')}
            onChange={(next) => updateDraft({ slimToolSchema: next })}
          />
        </div>
        <div style={styles.row}>
          <div style={styles.text}>
            <span style={styles.label}>{t('agentTools.jobBackgroundWait.label')}</span>
            <p style={styles.hint}>{t('agentTools.jobBackgroundWait.hint')}</p>
          </div>
          <Switch
            checked={draft.jobBackgroundWait}
            disabled={disabled}
            label={t('agentTools.jobBackgroundWait.label')}
            onChange={(next) => updateDraft({ jobBackgroundWait: next })}
          />
        </div>
        <div style={styles.row}>
          <div style={styles.text}>
            <span style={styles.label}>{t('agentTools.bashInsteadOfPwsh.label')}</span>
            <p style={styles.hint}>{t('agentTools.bashInsteadOfPwsh.hint')}</p>
          </div>
          <Switch
            checked={draft.bashInsteadOfPwsh}
            disabled={disabled}
            label={t('agentTools.bashInsteadOfPwsh.label')}
            onChange={(next) => updateDraft({ bashInsteadOfPwsh: next })}
          />
        </div>
        <div style={styles.row}>
          <div style={styles.text}>
            <span style={styles.label}>{t('agentTools.changeWorkdir.label')}</span>
            <p style={styles.hint}>{t('agentTools.changeWorkdir.hint')}</p>
          </div>
          <Switch
            checked={draft.changeWorkdir}
            disabled={disabled}
            label={t('agentTools.changeWorkdir.label')}
            onChange={(next) => updateDraft({ changeWorkdir: next })}
          />
        </div>
      </div>
      <div style={styles.field}>
        <label htmlFor={bashPathId} style={styles.label}>
          {t('agentTools.bashPath.label')}
        </label>
        <Input
          id={bashPathId}
          value={draft.bashPath}
          placeholder={t('agentTools.bashPath.placeholder')}
          disabled={disabled}
          aria-describedby={bashPathHintId}
          onChange={(event) => updateDraft({ bashPath: event.target.value })}
        />
        <p id={bashPathHintId} style={styles.hint}>
          {t('agentTools.bashPath.hint')}
        </p>
      </div>
      <div style={styles.footer}>
        <Button variant="primary" size="sm" disabled={disabled || !dirty} onClick={handleSave}>
          {saving ? t('agentTools.saving') : t('agentTools.save')}
        </Button>
        {failed ? (
          <p style={styles.error} role="alert">
            {t('agentTools.saveFailed')}
          </p>
        ) : null}
        {saved && !dirty ? (
          <p style={styles.saved} role="status">
            {t('agentTools.saved')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** 配置面板属性。 */
export interface AgentToolsConfigPanelProps extends PluginConfigViewProps {
  readonly t: TranslateNS<typeof NS>;
}

/**
 * Plugins 页「优化Agent工具」行配置面板入口。
 * @param props - 视图模式、宿主配置表单与翻译函数。
 */
export function AgentToolsConfigPanel(props: AgentToolsConfigPanelProps) {
  if (props.view === 'summary') return <span>{props.t('agentTools.summary')}</span>;
  const form = props.form;
  if (form === undefined || form.state.status === 'loading') {
    return <p style={styles.muted}>{props.t('agentTools.loading')}</p>;
  }
  if (form.state.status === 'unavailable') {
    return <p style={styles.muted}>{props.t('agentTools.unavailable')}</p>;
  }
  return <AgentToolsConfigForm form={form} t={props.t} />;
}

/**
 * 把「优化Agent工具」配置面板注册到 Plugins 页行配置槽位。
 * @param ctx - 前端上下文。
 */
export function installAgentTools(ctx: Context): void {
  ctx.effect(
    () =>
      ctx.slots.inject('plugins.row.config', () =>
        ctx.slots.register(
          { name: 'plugins.row.config', key: AGENT_TOOLS_ROW_CONFIG_KEY, locale: NS },
          AgentToolsConfigPanel,
        ),
      ),
    'agent-tools: row config',
  );
}
