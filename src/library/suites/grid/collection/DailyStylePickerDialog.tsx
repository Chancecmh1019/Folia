import React, { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ThemedDialog from '../../../../components/shared/ThemedDialog';
import { SheetButton } from '../../../../components/shared/Sheet';
import { Tabs } from '../../../../components/modal/settings/kit/Tabs';
import type { DailyStyleGroup, DailyStyleSelection } from '../../../../types/onlineMusic';
import { toggleDailyStyleTag } from '../../../core/collection/dailyStyle';

// src/library/suites/grid/collection/DailyStylePickerDialog.tsx
// 每日推薦的風格選擇（#938）：上面是平臺的風格分組（曲風、情緒……），下面是這一組的風格，可以選幾個；
// 一次只能選同一組裡的，點了別的組的風格就從那一組重新選（core/collection/dailyStyle）。確認才交出去。

type DailyStylePickerDialogProps = {
    isOpen: boolean;
    isDaylight: boolean;
    groups: readonly DailyStyleGroup[];
    /** 風格分組沒取到：給失敗的說明和重試。 */
    groupsFailed: boolean;
    /** 賬號現在選的風格：開啟時從它開始。 */
    selection: DailyStyleSelection | null;
    onRetryGroups: () => void;
    onConfirm: (selection: DailyStyleSelection) => void;
    onClose: () => void;
};

const DailyStylePickerDialog: React.FC<DailyStylePickerDialogProps> = ({
    isOpen,
    isDaylight,
    groups,
    groupsFailed,
    selection,
    onRetryGroups,
    onConfirm,
    onClose,
}) => {
    const { t } = useTranslation();
    const [draft, setDraft] = useState<DailyStyleSelection | null>(selection);
    const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

    // 每次開啟都從賬號現在的選擇開始，停在它那一組。只看 isOpen：開著的時候 selection 變了（換歌帶回來）不該沖掉選到一半的草稿。
    useEffect(() => {
        if (!isOpen) return;
        setDraft(selection);
        setActiveGroupId(selection?.groupId ?? null);
    }, [isOpen]);

    const activeGroup = groups.find(group => group.id === activeGroupId) ?? groups[0];
    const canConfirm = Boolean(draft && draft.tagIds.length > 0);

    return (
        <ThemedDialog
            isOpen={isOpen}
            onClose={onClose}
            isDaylight={isDaylight}
            size="m"
            title={t('home.dailyStylePickerTitle')}
            description={t('home.dailyStylePickerDescription')}
            footer={(
                <>
                    <SheetButton onClick={onClose}>{t('status.cancel')}</SheetButton>
                    <SheetButton variant="primary" disabled={!canConfirm} onClick={() => draft && onConfirm(draft)}>
                        {t('status.confirm')}
                    </SheetButton>
                </>
            )}
        >
            {groups.length === 0 ? (
                <div className="flex items-center gap-2 py-6 text-[13px] text-[color:var(--st-t2)]">
                    {groupsFailed ? (
                        <>
                            {t('home.dailyStyleGroupsFailed')}
                            <button type="button" onClick={onRetryGroups} className="text-[color:var(--st-t1)] underline underline-offset-2">
                                {t('ui.retry')}
                            </button>
                        </>
                    ) : (
                        <>
                            <Loader2 size={14} className="animate-spin" />
                            {t('home.dailyStyleLoading')}
                        </>
                    )}
                </div>
            ) : (
                <>
                    <Tabs
                        tabs={groups.map(group => ({ id: group.id, label: group.name, dot: draft?.groupId === group.id && draft.tagIds.length > 0 }))}
                        activeId={activeGroup?.id ?? null}
                        onSelect={setActiveGroupId}
                        label={t('home.dailyStylePickerTitle')}
                    />
                    <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={activeGroup?.name}>
                        {(activeGroup?.tags ?? []).map(tag => {
                            const checked = draft?.groupId === activeGroup?.id && draft.tagIds.includes(tag.id);
                            return (
                                <button
                                    key={tag.id}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={checked}
                                    onClick={() => activeGroup && setDraft(current => toggleDailyStyleTag(current, activeGroup.id, tag.id))}
                                    className={`st-t-fast inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-[13px] transition-[background-color,color,box-shadow,scale] active:scale-[0.97] ${checked
                                        ? 'bg-[var(--st-accent)] pl-2.5 text-[color:var(--st-on-accent)]'
                                        : 'text-[color:var(--st-t2)] shadow-[inset_0_0_0_1px_var(--st-t3)] hover:bg-[var(--st-fill)] hover:text-[color:var(--st-t1)]'}`}
                                >
                                    {checked && <Check size={13} strokeWidth={2.5} aria-hidden />}
                                    {tag.name}
                                </button>
                            );
                        })}
                    </div>
                </>
            )}
        </ThemedDialog>
    );
};

export default DailyStylePickerDialog;
