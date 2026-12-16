/**
 * 「官方插件配置」行面板：按固定顺序整合「上下文压缩配置」、「Worktree 配置」与「关闭的插件配置」三个区块，
 * 全部采用 DSH 原生前端组件（`Switch`、`Tag`、`Button`、`Input`）与 `--dsw-*` 设计令牌。
 */
import type { Context } from '@deepseek-ai/cordis';
// Type-only：拉取 plugins.row.config 槽位声明与其 owner props。
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client';
import {
  Button,
  IconRefreshOutlineRegular,
  Switch,
  Tag,
  type TagTone,
} from '@deepseek-ai/dsh-client-ui-primitives';
// Type-only：拉取 ctx.slots 服务。
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { OFFICIAL_FEATURES_PATH, PLUGIN_NAME, ROW_IDS } from '../rows.ts';
import {
  type CompactionConfigApi,
  CompactionConfigSection,
  defaultCompactionConfigApi,
} from './compaction-config.tsx';
import { NS, type PracticalToolKey } from './locales.ts';
import {
  defaultWorktreeConfigApi,
  type WorktreeConfigApi,
  WorktreeConfigSection,
} from './worktree-config.tsx';

/** 路由相对页面基路径的写法。 */
const FEATURES_API = OFFICIAL_FEATURES_PATH.replace(/^\//, '');

/** 面板轮询状态路由的间隔。 */
const WATCH_INTERVAL = 3000;

/** 切换后等待状态一致的上限。 */
const SETTLE_TIMEOUT = 2000;

/** 等待期间的重读间隔。 */
const SETTLE_POLL = 300;

/** 单条受管宿主行的状态分类。 */
export type ManagedRowStatus = 'active' | 'disabled' | 'conditional-off' | 'missing';

/** 单条受管宿主行状态。 */
export interface ManagedRowInfo {
  readonly id: string;
  readonly status: ManagedRowStatus;
  readonly profileDisabled?: boolean;
}

/** 面板里的一行功能。 */
export interface FeatureRow {
  readonly id: string;
  readonly on: boolean;
  readonly rows?: readonly ManagedRowInfo[];
  readonly unavailable?: boolean;
}

/** 路由回答。 */
interface FeaturesPayload {
  readonly ok?: boolean;
  readonly features?: FeatureRow[] | null;
  readonly disabledRows?: string[];
  readonly writable?: boolean;
  readonly busy?: boolean;
  readonly restartRequired?: boolean;
  readonly error?: string;
  readonly message?: string;
}

/** 面板对外的读写接口，测试可替换。 */
export interface FeaturesApi {
  read(): Promise<FeaturesPayload>;
  toggle(id: string, enabled: boolean): Promise<FeaturesPayload>;
}

/** 功能名的字典键。 */
const LABEL_KEY: Readonly<Record<string, PracticalToolKey>> = {
  schedule: 'officialFeatures.feature.schedule',
  plan: 'officialFeatures.feature.plan',
  present: 'officialFeatures.feature.present',
  harnessDevContext: 'officialFeatures.feature.harnessDevContext',
  mcpResources: 'officialFeatures.feature.mcpResources',
  workspaceDependencies: 'officialFeatures.feature.workspaceDependencies',
};

/** 关闭后实际变更内容的字典键。 */
const CHANGE_KEY: Readonly<Record<string, PracticalToolKey>> = {
  schedule: 'officialFeatures.change.schedule',
  plan: 'officialFeatures.change.plan',
  present: 'officialFeatures.change.present',
  harnessDevContext: 'officialFeatures.change.harnessDevContext',
  mcpResources: 'officialFeatures.change.mcpResources',
  workspaceDependencies: 'officialFeatures.change.workspaceDependencies',
};

/** 改不了的范围与注意事项的字典键。 */
const LIMIT_KEY: Readonly<Record<string, PracticalToolKey>> = {
  schedule: 'officialFeatures.limit.schedule',
  plan: 'officialFeatures.limit.plan',
  present: 'officialFeatures.limit.present',
  harnessDevContext: 'officialFeatures.limit.harnessDevContext',
  mcpResources: 'officialFeatures.limit.mcpResources',
  workspaceDependencies: 'officialFeatures.limit.workspaceDependencies',
};

/** 宿主行状态到文案键的映射。 */
const ROW_STATUS_KEY: Readonly<Record<ManagedRowStatus, PracticalToolKey>> = {
  active: 'officialFeatures.rowStatus.active',
  disabled: 'officialFeatures.rowStatus.disabled',
  'conditional-off': 'officialFeatures.rowStatus.conditionalOff',
  missing: 'officialFeatures.rowStatus.missing',
};

/** 宿主行状态到 DSH `Tag` 色调的映射。 */
const ROW_STATUS_TONE: Readonly<Record<ManagedRowStatus, TagTone>> = {
  active: 'success',
  disabled: 'danger',
  'conditional-off': 'neutral',
  missing: 'outline',
};

/** 路由错误码到文案键；未列出的值用通用文案。 */
const ERROR_KEY: Readonly<Record<string, PracticalToolKey>> = {
  unavailable: 'officialFeatures.error.unavailable',
  'apply-failed': 'officialFeatures.error.apply',
};

/**
 * 切换失败时显示的文案键。
 * @param code - 路由返回的错误码；网络失败时为 undefined。
 */
export function errorKey(code: string | undefined): PracticalToolKey {
  return (code === undefined ? undefined : ERROR_KEY[code]) ?? 'officialFeatures.error.unknown';
}

/** 面板的三种显示状态。 */
export type PanelState = 'loading' | 'failed' | 'ready';

/**
 * 按已知状态与读取结果决定面板显示。
 * 已有状态时单次读取失败保持当前显示。
 * @param rows - 已知的功能状态。
 * @param loadFailed - 最近一次读取是否失败。
 */
export function panelState(rows: FeatureRow[] | null, loadFailed: boolean): PanelState {
  if (rows !== null) return 'ready';
  return loadFailed ? 'failed' : 'loading';
}

/** 路由失败时抛出的错误，携带错误码。 */
export class FeaturesError extends Error {
  /** 路由返回的错误码；网络或解析失败时为 undefined。 */
  readonly code: string | undefined;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'FeaturesError';
    this.code = code;
  }
}

