import type { FoliumCommandDef, FoliumLabel, FoliumRegistryHandle } from '@folia/folium';
import { LxImportFailed } from './lxTransport';
import type { LxState, LxTransport } from './lxTransport';

// sources/lxmusic/client/lxCommands.ts
// 洛雪音源的指令碼管理：四條命令（命令面板和模組面板裡這個模組的那一行），不另造介面。
// 「切換」「移除」「搜尋平臺」的選項來自指令碼庫的狀態，狀態變了就把命令重新登記一遍。
// 命令的名字是 FoliumLabel（各語言都寫在這裡）；執行後的提示走模組的語言表。

const label = (zh: string, en: string, ja: string, ko: string): FoliumLabel => ({ 'zh-TW': zh, en, ja, ko });
const plain = (text: string): FoliumLabel => label(text, text, text, text);

const PLATFORM_LABELS: Record<string, FoliumLabel> = {
    kw: label('酷我', 'Kuwo', 'Kuwo', 'Kuwo'),
    kg: label('酷狗', 'Kugou', 'Kugou', 'Kugou'),
    tx: label('QQ 音樂', 'QQ Music', 'QQ Music', 'QQ Music'),
    wy: label('網易雲', 'NetEase', 'NetEase', 'NetEase'),
};

export interface LxCommandsEnv {
    transport: LxTransport;
    register(def: FoliumCommandDef): FoliumRegistryHandle;
    translate(key: string, params?: Record<string, string | number>): string;
    /** 指令碼庫的狀態變了（匯入、切換、移除、換平臺之後）。 */
    onState(state: LxState): void;
}

const scriptLabel = (script: LxState['scripts'][number]): FoliumLabel => (
    plain(script.version ? `${script.name} (${script.version})` : script.name)
);

/** 登記命令；回一個「狀態變了，重新登記」的函式。 */
export const createLxCommands = (env: LxCommandsEnv): ((state: LxState) => void) => {
    let dynamic: FoliumRegistryHandle[] = [];
    const apply = (state: LxState) => {
        env.onState(state);
        return state;
    };

    env.register({
        id: 'import-script',
        label: label('洛雪音源：匯入自訂音源指令碼…', 'LX Music Source: Import a custom source script…', 'LX Music 音源：カスタム音源スクリプトをインポート…', 'LX Music 음원: 사용자 지정 음원 스크립트 가져오기…'),
        description: label(
            '請選擇一個洛雪自訂音源指令碼檔案。這是第三方程式碼，請只選用您信任的來源。',
            'Pick an LX Music “custom source” script file. The script is third-party code; where it comes from is your responsibility.',
            'LX Music のカスタム音源スクリプトを選択してください。サードパーティーのコードのため、信頼できる提供元のもののみご使用ください。',
            'LX Music 사용자 지정 음원 스크립트 파일을 선택해 주세요. 타사 코드이므로 신뢰할 수 있는 출처의 파일만 사용해 주세요.',
        ),
        keywords: ['lx', 'lxmusic', '洛雪', 'script', '指令碼', '音源'],
        async run() {
            try {
                const state = await env.transport.request<LxState | null>('importScript');
                if (!state) return { message: env.translate('import.cancelled') };
                apply(state);
                const added = state.scripts.find(script => script.id === state.activeId);
                return { message: env.translate('import.done', { name: added?.name ?? '' }) };
            } catch (error) {
                if (error instanceof LxImportFailed) return { message: env.translate(`import.failed.${error.reason}`) || env.translate('import.failed.load-failed') };
                throw error;
            }
        },
    });

    const registerDynamic = (state: LxState) => {
        for (const handle of dynamic) handle.unregister();
        dynamic = [];
        if (state.scripts.length === 0) return;
        const scripts = state.scripts.map(script => ({ value: script.id, label: scriptLabel(script) }));
        if (state.scripts.length > 1) {
            dynamic.push(env.register({
                id: 'select-script',
                label: label('洛雪音源：切換自訂音源指令碼', 'LX Music Source: Switch the custom source script', 'LX Music 音源：カスタム音源スクリプトを切り替える', 'LX Music 음원: 사용자 지정 음원 스크립트 전환'),
                keywords: ['lx', 'lxmusic', '洛雪', 'script', '指令碼'],
                params: [{
                    key: 'script', type: 'select', options: scripts, defaultValue: state.activeId ?? scripts[0].value,
                    label: label('指令碼', 'Script', 'スクリプト', '스크립트'),
                }],
                async run({ values }) {
                    const next = apply(await env.transport.request<LxState>('selectScript', String(values.script)));
                    return { message: env.translate('select.done', { name: next.scripts.find(script => script.id === next.activeId)?.name ?? '' }) };
                },
            }));
        }
        dynamic.push(env.register({
            id: 'remove-script',
            label: label('洛雪音源：移除自訂音源指令碼', 'LX Music Source: Remove a custom source script', 'LX Music 音源：カスタム音源スクリプトを削除する', 'LX Music 음원: 사용자 지정 음원 스크립트 제거'),
            keywords: ['lx', 'lxmusic', '洛雪', 'script', '指令碼'],
            params: [{
                key: 'script', type: 'select', options: scripts, defaultValue: state.activeId ?? scripts[0].value,
                label: label('指令碼', 'Script', 'スクリプト', '스크립트'),
            }],
            async run({ values }) {
                const removed = state.scripts.find(script => script.id === String(values.script));
                apply(await env.transport.request<LxState>('removeScript', String(values.script)));
                return { message: env.translate('remove.done', { name: removed?.name ?? '' }) };
            },
        }));
        if (state.platforms.length > 1) {
            dynamic.push(env.register({
                id: 'search-platform',
                label: label('洛雪音源：切換搜尋平台', 'LX Music Source: Switch the platform searched', 'LX Music 音源：検索対象のプラットフォームを切り替える', 'LX Music 음원: 검색 플랫폼 전환'),
                description: label(
                    '請選擇搜尋與排行榜要使用的曲庫。清單僅顯示目前指令碼支援的平台。',
                    'Which platform’s catalog the search and charts use. Only the platforms the current script serves are listed.',
                    '検索とランキングに使用するカタログを選択してください。現在のスクリプトが対応するプラットフォームのみ表示されます。',
                    '검색과 차트에 사용할 카탈로그를 선택해 주세요. 현재 스크립트가 지원하는 플랫폼만 표시됩니다.',
                ),
                keywords: ['lx', 'lxmusic', '洛雪', 'platform', '平台'],
                params: [{
                    key: 'platform', type: 'select', defaultValue: state.platform ?? state.platforms[0],
                    options: state.platforms.map(key => ({ value: key, label: PLATFORM_LABELS[key] ?? plain(key) })),
                    label: label('平台', 'Platform', 'プラットフォーム', '플랫폼'),
                }],
                async run({ values }) {
                    const next = apply(await env.transport.request<LxState>('setPlatform', String(values.platform)));
                    return { message: env.translate('platformSwitch.done', { platform: env.translate(`platform.${next.platform ?? 'other'}`) }) };
                },
            }));
        }
    };

    return registerDynamic;
};
