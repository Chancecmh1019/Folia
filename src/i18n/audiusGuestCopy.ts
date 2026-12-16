// Translations for a preview-only source; kept out of the shared locale dictionaries.
const copy = {
    en: ['Audius tracks are available for the current session only.', 'Audius API Terms', 'Audius Privacy Policy', 'This track is available for this session only; notes for it are not saved.'],
    'zh-TW': ['Audius 曲目僅在本次使用期間提供。', 'Audius API 條款', 'Audius 隱私政策', '此曲目僅在本次使用期間提供，無法儲存歌曲註記。'],
    'zh-CN': ['Audius 曲目仅在本次使用期间提供。', 'Audius API 条款', 'Audius 隐私政策', '此曲目仅在本次使用期间提供，无法保存歌曲注释。'],
    ja: ['Audius の楽曲は現在のセッション中のみ利用できます。', 'Audius API 利用規約', 'Audius プライバシーポリシー', 'この楽曲は現在のセッション中のみ利用でき、メモは保存されません。'],
    ko: ['Audius 곡은 현재 세션에서만 사용할 수 있습니다.', 'Audius API 이용약관', 'Audius 개인정보 처리방침', '이 곡은 현재 세션에서만 사용할 수 있으며 메모는 저장되지 않습니다.'],
    in: ['Lagu Audius hanya tersedia untuk sesi saat ini.', 'Ketentuan API Audius', 'Kebijakan Privasi Audius', 'Lagu ini hanya tersedia untuk sesi ini; catatannya tidak disimpan.'],
    vi: ['Các bài hát của Audius chỉ khả dụng trong phiên hiện tại.', 'Điều khoản API Audius', 'Chính sách bảo mật Audius', 'Bài hát chỉ khả dụng trong phiên này; ghi chú không được lưu.'],
} as const;

export const audiusGuestCopy = (language: string | undefined) => {
    const locale = language?.toLowerCase().replace('_', '-') ?? 'en';
    const tag = locale === 'zh-tw' || locale === 'zh-hk' || locale.startsWith('zh-hant') ? 'zh-TW'
        : locale.startsWith('zh') ? 'zh-CN'
        : locale.startsWith('id') ? 'in'
        : locale.split('-')[0];
    const [session, terms, privacy, notes] = Object.hasOwn(copy, tag) ? copy[tag as keyof typeof copy] : copy.en;
    return { session, terms, privacy, notes };
};
