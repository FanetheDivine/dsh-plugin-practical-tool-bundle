/**
 * 「官方插件配置」轻量化入口壳层（分包 `client.official-features.js`）：
 * 仅注册 `plugins.row.config` 槽位，列表摘要视图直接同步渲染；
 * 仅在用户打开该配置详情页时按需加载重型表单分包 `client.official-config.js`。
 */
import type { Context } from '@deepseek-ai/cordis';
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import { type ComponentType, useEffect, useState } from 'react';

import { PLUGIN_NAME, ROW_IDS } from '../rows.ts';
import { loadClientChunk } from './chunk-loader.ts';
import { NS } from './locales.ts';

/** 槽位键：本包 `official-features` 行的配置页。 */
export const ROW_CONFIG_KEY = `${PLUGIN_NAME}#${ROW_IDS.officialFeatures}`;

/** 懒加载的官方插件配置面板组件类型。 */
type OfficialConfigPanelComponent = ComponentType<
  PluginConfigViewProps & { readonly t: TranslateNS<typeof NS> }
>;

/** 轻量化包装器：仅在展开配置详情页时拉取 `client.official-config.js`。 */
export function LazyOfficialFeaturesPanel(
  props: PluginConfigViewProps & { readonly t: TranslateNS<typeof NS> },
) {
  const [Panel, setPanel] = useState<OfficialConfigPanelComponent | null>(null);
  const [failed, setFailed] = useState(false);
  const isSummary = props.view === 'summary';

  useEffect(() => {
    if (isSummary) return;
    let cancelled = false;
    void loadClientChunk<{ readonly OfficialFeaturesPanel: OfficialConfigPanelComponent }>(
      'client.official-config.js',
      process.env.VITEST ? () => import('./official-config-panel.tsx') : undefined,
    ).then(
      (mod) => {
        if (!cancelled) setPanel(() => mod.OfficialFeaturesPanel);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [isSummary]);

  if (isSummary) return <span>{props.t('officialFeatures.summary')}</span>;
  if (failed) {
    return (
      <p style={{ margin: 0, fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' }}>
        {props.t('officialFeatures.loadFailed')}
      </p>
    );
  }
  if (Panel === null) {
    return (
      <p style={{ margin: 0, fontSize: 12, color: 'var(--dsw-alias-label-tertiary)' }}>
        {props.t('officialFeatures.loading')}
      </p>
    );
  }
  return <Panel {...props} />;
}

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
          LazyOfficialFeaturesPanel,
        ),
      ),
    'official-features: row config',
  );
}
