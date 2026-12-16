import { useTranslation } from 'react-i18next';
import { audiusGuestCopy } from '../../../i18n/audiusGuestCopy';

export function AudiusSourceNotice() {
    const { i18n } = useTranslation();
    const copy = audiusGuestCopy(i18n.resolvedLanguage ?? i18n.language);
    return (
        <p className="search-source-notice">
            <span>{copy.session}</span>{' '}
            <a href="https://audius.co/documents/ApiTerms.pdf" target="_blank" rel="noopener noreferrer">
                {copy.terms}
            </a>{' · '}
            <a href="https://audius.co/documents/PrivacyPolicy.pdf" target="_blank" rel="noopener noreferrer">
                {copy.privacy}
            </a>
        </p>
    );
}
