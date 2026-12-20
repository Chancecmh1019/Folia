import React, { useMemo, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { Theme } from '@/types';
import { colorWithAlpha } from '@/utils/colorMix';
import type { FoliumLabel, FoliumMount, FoliumSetting, FoliumSettingAccess, FoliumSettingsPanelContext } from '../folium/contract';
import { toFoliumTheme } from '../folium/dto';
import { isFoliumSecretParam, resolveFoliumLabel } from './params';
import { FoliumParamFields, type FoliumParamFieldToken } from './FoliumParamFields';
import { FoliumSecretField, useFoliumSecretsState } from './FoliumSecretField';
import { FoliumMountHost, foliumEntryAttributes, type FoliumEntryKind } from '../runtime/FoliumMountHost';
import type { FoliumHostContext } from '../folium/helpers';
import { useFoliumListeners, useFoliumNotifyOnChange } from '../runtime/listeners';

// src/mods/params/FoliumSettingsCard.tsx
// The themed card for any schema-backed Folium surface (visualizer settings,
// tunings, settings sections). It renders the schema with the shared form, or
// — when the mod supplies a custom panel — mounts that panel in a ShadowRoot
// and hands it the same FoliumSettingAccess. Either way the schema is the single
// source of keys, defaults and validation, so there is only one store.
// Folium 1.7 `secret` fields (settings sections only) are drawn by
// FoliumSecretField, which talks to the main process; their values are not
// in that store, and "reset" leaves them alone.

interface FoliumSettingsCardProps {
    modId: string;
    where: string;
    entryKind: FoliumEntryKind;
    entryId: string;
    title: FoliumLabel;
    fallbackTitle: string;
    access: FoliumSettingAccess;
    customPanel?: FoliumMount<FoliumSettingsPanelContext>;
    theme: Theme;
    isDaylight: boolean;
    controlCardBg?: string;
    rangeInputClass?: string;
    description?: string;
}

const useFoliumParamValues = (access: FoliumSettingAccess) => useSyncExternalStore(access.onChange, access.get, access.get);

/*
 * Custom panel context. Built once per access + locale so a theme change does
 * not remount the panel; the panel reads the theme through getTheme() and
 * hears about changes through onChange.
 */
const useSettingsPanelContext = (
    access: FoliumSettingAccess,
    locale: string,
    theme: Theme,
    isDaylight: boolean,
): FoliumHostContext<FoliumSettingsPanelContext> => {
    const themeRef = useRef({ theme, isDaylight });
    themeRef.current = { theme, isDaylight };
    const listeners = useFoliumListeners('settings panel subscriber');
    const ctx = useMemo<FoliumHostContext<FoliumSettingsPanelContext>>(() => Object.freeze({
        locale,
        settings: access,
        getTheme: () => toFoliumTheme(themeRef.current.theme, themeRef.current.isDaylight),
        subscribe: listeners.subscribe,
    }), [access, locale]);
    useFoliumNotifyOnChange(listeners, [theme, isDaylight]);
    return ctx;
};

export const FoliumSettingsCard: React.FC<FoliumSettingsCardProps> = ({
    modId,
    where,
    entryKind,
    entryId,
    title,
    fallbackTitle,
    access,
    customPanel,
    theme,
    isDaylight,
    controlCardBg,
    rangeInputClass,
    description,
}) => {
    const { t, i18n } = useTranslation();
    const values = useFoliumParamValues(access);
    const panelContext = useSettingsPanelContext(access, i18n.language, theme, isDaylight);
    const hasSecrets = access.schema.some(isFoliumSecretParam);
    // Whether the section has anything "reset" would restore.
    const hasPlainFields = access.schema.some((param) => !isFoliumSecretParam(param));
    const secretsState = useFoliumSecretsState(modId, hasSecrets && !customPanel);
    const foliumTheme = useMemo(() => toFoliumTheme(theme, isDaylight), [theme, isDaylight]);

    /*
     * 卡片底色/描邊由主題算出來，兩個地方都要用（卡片容器與 token），所以只算一次。
     * theme 是物件 prop，父元件每次渲染都會換引用，因此這兩行本身不 memo——
     * 真正要 memo 的是下面那個 token。
     */
    const fieldBg = colorWithAlpha(theme.backgroundColor, isDaylight ? 0.24 : 0.34);
    const fieldBorder = colorWithAlpha(theme.secondaryColor, isDaylight ? 0.18 : 0.16);
    /*
     * token 裡帶著 6 個內聯 style 物件：每次渲染新建的話，父元件任何一次重渲染
     * （主題、晝夜、任何設定變化）都會讓表單拿到新的 style 引用，
     * 於是所有欄位的樣式全部重算一遍。按輸入 memo 掉，引用只隨真正的依賴變。
     */
    const token: FoliumParamFieldToken = useMemo(() => ({
        label: 'text-xs opacity-70 truncate',
        readonlyLabel: 'text-xs opacity-60 font-mono',
        input: 'w-full rounded-lg px-2.5 py-1.5 text-xs outline-none min-w-0',
        inputStyle: { backgroundColor: fieldBg, border: `1px solid ${fieldBorder}`, color: 'var(--text-primary)' },
        rangeClass: rangeInputClass,
        rangeStyle: { accentColor: theme.accentColor },
        groupLabel: 'text-xs font-medium opacity-80 pt-2',
        toggleOn: '',
        toggleOff: '',
        dotOn: '',
        dotOff: '',
        toggleOnStyle: {
            backgroundColor: colorWithAlpha(theme.accentColor, isDaylight ? 0.18 : 0.24),
            border: `1px solid ${fieldBorder}`,
            color: 'var(--text-primary)',
        },
        toggleOffStyle: {
            backgroundColor: fieldBg,
            border: `1px solid ${fieldBorder}`,
            color: 'var(--text-primary)',
        },
        dotOnStyle: { backgroundColor: theme.accentColor },
        dotOffStyle: { backgroundColor: colorWithAlpha(theme.primaryColor, 0.3) },
    }), [theme, isDaylight, rangeInputClass, fieldBg, fieldBorder]);

    const handleChange = (param: FoliumSetting, value: unknown) => access.set({ [param.key]: value });

    return (
        <div
            className="rounded-[24px] border p-4 space-y-4"
            style={{ backgroundColor: controlCardBg, borderColor: fieldBorder }}
            {...foliumEntryAttributes(modId, entryKind, entryId)}
        >
            <div className="space-y-1">
                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    {resolveFoliumLabel(title, i18n.language, fallbackTitle)}
                </div>
                <div className="text-xs opacity-50" style={{ color: 'var(--text-secondary)' }}>
                    {description ?? t('options.modVisualizerSettingsDesc')}
                </div>
            </div>

            {customPanel ? (
                <FoliumMountHost
                    modId={modId}
                    where={where}
                    entryKind={entryKind}
                    entryId={entryId}
                    mount={customPanel}
                    ctx={panelContext}
                    shadow
                    fill={false}
                    theme={foliumTheme}
                    className="w-full"
                />
            ) : (
                <div className="grid grid-cols-2 gap-x-3 gap-y-3">
                    <FoliumParamFields
                        params={access.schema}
                        values={values}
                        token={token}
                        booleanLabels={{ on: t('options.modVisualizerSettingsOn'), off: t('options.modVisualizerSettingsOff') }}
                        theme={theme}
                        isDaylight={isDaylight}
                        onChange={handleChange}
                        renderSecretField={(param) => (
                            <FoliumSecretField modId={modId} param={param} state={secretsState} token={token} />
                        )}
                    />
                </div>
            )}

            {customPanel || hasPlainFields ? (
                <button
                    type="button"
                    onClick={() => access.reset()}
                    className="text-xs underline opacity-50 hover:opacity-80"
                    style={{ color: 'var(--text-secondary)' }}
                >
                    {t('options.modVisualizerSettingsReset')}
                </button>
            ) : null}
        </div>
    );
};
