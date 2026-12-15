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
            <div className="mt-4 space-y-4">
                {notes.sections.map(section => (
                    <section key={section.kind} aria-labelledby={`release-notes-${section.kind}`}>
                        <h3 id={`release-notes-${section.kind}`} className="mb-2 text-xs font-semibold text-[color:var(--st-t2)]">
                            {section.title}
                        </h3>
                        <ul className="st-card overflow-hidden rounded-xl bg-[var(--st-card)] shadow-[0_0_0_1px_var(--st-line)]">
                            {section.items.map(item => (
                                <li key={item.id} className="st-row relative px-4 py-3 text-sm leading-5 text-[color:var(--st-t1)]">
                                    <p lang="en" className="font-semibold [overflow-wrap:anywhere]">
                                        <code className="mr-1.5 text-xs text-[color:var(--st-t2)]">{item.code}</code>{' '}
                                        {item.summary}
                                    </p>
                                    <p className="mt-1 text-[13px] text-[color:var(--st-t2)]">{item.detail}</p>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
        </>
    );
};