/** 面板属性：页面视图、文案座与可注入测试 API。 */
export interface OfficialFeaturesPanelProps extends PluginConfigViewProps {
  readonly t: TranslateNS<typeof NS>;
  readonly api?: FeaturesApi;
  readonly compactionApi?: CompactionConfigApi;
  readonly worktreeApi?: WorktreeConfigApi;
}

/** 同源请求：读状态或切换。 */
async function request(url: string, init?: RequestInit): Promise<FeaturesPayload> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
  });
  const payload = (await response.json().catch(() => null)) as FeaturesPayload | null;
  if (payload === null) throw new FeaturesError(`HTTP ${response.status}`);
  if (!response.ok || payload.ok === false) {
    throw new FeaturesError(payload.message ?? `HTTP ${response.status}`, payload.error);
  }
  return payload;
}

/** 默认接口实现。 */
export const defaultFeaturesApi: FeaturesApi = {
  read: () => request(FEATURES_API),
  toggle: (id, enabled) =>
    request(FEATURES_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, enabled }),
    }),
};

/** 延迟。 */
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 一次切换的结果。 */
export interface ToggleOutcome {
  /** 最近一次读到的功能列表；接口没有给出时为 `null`。 */
  readonly rows: FeatureRow[] | null;
  /** 最近一次读到的已禁用行列表。 */
  readonly disabledRows: string[];
  /** 是否需要重启才能生效（未启用 HMR 时为 true）。 */
  readonly restartRequired: boolean;
  /** 时限内真实状态是否已与目标一致。 */
  readonly settled: boolean;
}

