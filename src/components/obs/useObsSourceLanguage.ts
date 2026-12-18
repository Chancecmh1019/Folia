import { useEffect } from 'react';
import i18n, { isSupportedManualLanguage, normalizeSupportedLanguage } from '../../i18n/config';

// src/components/obs/useObsSourceLanguage.ts
// Puts an OBS browser source in Folia's UI language. OBS's browser has none of the app's saved
// settings, so it would otherwise follow its own system language for the text it draws (the card).

/** Switches to the given language when it is one Folia ships; anything else leaves OBS's own. */
export const useObsSourceLanguage = (language: string | null | undefined) => {
    useEffect(() => {
        if (!language || (!isSupportedManualLanguage(language) && !/^zh(?:-|_|$)/i.test(language))) return;
        const supported = isSupportedManualLanguage(language) ? language : normalizeSupportedLanguage(language);
        if (supported === i18n.resolvedLanguage) return;
        // changeLanguage, not applyAppLanguagePreference: the source must not save a preference.
        void i18n.changeLanguage(supported);
    }, [language]);
};
