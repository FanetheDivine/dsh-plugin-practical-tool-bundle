/**
 * 目录浏览 Tab 搜索栏与浮动搜索设置弹窗：
 * 复用 `@deepseek-ai/dsh-client-ui-primitives` 线性图标与 `Tooltip`，
 * 完整对齐 DSH 原生 `FileNavigator` 搜索栏与 `SearchSettings` 的 DOM 属性、键盘行为与视觉样式。
 */
import {
  IconCloseOutlineRegular,
  IconEyeOffOutlineRegular,
  IconEyeOutlineRegular,
  IconPlusOutlineRegular,
  IconRefreshOutlineRegular,
  IconSearchOutlineRegular,
  IconTrashOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { type ReactNode, type RefObject, useId, useRef, useState } from 'react';
import type { PracticalToolKey } from '../locales.ts';
import {
  addRule,
  type DirSearchPreferences,
  defaultRules,
  type ExclusionRule,
  isDefaultRules,
  type RuleInvalidReason,
  removeRule,
  setRuleEnabled,
} from './dir-search-model.ts';

/** 排除规则校验错误原因到字典键的映射。 */
const INVALID_REASON_KEYS: Readonly<Record<RuleInvalidReason, PracticalToolKey>> = {
  empty: 'sidebarFileTools.ops.dirBrowser.settings.invalid.empty',
  nul: 'sidebarFileTools.ops.dirBrowser.settings.invalid.nul',
  absolute: 'sidebarFileTools.ops.dirBrowser.settings.invalid.absolute',
  parent: 'sidebarFileTools.ops.dirBrowser.settings.invalid.parent',
  glob: 'sidebarFileTools.ops.dirBrowser.settings.invalid.glob',
};

/** 替换文案模板中的 `{path}` 占位符。 */
function formatPathLabel(template: string, rulePath: string): string {
  return template.replace('{path}', rulePath);
}

/** 浮动搜索设置弹窗入参。 */
export interface DirSearchSettingsProps {
  readonly rules: readonly ExclusionRule[];
  readonly respectGitignore: boolean;
  readonly triggerRef: RefObject<HTMLButtonElement | null>;
  readonly onRespectGitignore: (next: boolean) => void;
  readonly onChangeRules: (next: readonly ExclusionRule[]) => void;
  readonly onClose: (refocusTrigger: boolean) => void;
  readonly t: (key: PracticalToolKey) => string;
}

/** 对齐 DSH 原生 `SearchSettings` 的浮动排除规则与 `.gitignore` 设置弹窗。 */
export function DirSearchSettingsPanel({
  rules,
  respectGitignore,
  triggerRef,
  onRespectGitignore,
  onChangeRules,
  onClose,
  t,
}: DirSearchSettingsProps): ReactNode {
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState<RuleInvalidReason | undefined>(undefined);
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();
  const errorId = useId();

  const keepFocus = (): void => {
    addInputRef.current?.focus();
  };

  return (
    <section
      className="dsh-sft-dir-settings"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-files-search-settings=""
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
      }}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (
          (next !== null && event.currentTarget.contains(next)) ||
          (next !== null && triggerRef.current?.contains(next) === true)
        ) {
          return;
        }
        onClose(false);
      }}
    >
      <div className="dsh-sft-dir-settings-header">
        <span id={titleId} className="dsh-sft-dir-settings-title">
          {t('sidebarFileTools.ops.dirBrowser.settings.title')}
        </span>
        {!isDefaultRules(rules) && (
          <Tooltip
            label={t('sidebarFileTools.ops.dirBrowser.settings.restore')}
            side="bottom"
            portal
          >
            <button
              type="button"
              className="dsh-sft-dir-tool"
              aria-label={t('sidebarFileTools.ops.dirBrowser.settings.restore')}
              data-files-settings-restore=""
              onClick={() => {
                keepFocus();
                onChangeRules(defaultRules());
              }}
            >
              <IconRefreshOutlineRegular />
            </button>
          </Tooltip>
        )}
        <Tooltip label={t('sidebarFileTools.ops.dirBrowser.settings.close')} side="bottom" portal>
          <button
            type="button"
            className="dsh-sft-dir-tool"
            aria-label={t('sidebarFileTools.ops.dirBrowser.settings.close')}
            onClick={() => {
              onClose(true);
            }}
          >
            <IconCloseOutlineRegular />
          </button>
        </Tooltip>
      </div>
      <p className="dsh-sft-dir-settings-desc">
        {t('sidebarFileTools.ops.dirBrowser.settings.description')}
      </p>
      <div className="dsh-sft-dir-rule dsh-sft-dir-settings-option">
        <label className="dsh-sft-dir-rule-label">
          <input
            type="checkbox"
            className="dsh-sft-dir-rule-check"
            checked={respectGitignore}
            data-files-respect-gitignore=""
            onChange={(event) => {
              onRespectGitignore(event.target.checked);
            }}
          />
          <span className="dsh-sft-dir-rule-name">
            {t('sidebarFileTools.ops.dirBrowser.settings.respectGitignore')}
          </span>
        </label>
      </div>
      <div className="dsh-sft-dir-rule dsh-sft-dir-add-rule">
        <IconPlusOutlineRegular className="dsh-sft-dir-add-icon" />
        <input
          ref={addInputRef}
          className="dsh-sft-dir-rule-input"
          type="text"
          value={text}
          placeholder={t('sidebarFileTools.ops.dirBrowser.settings.add')}
          aria-label={t('sidebarFileTools.ops.dirBrowser.settings.add')}
          aria-invalid={invalid !== undefined}
          aria-describedby={invalid === undefined ? undefined : errorId}
          autoComplete="off"
          spellCheck={false}
          // biome-ignore lint/a11y/noAutofocus: 对齐宿主 SearchSettings 弹窗打开即聚焦添加输入框
          autoFocus
          onChange={(event) => {
            setText(event.target.value);
            setInvalid(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            const added = addRule(rules, text);
            if (added.kind === 'invalid') {
              setInvalid(added.reason);
              return;
            }
            onChangeRules(added.rules);
            setText('');
          }}
        />
      </div>
      {invalid !== undefined && (
        <p id={errorId} className="dsh-sft-dir-settings-error" role="alert">
          {t(INVALID_REASON_KEYS[invalid])}
        </p>
      )}
      <ul className="dsh-sft-dir-rules">
        {rules.map((rule) => (
          <li
            key={rule.path}
            className={rule.enabled ? 'dsh-sft-dir-rule' : 'dsh-sft-dir-rule dsh-sft-dir-rule-off'}
            data-files-rule={rule.path}
          >
            <label className="dsh-sft-dir-rule-label">
              <input
                type="checkbox"
                className="dsh-sft-dir-rule-check"
                checked={rule.enabled}
                aria-label={formatPathLabel(
                  t('sidebarFileTools.ops.dirBrowser.settings.toggle'),
                  rule.path,
                )}
                onChange={(event) => {
                  onChangeRules(setRuleEnabled(rules, rule.path, event.target.checked));
                }}
              />
              <span className="dsh-sft-dir-rule-name">{rule.path}</span>
            </label>
            <Tooltip
              label={formatPathLabel(
                t('sidebarFileTools.ops.dirBrowser.settings.remove'),
                rule.path,
              )}
              side="bottom"
              portal
            >
              <button
                type="button"
                className="dsh-sft-dir-tool"
                aria-label={formatPathLabel(
                  t('sidebarFileTools.ops.dirBrowser.settings.remove'),
                  rule.path,
                )}
                onClick={() => {
                  keepFocus();
                  onChangeRules(removeRule(rules, rule.path));
                }}
              >
                <IconTrashOutlineRegular />
              </button>
            </Tooltip>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 目录搜索栏组件入参。 */
export interface DirSearchBarProps {
  readonly query: string;
  readonly preferences: DirSearchPreferences;
  readonly settingsOpen: boolean;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly settingsTriggerRef: RefObject<HTMLButtonElement | null>;
  readonly onQueryChange: (next: string) => void;
  readonly onClearQuery: () => void;
  readonly onToggleSettings: () => void;
  readonly onToggleShowHidden: () => void;
  readonly t: (key: PracticalToolKey) => string;
}

/** 渲染位于目录树上方的搜索输入框、设置触发器、隐藏项开关与清空按钮。 */
export function DirSearchBar({
  query,
  preferences,
  settingsOpen,
  inputRef,
  settingsTriggerRef,
  onQueryChange,
  onClearQuery,
  onToggleSettings,
  onToggleShowHidden,
  t,
}: DirSearchBarProps): ReactNode {
  return (
    <div className="dsh-sft-dir-search-bar">
      <div className="dsh-sft-dir-search-field">
        <Tooltip
          label={t('sidebarFileTools.ops.dirBrowser.search.settings')}
          side="bottom"
          delayMs={500}
        >
          <button
            ref={settingsTriggerRef}
            type="button"
            className="dsh-sft-dir-tool dsh-sft-dir-search-tool"
            aria-label={t('sidebarFileTools.ops.dirBrowser.search.settings')}
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            data-files-search-settings-toggle=""
            onClick={onToggleSettings}
          >
            <IconSearchOutlineRegular />
          </button>
        </Tooltip>
        <input
          ref={inputRef}
          type="search"
          className="dsh-sft-dir-search-input"
          value={query}
          placeholder={t('sidebarFileTools.ops.dirBrowser.search.placeholder')}
          aria-label={t('sidebarFileTools.ops.dirBrowser.search.placeholder')}
          autoComplete="off"
          spellCheck={false}
          data-files-search=""
          onChange={(event) => {
            onQueryChange(event.target.value);
          }}
        />
        <Tooltip
          label={t('sidebarFileTools.ops.dirBrowser.search.showHidden')}
          side="bottom"
          delayMs={500}
        >
          <button
            type="button"
            className="dsh-sft-dir-tool dsh-sft-dir-search-tool"
            aria-label={t('sidebarFileTools.ops.dirBrowser.search.showHidden')}
            aria-pressed={preferences.showHidden}
            data-files-show-hidden=""
            onClick={onToggleShowHidden}
          >
            {preferences.showHidden ? <IconEyeOutlineRegular /> : <IconEyeOffOutlineRegular />}
          </button>
        </Tooltip>
        {query !== '' && (
          <Tooltip
            label={t('sidebarFileTools.ops.dirBrowser.search.clear')}
            side="bottom"
            delayMs={500}
          >
            <button
              type="button"
              className="dsh-sft-dir-tool dsh-sft-dir-search-tool"
              aria-label={t('sidebarFileTools.ops.dirBrowser.search.clear')}
              data-files-search-clear=""
              onClick={() => {
                onClearQuery();
                inputRef.current?.focus();
              }}
            >
              <IconCloseOutlineRegular />
            </button>
          </Tooltip>
        )}
      </div>
    </div>
  );
}