/** 切换并等待的选项，测试可缩短时限。 */
export interface ToggleOptions {
  readonly timeoutMs?: number;
  readonly intervalMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

/** 从载荷安全提取已禁用行列表。 */
function extractDisabledRows(payload: FeaturesPayload): string[] {
  if (Array.isArray(payload.disabledRows)) {
    return payload.disabledRows.filter((item): item is string => typeof item === 'string');
  }
  if (!Array.isArray(payload.features)) return [];
  const ids: string[] = [];
  for (const feature of payload.features) {
    for (const row of feature.rows ?? []) {
      if (row.status === 'disabled' && !ids.includes(row.id)) ids.push(row.id);
    }
  }
  return ids;
}

/**
 * 切换一个功能，并在支持热重载时轮询到真实状态一致或超出时限。
 * 切换请求失败时抛出，由调用者显示错误。
 */
export async function toggleAndSettle(
  api: FeaturesApi,
  id: string,
  enabled: boolean,
  options: ToggleOptions = {},
): Promise<ToggleOutcome> {
  const timeoutMs = options.timeoutMs ?? SETTLE_TIMEOUT;
  const intervalMs = options.intervalMs ?? SETTLE_POLL;
  const wait = options.sleep ?? sleep;
  const now = options.now ?? Date.now;

  const payload = await api.toggle(id, enabled);
  let rows = Array.isArray(payload.features) ? payload.features : null;
  let disabledRows = extractDisabledRows(payload);
  const restartRequired = payload.restartRequired === true;

  if (restartRequired) {
    return { rows, disabledRows, restartRequired: true, settled: true };
  }

  const matches = (list: FeatureRow[] | null) =>
    list?.find((item) => item.id === id)?.on === enabled;
  if (matches(rows)) return { rows, disabledRows, restartRequired: false, settled: true };

  const deadline = now() + timeoutMs;
  for (;;) {
    if (now() >= deadline) return { rows, disabledRows, restartRequired: false, settled: false };
    await wait(intervalMs);
    const current = await api.read();
    if (Array.isArray(current.features)) rows = current.features;
    disabledRows = extractDisabledRows(current);
    if (matches(rows)) return { rows, disabledRows, restartRequired: false, settled: true };
  }
}

/** 单条受管宿主行状态徽章，复用 DSH 原生 `Tag`。 */
function ManagedRowBadge({ item, t }: { item: ManagedRowInfo; t: TranslateNS<typeof NS> }) {
  return (
    <Tag tone={ROW_STATUS_TONE[item.status]}>
      <span style={styles.tagContent}>
        <code style={styles.code}>{item.id}</code>
        <span>{t(ROW_STATUS_KEY[item.status])}</span>
      </span>
    </Tag>
  );
}

/** 一行功能：标题、变更内容、范围说明、对应宿主行状态与 DSH 原生 `Switch`。 */
function FeatureSwitch({
  row,
  t,
  busy,
  writable,
  isFirst,
  onToggle,
}: {
  row: FeatureRow;
  t: TranslateNS<typeof NS>;
  busy: boolean;
  writable: boolean;
  isFirst: boolean;
  onToggle(id: string, enabled: boolean): void;
}) {
  const label = t(LABEL_KEY[row.id] ?? 'officialFeatures.title');
  const changeKey = CHANGE_KEY[row.id];
  const limitKey = LIMIT_KEY[row.id];
  const disabled = busy || !writable || row.unavailable === true;
  return (
    <div style={isFirst ? styles.rowFirst : styles.row}>
      <div style={styles.text}>
        <span style={styles.label}>{label}</span>
        {changeKey === undefined ? null : (
          <span style={styles.detail}>
            <span style={styles.detailPrefix}>{t('officialFeatures.changePrefix')}</span>
            {t(changeKey)}
          </span>
        )}
        {limitKey === undefined ? null : (
          <span style={styles.limit}>
            <span style={styles.detailPrefix}>{t('officialFeatures.limitPrefix')}</span>
            {t(limitKey)}
          </span>
        )}
        {row.rows !== undefined && row.rows.length > 0 ? (
          <div style={styles.rowChips}>
            <span style={styles.rowsLabel}>{t('officialFeatures.rowsLabel')}</span>
            {row.rows.map((item) => (
              <ManagedRowBadge key={item.id} item={item} t={t} />
            ))}
          </div>
        ) : null}
      </div>
      <div style={styles.switchWrap}>
        <Switch
          checked={row.on}
          label={label}
          disabled={disabled}
          onChange={(next) => onToggle(row.id, next)}
        />
      </div>
    </div>
  );
}

/**
 * 「官方插件配置」完整配置页。
 * 区块固定顺序：上下文压缩配置 → Worktree 配置 → 关闭的插件配置。
 */
export function OfficialFeaturesPanel({
  t,
  view,
  api = defaultFeaturesApi,
  compactionApi = defaultCompactionConfigApi,
  worktreeApi = defaultWorktreeConfigApi,
}: OfficialFeaturesPanelProps) {
  if (view === 'summary') return <span>{t('officialFeatures.summary')}</span>;
  return (
    <div style={styles.page} data-official-plugin-config-page="true">
      <CompactionConfigSection t={t} api={compactionApi} />
      <WorktreeConfigSection t={t} api={worktreeApi} />
      <FeaturesBody t={t} api={api} />
    </div>
  );
}

/** 「关闭的插件配置」区块主体：读取与切换状态，交给 {@link FeaturesView} 渲染。 */
export function FeaturesBody({
  t,
  api = defaultFeaturesApi,
}: {
  t: TranslateNS<typeof NS>;
  api?: FeaturesApi;
}) {
  const [rows, setRows] = useState<FeatureRow[] | null>(null);
  const [disabledRows, setDisabledRows] = useState<string[]>([]);
  const [writable, setWritable] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restartRequired, setRestartRequired] = useState(false);
  const [error, setError] = useState<PracticalToolKey | null>(null);
  const live = useRef(true);

