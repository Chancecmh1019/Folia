import React, { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Check, Loader2, Plus } from 'lucide-react';
import type { DailyStyleSelection } from '../../../types/onlineMusic';
import { toggleDailyStyleTag } from '../../core/collection/dailyStyle';
import type { BravaisSeamForm } from './bravaisSeamModels';
import { BravaisSeamFlip } from './BravaisSeamFlip';

// src/library/suites/bravais/BravaisSeamFormView.tsx
// 縫的表單態（設計稿 §10.1「表單態」）：縫原地翻成輸入框、確認或選擇列表，完成或取消後再翻回。不是導航，不寫 history。
// - rename：橫排輸入框（初值是現在的名字），Enter 提交，沒改成就停在這裡並顯示原因；
// - confirm-delete：標題 + 說明 +「刪除 / 取消」，確認按鈕拿到焦點（Enter 確認）；
// - pick-playlist：可寫的 Navidrome 歌單（橫排列表，與面板列表同一種行），頂上「新建歌單…」在同一個表單裡展開輸入框；
// - pick-daily-style：每日推薦的風格（#938），一排分組、這一組的風格，選幾個再「儲存」。選到一半的風格記在這裡，不經過層描述。
// 輸入框是非受控的：打字不經過層描述（不讓 stage 每個字都重算），只在提交時把值交給 surface。
// Esc：輸入框裡自己處理（先收起新建輸入框，再撤銷）；焦點在按鈕上時由牆的 Esc 階梯的「表單」一級撤銷。
// 「新建歌單…」與它展開的輸入框之間翻一格（繞 X 軸，BravaisSeamFlip）；出錯的一行淡入（CSS）。

const FormInput: React.FC<{
    initial: string;
    placeholder?: string;
    submitLabel: string;
    cancelLabel: string;
    pending: boolean;
    onSubmit: (value: string) => void;
    onCancel: () => void;
    name: string;
}> = ({ initial, placeholder, submitLabel, cancelLabel, pending, onSubmit, onCancel, name }) => {
    const inputRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        const input = inputRef.current;
        if (!input) return;
        input.focus({ preventScroll: true });
        input.select();
    }, []);
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!pending) onSubmit(inputRef.current?.value ?? '');
    };
    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
    };
    return (
        <form className="bravais-form-input" onSubmit={submit}>
            <input ref={inputRef} name={name} defaultValue={initial} placeholder={placeholder} autoComplete="off" spellCheck={false} onKeyDown={onKeyDown} />
            <span className="bravais-form-buttons">
                <button type="submit" className="bravais-chrome-button is-primary" data-bravais-form-action="submit" disabled={pending}>
                    {pending && <Loader2 aria-hidden className="animate-spin" />}{submitLabel}
                </button>
                <button type="button" className="bravais-chrome-button" data-bravais-form-action="cancel" onClick={onCancel}>{cancelLabel}</button>
            </span>
        </form>
    );
};

/** 風格選擇：開啟時從賬號現在的選擇開始、停在它那一組；一次只能選同一組裡的（core/collection/dailyStyle）。 */
const DailyStylePicker: React.FC<{ form: BravaisSeamForm }> = ({ form }) => {
    const groups = form.dailyStyle?.groups ?? [];
    const initial = form.dailyStyle?.selection ?? null;
    const [draft, setDraft] = useState<DailyStyleSelection | null>(initial);
    const [activeGroupId, setActiveGroupId] = useState<string | null>(initial?.groupId ?? null);
    const activeGroup = groups.find(group => group.id === activeGroupId) ?? groups[0];
    const { labels, pending } = form;
    const cancelButton = (
        <button type="button" className="bravais-chrome-button" data-bravais-form-action="cancel" onClick={form.onCancel}>{labels.cancel}</button>
    );

    if (groups.length === 0) {
        const style = form.dailyStyle;
        return (
            <>
                {style?.failed ? (
                    <p className="bravais-form-message">{style.failedLabel}</p>
                ) : labels.empty && (
                    <p className="bravais-form-message"><Loader2 aria-hidden className="animate-spin" /> {labels.empty}</p>
                )}
                <span className="bravais-form-buttons">
                    {style?.failed && (
                        <button type="button" className="bravais-chrome-button is-primary" data-bravais-form-action="retry" onClick={style.onRetry}>{style.retryLabel}</button>
                    )}
                    {cancelButton}
                </span>
            </>
        );
    }
    return (
        <>
            <div className="bravais-form-style-groups" role="tablist" aria-label={labels.title}>
                {groups.map(group => {
                    const active = group.id === activeGroup?.id;
                    const picked = draft?.groupId === group.id && draft.tagIds.length > 0;
                    return (
                        <button key={group.id} type="button" role="tab" aria-selected={active}
                            className={`bravais-form-style-group${active ? ' is-active' : ''}${picked ? ' has-picks' : ''}`}
                            data-bravais-form-style-group={group.id} onClick={() => setActiveGroupId(group.id)}>
                            {group.name}
                        </button>
                    );
                })}
            </div>
            <div className="bravais-form-style-tags" role="group" aria-label={activeGroup?.name}>
                {(activeGroup?.tags ?? []).map(tag => {
                    const checked = draft?.groupId === activeGroup?.id && draft.tagIds.includes(tag.id);
                    return (
                        <button key={tag.id} type="button" role="checkbox" aria-checked={checked}
                            className={`bravais-form-style-tag${checked ? ' is-on' : ''}`} data-bravais-form-style-tag={tag.id} disabled={pending}
                            onClick={() => activeGroup && setDraft(current => toggleDailyStyleTag(current, activeGroup.id, tag.id))}>
                            {checked && <Check aria-hidden strokeWidth={2.5} />}
                            {tag.name}
                        </button>
                    );
                })}
            </div>
            <span className="bravais-form-buttons">
                <button type="button" className="bravais-chrome-button is-primary" data-bravais-form-action="submit"
                    disabled={pending || !draft || draft.tagIds.length === 0} onClick={() => draft && form.onPickDailyStyle?.(draft)}>
                    {pending && <Loader2 aria-hidden className="animate-spin" />}{labels.submit}
                </button>
                {cancelButton}
            </span>
        </>
    );
};

