import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { buildSoundCloudPublicWidget } from '../../../services/onlineMusic/web/soundCloudOfficialWidget';
import ThemedDialog from '../../shared/ThemedDialog';

const COPY = {
    'zh-TW': {
        title: 'SoundCloud 官方播放器',
        note: '請貼上公開的 SoundCloud 曲目連結。播放與音量由 SoundCloud 官方播放器控制；此模式不會同步 Folia 的歌詞或播放佇列。',
        input: '公開的 SoundCloud 曲目連結',
        load: '載入官方播放器',
        invalid: '請輸入公開曲目的完整 SoundCloud 網址。此模式不接受私人分享連結或播放清單。',
        open: '在 SoundCloud 開啟',
        search: '前往 SoundCloud 搜尋',
    },
    en: {
        title: 'Official SoundCloud player',
        note: 'Paste a public SoundCloud track link. The official SoundCloud player controls playback and volume. This mode does not sync Folia’s lyrics or queue.',
        input: 'Public SoundCloud track link',
        load: 'Load the official player',
        invalid: 'Please enter the full SoundCloud URL for a public track. This mode does not accept private share links or playlists.',
        open: 'Open on SoundCloud',
        search: 'Search on SoundCloud',
    },
    ja: {
        title: 'SoundCloud 公式プレーヤー',
        note: 'SoundCloud の公開トラックのリンクを貼り付けてください。再生と音量は SoundCloud の公式プレーヤーで操作できます。このモードでは Folia の歌詞と再生キューは同期しません。',
        input: 'SoundCloud の公開トラックのリンク',
        load: '公式プレーヤーを読み込む',
        invalid: 'SoundCloud の公開トラックの完全な URL を入力してください。限定公開の共有リンクやプレイリストには対応していません。',
        open: 'SoundCloud で開く',
        search: 'SoundCloud で検索する',
    },
    ko: {
        title: 'SoundCloud 공식 플레이어',
        note: '공개 SoundCloud 트랙의 링크를 붙여 넣어 주세요. 재생과 음량은 SoundCloud 공식 플레이어에서 조절하실 수 있습니다. 이 모드에서는 Folia의 가사와 재생 대기열이 동기화되지 않습니다.',
        input: '공개 SoundCloud 트랙 링크',
        load: '공식 플레이어 불러오기',
        invalid: '공개 트랙의 전체 SoundCloud 주소를 입력해 주세요. 비공개 공유 링크와 재생목록은 지원하지 않습니다.',
        open: 'SoundCloud에서 열기',
        search: 'SoundCloud에서 검색하기',
    },
} as const;

export function officialSoundCloudCopy(language: string) {
    const normalized = language.toLowerCase().split(/[-_]/u)[0];
    return normalized === 'zh' ? COPY['zh-TW'] : normalized === 'ja' ? COPY.ja : normalized === 'ko' ? COPY.ko : COPY.en;
}

type Props = { query: string; isDaylight: boolean; onClose(): void; onLoad?(): void };

export default function OfficialSoundCloudWidgetDialog({ query, isDaylight, onClose, onLoad }: Props) {
    const { i18n } = useTranslation();
    const copy = officialSoundCloudCopy(i18n.resolvedLanguage ?? i18n.language ?? 'en');
    const [link, setLink] = useState(() => buildSoundCloudPublicWidget(query) ? query : '');
    const [player, setPlayer] = useState<ReturnType<typeof buildSoundCloudPublicWidget>>(null);
    const [invalid, setInvalid] = useState(false);
    const search = new URL('https://soundcloud.com/search/sounds');
    if (query.trim() && !buildSoundCloudPublicWidget(query)) search.searchParams.set('q', query.trim().slice(0, 160));

    useEffect(() => {
        const clearWhileHidden = () => { if (document.hidden) setPlayer(null); };
        document.addEventListener('visibilitychange', clearWhileHidden);
        return () => document.removeEventListener('visibilitychange', clearWhileHidden);
    }, []);

    return <ThemedDialog isOpen isDaylight={isDaylight} size="m" onClose={onClose} title={copy.title} description={copy.note}>
        <form className="mb-3 flex flex-wrap gap-2" onSubmit={event => {
            event.preventDefault();
            const next = buildSoundCloudPublicWidget(link);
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
            <iframe key={player.embed} src={player.embed} title={copy.title} referrerPolicy="strict-origin-when-cross-origin"
                className="block h-[220px] w-full rounded border-0" />
            <a className="mt-2 inline-block text-sm underline" href={player.watch} target="_blank" rel="noreferrer">{copy.open}</a>
        </div>}
    </ThemedDialog>;
}