  /** 读一次状态；已有状态时单次失败保持当前显示。 */
  const refresh = useCallback(async () => {
    try {
      const payload = await api.read();
      if (!live.current) return;
      if (Array.isArray(payload.features)) {
        setRows(payload.features);
        setDisabledRows(extractDisabledRows(payload));
        if (typeof payload.writable === 'boolean') setWritable(payload.writable);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      if (live.current) setLoadFailed(true);
    }
  }, [api]);

  useEffect(() => {
    live.current = true;
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') void refresh();
    }, WATCH_INTERVAL);
    const eager = () => {
      if (document.visibilityState !== 'hidden') void refresh();
    };
    document.addEventListener('visibilitychange', eager);
    window.addEventListener('focus', eager);
    return () => {
      live.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', eager);
      window.removeEventListener('focus', eager);
    };
  }, [refresh]);

  /** 切换一个功能，并更新真实状态与已禁用行列表。 */
  const onToggle = useCallback(
    async (id: string, enabled: boolean) => {
      setBusy(true);
      setError(null);
      try {
        const outcome = await toggleAndSettle(api, id, enabled);
        if (!live.current) return;
        if (outcome.rows !== null) setRows(outcome.rows);
        setDisabledRows(outcome.disabledRows);
        if (outcome.restartRequired) setRestartRequired(true);
      } catch (failure) {
        if (!live.current) return;
        setError(errorKey(failure instanceof FeaturesError ? failure.code : undefined));
        await refresh();
      } finally {
        if (live.current) setBusy(false);
      }
    },
    [api, refresh],
  );

  /** 重试只重读真实状态。 */
  const onRetry = useCallback(async () => {
    setError(null);
    await refresh();
  }, [refresh]);

  return (
    <FeaturesView
      t={t}
      rows={rows}
      disabledRows={disabledRows}
      writable={writable}
      loadFailed={loadFailed}
      busy={busy}
      restartRequired={restartRequired}
      error={error}
      onToggle={(id, enabled) => void onToggle(id, enabled)}
      onRetry={() => void onRetry()}
    />
  );
}

/** 展示组件的属性。 */
export interface FeaturesViewProps {
  readonly t: TranslateNS<typeof NS>;
  readonly rows: FeatureRow[] | null;
  readonly disabledRows: readonly string[];
  readonly writable?: boolean;
  readonly loadFailed: boolean;
  readonly busy: boolean;
  readonly restartRequired?: boolean;
  /** 切换失败的文案键；没有失败时为 null。 */
  readonly error: PracticalToolKey | null;
  onToggle(id: string, enabled: boolean): void;
  onRetry(): void;
}

