import React from 'react';
import { useTranslation } from 'react-i18next';
import { getInstalledReleaseVersion, getMissingReleaseNotesMessage, getReleaseNotes } from './newFeaturesRelease';

export const NewFeaturesIntro: React.FC<{ version?: string | null }> = ({ version = getInstalledReleaseVersion() }) => {
    const { i18n } = useTranslation();
    const language = i18n?.resolvedLanguage ?? i18n?.language;
    const notes = getReleaseNotes(version, language);
    if (!notes) {
        return <p className="text-[13px] leading-[21px] text-[color:var(--st-t1)]">{getMissingReleaseNotesMessage(language)}</p>;
    }

    return (
        <>
            <p className="text-[13px] leading-[21px] text-[color:var(--st-t1)]">{notes.intro}</p>
            <ul className="st-card mt-3.5 overflow-hidden rounded-xl bg-[var(--st-card)] shadow-[0_0_0_1px_var(--st-line)]">
                {notes.items.map(item => (
                    <li key={item} className="st-row relative px-4 py-3 text-sm leading-5 text-[color:var(--st-t1)]">{item}</li>
                ))}
            </ul>
        </>
    );
};