const BravaisSeamFormView: React.FC<{ form: BravaisSeamForm }> = ({ form }) => {
    const { state, labels, pending } = form;
    const confirmRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (state.kind === 'confirm-delete') confirmRef.current?.focus({ preventScroll: true });
    }, [state.kind]);

    return (
        <div className="bravais-seam-form" data-bravais-form={state.kind} data-bravais-form-id={form.formId} role="group" aria-label={labels.title}>
            <h2 className="bravais-form-title">{labels.title}</h2>
            {labels.message && <p className="bravais-form-message">{labels.message}</p>}
            {state.kind === 'rename' && (
                <FormInput
                    name="bravais-rename"
                    initial={state.initial}
                    placeholder={labels.placeholder}
                    submitLabel={labels.submit}
                    cancelLabel={labels.cancel}
                    pending={pending}
                    onSubmit={form.onSubmit}
                    onCancel={form.onCancel}
                />
            )}
            {state.kind === 'confirm-delete' && (
                <span className="bravais-form-buttons">
                    <button ref={confirmRef} type="button" className="bravais-chrome-button is-primary is-danger" data-bravais-form-action="confirm"
                        disabled={pending} onClick={() => form.onSubmit('')}>
                        {pending && <Loader2 aria-hidden className="animate-spin" />}{labels.submit}
                    </button>
                    <button type="button" className="bravais-chrome-button" data-bravais-form-action="cancel" onClick={form.onCancel}>{labels.cancel}</button>
                </span>
            )}
            {state.kind === 'pick-playlist' && (
                <>
                    {(state.creating || (form.onStartCreate && labels.createLabel)) && <BravaisSeamFlip axis="x" flipKey={state.creating ? 'creating' : 'list'}>
                        {state.creating ? (
                            <FormInput
                                name="bravais-create-playlist"
                                initial=""
                                placeholder={labels.placeholder}
                                submitLabel={labels.submit}
                                cancelLabel={labels.cancel}
                                pending={pending}
                                onSubmit={form.onSubmit}
                                onCancel={form.onCancel}
                            />
                        ) : form.onStartCreate && labels.createLabel && (
                            <button type="button" className="bravais-form-row is-create" data-bravais-form-action="create" onClick={() => form.onStartCreate?.()}>
                                <Plus aria-hidden />{labels.createLabel}
                            </button>
                        )}
                    </BravaisSeamFlip>}
                    <div className="bravais-form-list" role="listbox" aria-label={labels.title}>
                        {(form.playlists ?? []).map(playlist => (
                            <button key={playlist.id} type="button" role="option" aria-selected={false} className="bravais-form-row"
                                data-bravais-form-playlist={playlist.id} disabled={pending} onClick={() => form.onPick?.(playlist.id)}>
                                {playlist.name}
                            </button>
                        ))}
                        {(form.playlists ?? []).length === 0 && labels.empty && <p className="bravais-form-message">{labels.empty}</p>}
                    </div>
                    {!state.creating && (
                        <span className="bravais-form-buttons">
                            <button type="button" className="bravais-chrome-button" data-bravais-form-action="cancel" onClick={form.onCancel}>{labels.cancel}</button>
                        </span>
                    )}
                </>
            )}
            {state.kind === 'pick-daily-style' && <DailyStylePicker form={form} />}
            {state.error && <p className="bravais-form-error" role="alert" data-bravais-form-error>{state.error}</p>}
        </div>
    );
};

export default BravaisSeamFormView;