/** 纯展示：「关闭的插件配置」分节标题、已禁用宿主行汇总、六项开关与错误/重启提示。 */
export function FeaturesView({
  t,
  rows,
  disabledRows,
  writable = true,
  loadFailed,
  busy,
  restartRequired = false,
  error,
  onToggle,
  onRetry,
}: FeaturesViewProps) {
  const state = panelState(rows, loadFailed);
  const retry = (
    <Button
      variant="outline"
      size="sm"
      icon={<IconRefreshOutlineRegular size={13} />}
      onClick={onRetry}
    >
      {t('officialFeatures.retry')}
    </Button>
  );
  return (
    <section style={styles.section} data-official-features-panel="true">
      <div style={styles.sectionHead}>
        <h4 style={styles.sectionTitle}>{t('officialFeatures.title')}</h4>
        <p style={styles.sectionHint}>{t('officialFeatures.hint')}</p>
      </div>

      {!writable ? (
        <p style={styles.notice} role="status">
          {t('officialFeatures.readOnly')}
        </p>
      ) : null}
      {restartRequired ? (
        <p style={styles.notice} role="status">
          {t('officialFeatures.restartRequired')}
        </p>
      ) : null}

      {state === 'loading' ? (
        <p style={styles.statusMuted}>{t('officialFeatures.loading')}</p>
      ) : null}
      {state === 'failed' ? (
        <div style={styles.error} role="alert">
          <span>{t('officialFeatures.loadFailed')}</span>
          {retry}
        </div>
      ) : null}

      {state === 'ready' ? (
        <div style={styles.card}>
          <div style={styles.summaryBar}>
            <span style={styles.summaryTitle}>{t('officialFeatures.disabledHeading')}</span>
            {disabledRows.length === 0 ? (
              <span style={styles.summaryEmpty}>{t('officialFeatures.disabledNone')}</span>
            ) : (
              <div style={styles.rowChips}>
                {disabledRows.map((id) => (
                  <Tag key={id} tone="danger">
                    <code style={styles.code}>{id}</code>
                  </Tag>
                ))}
              </div>
            )}
          </div>

          <div style={styles.rowsList}>
            {rows === null
              ? null
              : rows.map((row, index) => (
                  <FeatureSwitch
                    key={row.id}
                    row={row}
                    t={t}
                    busy={busy}
                    writable={writable}
                    isFirst={index === 0}
                    onToggle={onToggle}
                  />
                ))}
          </div>

          {busy ? <p style={styles.statusMuted}>{t('officialFeatures.busy')}</p> : null}
          {error === null ? null : (
            <div style={styles.error} role="alert">
              <span>{t(error)}</span>
              {retry}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** 对齐 DSH 插件详情页的样式表。 */
const styles = {
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: 28,
    padding: '4px 0 12px',
    color: 'var(--dsw-alias-label-primary)',
  } as CSSProperties,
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
  notice: {
    margin: 0,
    padding: '8px 10px',
    borderRadius: 'var(--dsw-radius-md, 8px)',
    background: 'var(--dsw-alias-bg-module-platform, transparent)',
    color: 'var(--dsw-alias-label-secondary)',
    fontSize: 12,
    lineHeight: '18px',
  } as CSSProperties,
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    padding: '14px 16px',
    borderRadius: 'var(--dsw-radius-lg, 12px)',
    border: '0.5px solid var(--dsw-alias-border-l2)',
    background: 'var(--dsw-alias-bg-layer-2, transparent)',
  } as CSSProperties,
  summaryBar: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    paddingBottom: 12,
    borderBottom: '0.5px solid var(--dsw-alias-border-l2)',
  } as CSSProperties,
  summaryTitle: {
    fontSize: 12,
    fontWeight: 500,
    lineHeight: '18px',
    color: 'var(--dsw-alias-label-secondary)',
  } as CSSProperties,
  summaryEmpty: {
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-label-tertiary)',
  } as CSSProperties,
  rowsList: {
    display: 'flex',
    flexDirection: 'column',
  } as CSSProperties,
  rowFirst: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
    padding: '4px 0 12px',
  } as CSSProperties,
  row: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
    padding: '12px 0',
    borderTop: '0.5px solid var(--dsw-alias-border-l2)',
  } as CSSProperties,
  text: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    minWidth: 0,
    flex: 1,
  } as CSSProperties,
  label: {
    fontSize: 13,
    fontWeight: 500,
    lineHeight: '20px',
    color: 'var(--dsw-alias-label-primary)',
  } as CSSProperties,
  detail: {
    color: 'var(--dsw-alias-label-secondary)',
    fontSize: 12,
    lineHeight: '18px',
  } as CSSProperties,
  detailPrefix: {
    fontWeight: 500,
    color: 'var(--dsw-alias-label-primary)',
  } as CSSProperties,
  limit: {
    color: 'var(--dsw-alias-label-tertiary)',
    fontSize: 12,
    lineHeight: '18px',
  } as CSSProperties,
  rowChips: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  } as CSSProperties,
  rowsLabel: {
    color: 'var(--dsw-alias-label-tertiary)',
    fontSize: 11,
    lineHeight: '17px',
  } as CSSProperties,
  tagContent: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
  } as CSSProperties,
  code: {
    fontFamily: 'var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)',
    fontSize: 11,
  } as CSSProperties,
  switchWrap: {
    flex: 'none',
    paddingTop: 2,
  } as CSSProperties,
  error: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-state-error-primary)',
    wordBreak: 'break-word',
  } as CSSProperties,
};

/** 槽位键：本包 `official-features` 行的配置页。 */
export const ROW_CONFIG_KEY = `${PLUGIN_NAME}#${ROW_IDS.officialFeatures}`;

/**
 * 把「官方插件配置」面板注册到 Plugins 页的行配置槽位。
 * 行停用时注册随 fiber 释放，入口随之消失；已写入 profile 的配置保持原样。
 * @param ctx - 前端上下文。
 */
export function installOfficialFeatures(ctx: Context): void {
  ctx.effect(
    () =>
      ctx.slots.inject('plugins.row.config', () =>
        ctx.slots.register(
          { name: 'plugins.row.config', key: ROW_CONFIG_KEY, locale: NS },
          OfficialFeaturesPanel,
        ),
      ),
    'official-features: row config',
  );
}
