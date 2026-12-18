import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { buildOfficialYouTubeVideo, readYouTubeVideoId } from '../../../services/onlineMusic/web/youtubeOfficialEmbed';
import ThemedDialog from '../../shared/ThemedDialog';

const COPY = {
    'zh-TW': {
        title: 'YouTube 官方播放器',
        note: '請貼上 YouTube Music 歌曲或 YouTube 影片連結。這是可見的官方影片播放器，不是 Folia 的 YouTube Music 原生音源。作品能否播放由 YouTube 決定；這個模式不會同步 Folia 的歌詞或佇列。',
        input: 'YouTube Music 或 YouTube 連結',
        load: '載入官方播放器',
        invalid: '請輸入有效的 YouTube Music 歌曲或 YouTube 影片連結。',
        open: '在 YouTube Music 開啟',
        search: '前往 YouTube Music 搜尋',
        controls: '請使用影片播放器的播放、暫停及進度控制。',
    },
    en: {
        title: 'Official YouTube player',
        note: 'Paste a YouTube Music song link or a YouTube video link. This visible official video player is separate from Folia’s native YouTube Music source. YouTube controls availability. Folia’s lyrics and queue do not sync in this mode.',
        input: 'YouTube Music or YouTube link',
        load: 'Load the official player',
        invalid: 'Please enter a valid YouTube Music song link or YouTube video link.',
        open: 'Open in YouTube Music',
        search: 'Search on YouTube Music',
        controls: 'Please use the video player’s controls to play, pause or seek.',
    },
    ja: {
        title: 'YouTube 公式プレーヤー',
        note: 'YouTube Music の楽曲または YouTube の動画のリンクを貼り付けてください。動画を表示する公式プレーヤーで、Folia の YouTube Music 音源とは別の機能です。再生の可否は YouTube が決定します。このモードでは Folia の歌詞と再生キューは同期しません。',
        input: 'YouTube Music または YouTube のリンク',
        load: '公式プレーヤーを読み込む',
        invalid: '有効な YouTube Music の楽曲または YouTube の動画のリンクを入力してください。',
        open: 'YouTube Music で開く',
        search: 'YouTube Music で検索する',
        controls: '再生、一時停止、再生位置の移動には、動画プレーヤーの操作ボタンをご利用ください。',
    },
    ko: {
        title: 'YouTube 공식 플레이어',
        note: 'YouTube Music의 곡 또는 YouTube 동영상 링크를 붙여 넣어 주세요. 동영상이 표시되는 공식 플레이어이며 Folia의 YouTube Music 음원과는 별개입니다. 재생 가능 여부는 YouTube가 결정합니다. 이 모드에서는 Folia의 가사와 재생 대기열이 동기화되지 않습니다.',
        input: 'YouTube Music 또는 YouTube 링크',
        load: '공식 플레이어 불러오기',
        invalid: '유효한 YouTube Music 곡 또는 YouTube 동영상 링크를 입력해 주세요.',
        open: 'YouTube Music에서 열기',
        search: 'YouTube Music에서 검색하기',
        controls: '재생, 일시 정지, 재생 위치 이동은 동영상 플레이어의 버튼을 사용해 주세요.',
    },
} as const;

export function officialYouTubeCopy(language: string) {
    const normalized = language.toLowerCase().split(/[-_]/u)[0];
    return normalized === 'zh' ? COPY['zh-TW'] : normalized === 'ja' ? COPY.ja : normalized === 'ko' ? COPY.ko : COPY.en;
}

type Props = { query: string; isDaylight: boolean; onClose(): void; onLoad?(): void };

export default function OfficialYouTubePlayerDialog({ query, isDaylight, onClose, onLoad }: Props) {
    const { i18n } = useTranslation();
    const copy = officialYouTubeCopy(i18n.resolvedLanguage ?? i18n.language ?? 'en');
    const [link, setLink] = useState(() => readYouTubeVideoId(query) ? query : '');
    const [player, setPlayer] = useState<ReturnType<typeof buildOfficialYouTubeVideo>>(null);
    const [invalid, setInvalid] = useState(false);
    const search = new URL('https://music.youtube.com/search');
    if (query.trim() && !readYouTubeVideoId(query)) search.searchParams.set('q', query.trim().slice(0, 160));

    useEffect(() => {
        // Do not leave an official player running in a hidden tab. Returning
        // requires an explicit load and an explicit press of its play button.
        const clearWhileHidden = () => { if (document.hidden) setPlayer(null); };
        document.addEventListener('visibilitychange', clearWhileHidden);
        return () => document.removeEventListener('visibilitychange', clearWhileHidden);
    }, []);

    return <ThemedDialog isOpen isDaylight={isDaylight} size="m" onClose={onClose} title={copy.title} description={copy.note}>
        <form className="mb-3 flex flex-wrap gap-2" onSubmit={event => {
            event.preventDefault();
            const id = readYouTubeVideoId(link);
            const next = id ? buildOfficialYouTubeVideo(id) : null;
            setInvalid(!next);
            if (next) {
                onLoad?.();
                setPlayer(next);
            }
        }}>
            <input type="text" inputMode="url" autoComplete="off" maxLength={512} aria-label={copy.input}
                className="min-w-0 flex-1 rounded border bg-transparent px-2 py-1" value={link}
                onChange={event => { setLink(event.target.value); setInvalid(false); }} />
            <button className="search-flat-button rounded px-3 py-2 text-sm" type="submit">{copy.load}</button>
        </form>
        {invalid && <p role="alert" className="mb-2 text-sm">{copy.invalid}</p>}
        <a className="mb-2 inline-block text-sm underline" href={search.href} target="_blank" rel="noreferrer">{copy.search}</a>
        {player && <div>
            <iframe key={player.embed} src={player.embed} referrerPolicy="strict-origin-when-cross-origin"
                title={copy.title} allow="encrypted-media; picture-in-picture" allowFullScreen
                className="block aspect-video min-h-[200px] min-w-[200px] w-full rounded border-0" />
            <p className="mt-2 text-sm">{copy.controls}</p>
            <a className="mt-2 inline-block text-sm underline" href={player.watch} target="_blank" rel="noreferrer">{copy.open}</a>
        </div>}
    </ThemedDialog>;
}
