import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { resolveAppCopyLanguage } from '../../../i18n/languageLabels';
import { buildYtifyGuestPage } from '../../../services/onlineMusic/web/ytifyGuestPlayer';
import ThemedDialog from '../../shared/ThemedDialog';

const COPY = {
    'zh-TW': {
        title: 'ytify 訪客播放器（測試）',
        description: '請在播放器內搜尋歌曲與開啟歌詞，不需登入 Folia。播放及歌詞由 ytify 提供，未同步到 Folia 的時間軸或動態效果。關閉此視窗會停止播放。',
    },
    en: {
        title: 'ytify guest player (experimental)',
        description: 'Search for music and open lyrics in the player without signing in to Folia. ytify controls playback and lyrics; they do not sync with Folia’s timeline or effects. Closing this window stops playback.',
    },
    ja: {
        title: 'ytify ゲストプレーヤー（試験版）',
        description: 'Folia にログインせず、プレーヤー内で楽曲を検索し、歌詞を表示できます。再生と歌詞は ytify が提供し、Folia の再生位置や視覚効果とは同期しません。このウィンドウを閉じると再生が停止します。',
    },
    ko: {
        title: 'ytify 게스트 플레이어(시험판)',
        description: 'Folia에 로그인하지 않고 플레이어에서 곡을 검색하고 가사를 열 수 있습니다. 재생과 가사는 ytify에서 제공하며 Folia의 재생 위치나 시각 효과와 동기화되지 않습니다. 이 창을 닫으면 재생이 멈춥니다.',
    },
} as const;

export const ytifyGuestCopy = (language: string | undefined) => COPY[resolveAppCopyLanguage(language)];

export default function YtifyGuestPlayerDialog({ query, isDaylight, onClose }: {
    query: string; isDaylight: boolean; onClose(): void;
}) {
    const { i18n } = useTranslation();
    const copy = ytifyGuestCopy(i18n.resolvedLanguage ?? i18n.language);
    // Capture the query only when the listener opens the player; background edits must not restart it.
    const [page] = useState(() => buildYtifyGuestPage(query));
    useEffect(() => {
        const stop = () => { if (document.hidden) onClose(); };
        document.addEventListener('visibilitychange', stop);
        return () => document.removeEventListener('visibilitychange', stop);
    }, [onClose]);

    return <ThemedDialog isOpen title={copy.title} description={copy.description} onClose={onClose}
        isDaylight={isDaylight} size="l">
        <iframe src={page} title={copy.title} sandbox="allow-scripts allow-same-origin" allow="autoplay"
            referrerPolicy="strict-origin-when-cross-origin"
            className="block h-[min(65dvh,640px)] min-h-[320px] w-full rounded border-0" />
    </ThemedDialog>;
}
