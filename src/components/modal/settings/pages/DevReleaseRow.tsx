import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Row, type SettingsOptionDef } from '../kit';

type CheckState = DevReleaseCheckResult | { status: 'idle' | 'checking' };

export function DevReleaseRow({ option }: { option: SettingsOptionDef }) {
    const { t } = useTranslation();
    const [result, setResult] = useState<CheckState>({ status: 'idle' });
    const [openError, setOpenError] = useState(false);
    const api = window.electron;
    const check = async () => {
        if (!api?.checkForDevRelease || result.status === 'checking') return;
        setOpenError(false);
        setResult({ status: 'checking' });
        try {
            setResult(await api.checkForDevRelease());
        } catch {
            setResult({ status: 'error' });
        }
    };
    const open = async (version: string) => {
        setOpenError(false);
        try {
            if (!await api?.openDevRelease?.(version)) setOpenError(true);
        } catch {
            setOpenError(true);
        }
    };
    const notice = openError || result.status === 'error' || result.status === 'unsupported'
        ? t('options.devReleaseError')
        : result.status === 'latest' ? t('options.devReleaseNone')
            : result.status === 'available' ? t('options.devReleaseFound', { version: result.version })
                : undefined;
    return (
        <Row option={option} hint={t('options.devReleaseHint')} notice={notice}>
            <Button variant="quiet" disabled={!api?.checkForDevRelease || result.status === 'checking'}
                onClick={() => void check()}>
                {t(result.status === 'checking' ? 'options.updateChecking' : 'options.devReleaseCheck')}
            </Button>
            {result.status === 'available' && (
                <Button onClick={() => void open(result.version)}>{t('options.devReleaseDownload')}</Button>
            )}
        </Row>
    );
}
