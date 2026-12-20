import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OnlineProviderError } from '../../../types/onlineMusic';
import type { OnlineProviderId, ProviderLoginForm } from '../../../types/onlineMusic';
import type { LibraryLoginCompletion } from '../../../library/core/account/account.contract';
import { omni } from '../../../services/onlineMusic/omni';
import { Button } from '../../modal/settings/kit/Button';
import { TextField } from '../../modal/settings/kit/TextField';

// src/components/login/window/FormLogin.tsx
// 通用表單式登入：按 provider 宣告的 ProviderLoginForm（omni.getLoginForm，或者選中的那一種登入方式自帶的 `form`）渲染欄位，
// 提交走賬戶 controller 的完整鏈路（submitFormLogin：provider 提交 → 讀賬號 → activate-after-login → 報完成）。
// 提交是非同步的：提交期間使用者換了平臺/關了窗，元件解除安裝，晚到的回撥不再執行（mounted 檢查）。
// 錯誤按 OnlineProviderError.code 走 i18n（form.errorKeys），provider 的中文錯誤資訊只進日誌。
export const FormLogin: React.FC<{
    providerId: OnlineProviderId;
    /** 選中的那一種登入方式自帶的表單；不給就是平臺的（omni.getLoginForm）。 */
    form?: ProviderLoginForm;
    onSubmitForm: (values: Record<string, string>) => Promise<LibraryLoginCompletion>;
}> = ({ providerId, form: methodForm, onSubmitForm }) => {
    const { t } = useTranslation();
    const form = methodForm ?? omni.getLoginForm(providerId);
    const [values, setValues] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [errorKey, setErrorKey] = useState<string | null>(null);
    // 提交是非同步的：提交期間換了平臺、關了窗，元件解除安裝，晚到的回撥不再執行（否則會關掉別人的視窗）。
    const mounted = useRef(true);
    // 掛上時置回 true：開發版的 StrictMode 會先卸一次再掛，只在解除安裝時置 false 的話會永遠是 false，按鈕卡在提交中。
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    if (!form) return null;

    const canSubmit = !busy && form.fields.every(field => !field.required || Boolean((values[field.key] ?? '').trim()));

    const submit = async () => {
        if (!canSubmit) return;
        setBusy(true);
        setErrorKey(null);
        try {
            const completion = await onSubmitForm(values);
            if (!mounted.current) return; // 提交期間使用者換走了：不再動介面。
            // 登入成功但讀賬號失敗（token 已存、賬號沒讀到）：視窗留著，顯示提示，不靜默。
            if (completion.outcome === 'refresh-failed') {
                setErrorKey('login.formLoggedInRefreshFailed');
                return;
            }
            // completed / activation-declined：controller 已報完成，登入視窗按結局放動畫/關窗。
        } catch (caught) {
            console.warn('[FormLogin] login failed:', caught);
            if (!mounted.current) return;
            // 介面按錯誤 code 走 i18n；沒有對應項的 code 顯示通用失敗文案（兜底，不靜默）。
            const code = caught instanceof OnlineProviderError ? caught.code : null;
            setErrorKey(code ? form.errorKeys?.[code] ?? 'login.formErrorUnknown' : 'login.formErrorUnknown');
        } finally {
            if (mounted.current) setBusy(false);
        }
    };

    return (
        <div className="w-full max-w-[360px] px-0.5 py-1.5 pb-2.5">
            {form.noteKey && <div className="text-[13px] leading-relaxed text-[color:var(--st-t2)]">{t(form.noteKey)}</div>}
            {form.fields.map(field => (
                <label key={field.key} className="mt-3.5 block text-[13px] text-[color:var(--st-t2)]">
                    {field.labelKey ? t(field.labelKey) : (field.label ?? field.key)}
                    <div className="mt-2">
                        <TextField
                            type={field.type === 'text' ? undefined : field.type}
                            value={values[field.key] ?? ''}
                            onChange={value => setValues(prev => ({ ...prev, [field.key]: value }))}
                            placeholder={field.placeholderKey ? t(field.placeholderKey) : field.placeholder}
                            disabled={busy}
                        />
                    </div>
                </label>
            ))}
            {errorKey && (
                <div className="mt-3 rounded-lg border border-[color:var(--st-err)]/50 bg-[color-mix(in_srgb,var(--st-err)_13%,transparent)] px-3 py-2 text-[13px] font-semibold leading-relaxed text-[color:var(--st-err)] break-all">
                    {t(errorKey)}
                </div>
            )}
            <div className="mt-4">
                <Button
                    variant="primary"
                    disabled={!canSubmit}
                    onClick={() => void submit()}
                >
                    {busy ? t('home.loginMethodPending') : (form.submitLabelKey ? t(form.submitLabelKey) : (form.submitLabel ?? t('login.submit')))}
                </Button>
            </div>
        </div>
    );
};

export default FormLogin;
