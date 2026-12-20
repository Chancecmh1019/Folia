import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ExternalLink, FolderOpen, Loader2, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import type { ProviderSetupAction, ProviderSetupStep, ProviderSetupView } from '../../../types/onlineMusic';
import { Button } from '../../modal/settings/kit/Button';
import { Status } from '../../modal/settings/kit/Status';
import { TextField } from '../../modal/settings/kit/TextField';
import { useKitReducedMotion } from '../../modal/settings/kit/motion';

// src/components/login/window/SetupChecklist.tsx
// 平臺的配置清單，畫在登入視窗那一塊畫和話的下面：一步一行，前面是序號（做完的是對勾，警告和出錯各有記號），
// 後面是標題、說明、原樣的事實、密碼框和操作。清單只有平臺給的資料（ProviderSetupView），這裡不認識任何平臺；
// 操作經賬戶 controller 的 runSetupAction 交給平臺。

type SetupChecklistProps = {
    view: ProviderSetupView;
    /** 平臺正在做一個操作：按鈕都不可按。 */
    busy: boolean;
    /** 做一個操作；回 true 是平臺做完了（交出的密碼框據此清空、收起）。 */
    onAction: (stepId: string, actionId: string, value?: string) => Promise<boolean>;
};

const MARK_CLASS: Record<ProviderSetupStep['state'], string> = {
    done: 'bg-[var(--login-pc)] text-[color:var(--login-on-pc)]',
    todo: 'text-[color:var(--st-t2)] shadow-[inset_0_0_0_1.5px_var(--st-line2)]',
    warn: 'bg-[color-mix(in_srgb,var(--st-warn)_16%,transparent)] text-[color:var(--st-warn)]',
    error: 'bg-[color-mix(in_srgb,var(--st-err)_14%,transparent)] text-[color:var(--st-err)]',
};

const MARK_ICON: Partial<Record<ProviderSetupStep['state'], LucideIcon>> = { done: Check, warn: TriangleAlert, error: X };

const ACTION_ICON: Partial<Record<ProviderSetupAction['kind'], LucideIcon>> = { link: ExternalLink, 'pick-file': FolderOpen };

/** 清單裡的一步。密碼框的內容只在這一行裡，交出去之後清空。 */
const SetupStepRow: React.FC<{
    step: ProviderSetupStep;
    index: number;
    busy: boolean;
    running: string | null;
    run: (step: ProviderSetupStep, action: ProviderSetupAction, value?: string) => Promise<boolean>;
}> = ({ step, index, busy, running, run }) => {
    const { t } = useTranslation();
    const reduced = useKitReducedMotion();
    const [secret, setSecret] = useState('');
    // 已經存過一份：框裡只畫掩碼，按「更換」才能填新的。
    const [changing, setChanging] = useState(false);
    const editing = Boolean(step.secret) && (!step.secret!.saved || changing);
    const MarkIcon = MARK_ICON[step.state];
    const actions = (step.actions ?? []).filter(action => action.kind !== 'submit-secret' || editing);

    const press = async (action: ProviderSetupAction) => {
        const value = action.kind === 'submit-secret' ? secret.trim() : undefined;
        const done = await run(step, action, value);
        if (done && action.kind === 'submit-secret') {
            setSecret('');
            setChanging(false);
        }
    };

    return (
        <li className="flex gap-3 border-t border-[var(--st-line)] py-3.5 first:border-t-0">
            <span
                aria-hidden
                className={`st-t-fast mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums transition-colors ${MARK_CLASS[step.state]}`}
            >
                {MarkIcon ? <MarkIcon size={13} /> : index + 1}
            </span>
            <div className="min-w-0 flex-1">
                <h4 className="text-[13px] font-semibold leading-[22px] text-[color:var(--st-t1)]">
                    {t(step.titleKey, step.params)}
                    <span className="sr-only">{` · ${t(`login.setupState.${step.state}`)}`}</span>
                </h4>
                {step.noteKey && (
                    <p className="mt-0.5 whitespace-pre-line text-xs leading-[18px] text-[color:var(--st-t2)]">{t(step.noteKey, step.params)}</p>
                )}
                {step.detail && (
                    <p className="mt-1.5 select-text font-mono text-[11px] leading-4 text-[color:var(--st-t3)] [overflow-wrap:anywhere]">{step.detail}</p>
                )}
                {step.secret && (
                    <label className="mt-2.5 block text-xs text-[color:var(--st-t2)]">
                        {t(step.secret.labelKey)}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            <TextField
                                type="password"
                                value={editing ? secret : '••••••••'}
                                onChange={setSecret}
                                disabled={!editing || busy}
                            />
                            {step.secret.saved && (
                                <Button
                                    variant="quiet"
                                    disabled={busy}
                                    onClick={() => {
                                        setChanging(value => !value);
                                        setSecret('');
                                    }}
                                >
                                    {t(changing ? 'login.setupSecretCancel' : 'login.setupSecretChange')}
                                </Button>
                            )}
                        </div>
                    </label>
                )}
                {actions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                        {actions.map(action => {
                            const key = `${step.id}:${action.id}`;
                            const Icon = ACTION_ICON[action.kind];
                            const empty = action.kind === 'submit-secret' && !secret.trim();
                            return (
                                <Button
                                    key={action.id}
                                    variant={action.primary ? 'primary' : undefined}
                                    // 連結不改清單，平臺在做操作時也能開啟。
                                    disabled={(busy && action.kind !== 'link') || empty}
                                    icon={running === key ? undefined : Icon}
                                    onClick={() => void press(action)}
                                >
                                    {running === key && <Loader2 size={14} className={reduced ? undefined : 'animate-spin'} />}
                                    {t(action.labelKey)}
                                </Button>
                            );
                        })}
                    </div>
                )}
            </div>
        </li>
    );
};

export const SetupChecklist: React.FC<SetupChecklistProps> = ({ view, busy, onAction }) => {
    const { t } = useTranslation();
    // 正在做的是哪一步的哪一個操作：那個按鈕轉圈。
    const [running, setRunning] = useState<string | null>(null);
    // 操作是非同步的：做的時候視窗關了、清單收起了，晚到的回答不再動介面。
    const mounted = useRef(true);
    useEffect(() => () => { mounted.current = false; }, []);

    const run = async (step: ProviderSetupStep, action: ProviderSetupAction, value?: string): Promise<boolean> => {
        const key = `${step.id}:${action.id}`;
        setRunning(key);
        try {
            return await onAction(step.id, action.id, value);
        } finally {
            if (mounted.current) setRunning(current => (current === key ? null : current));
        }
    };

    return (
        <div className="mt-5 border-t border-[var(--st-line)] pt-1">
            <ol className="m-0 list-none p-0">
                {view.steps.map((step, index) => (
                    <SetupStepRow key={step.id} step={step} index={index} busy={busy} running={running} run={run} />
                ))}
            </ol>
            {view.message && (
                <div className="pb-1 pt-2">
                    <Status tone={view.message.tone}>{t(view.message.key, view.params)}</Status>
                </div>
            )}
        </div>
    );
};

export default SetupChecklist;
