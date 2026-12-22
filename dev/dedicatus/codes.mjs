// dev/dedicatus/codes.mjs
// Dedicatus 的程式碼登記表：每個程式碼的名字、級別和一句說明。檢查指令碼、ESLint 格式化器和以後的分診機器人都從這裡讀，
// 程式碼一經發布不改含義、不復用，廢棄的標 retired。用法與約定見 dev/dedicatus/README.md。

/**
 * 執行模式。report：照常輸出，但退出碼恆為 0（先觀察誤報）；enforce：有新的 error 就失敗。
 * 環境變數 DEDICATUS_MODE 可以覆蓋。
 */
export const DEFAULT_MODE = 'enforce';

/** @typedef {'error' | 'warning' | 'notice'} DedicatusLevel */
/** @typedef {{ name: string, level: DedicatusLevel, retired?: boolean, reserved?: boolean }} DedicatusCode */

/** @type {Record<string, DedicatusCode>} */
export const CODES = {
    // 0xx：Dedicatus 自身
    D001: { name: '基線增長', level: 'error' },
    D002: { name: '基線過期', level: 'error' },
    D003: { name: '未知程式碼', level: 'error' },
    D004: { name: '配置無效', level: 'error' },

    // 1xx：分層方向
    D101: { name: 'store 依賴元件', level: 'error' },
    D102: { name: '純變換依賴 UI 或狀態', level: 'error' },
    D103: { name: '契約依賴實現', level: 'error' },
    D104: { name: 'service 依賴元件', level: 'error' },
    D105: { name: 'wall 引擎依賴內容', level: 'error' },
    D110: { name: '繞過 omni', level: 'error' },
    D112: { name: '繞過 AI 文本門面', level: 'error' },
    D113: { name: '歌詞解析繞過 parserCore', level: 'error' },
    D114: { name: '匯出視窗閉包拉進應用 store', level: 'error' },
    D115: { name: '失敗分類依賴別的 service 或平台', level: 'error' },
    D120: { name: 'provider 把讀失敗當成讀完了', level: 'error' },
    D121: { name: '下架不是來自平臺明確的記錄', level: 'error' },
    // 由 test/unit/dedicatus/contracts/providerRegistration.test.ts 檢查
    D122: { name: '新平臺登記不全', level: 'error' },
    D123: { name: '平臺目錄外點名平臺超出登記', level: 'error' },
    D124: { name: '登入模組點名平臺', level: 'error' },
    // Folium 2.0 的音源模組（sources/<id>/）：只用公開介面、宿主只經 web/* 用 core、彼此不 import（rules.mjs）
    D130: { name: '音源模組 import 宿主', level: 'error' },
    D131: { name: '宿主繞過模組執行時用音源', level: 'error' },
    D132: { name: '音源模組互相 import', level: 'error' },
    D133: { name: '匿名歌詞保底包在 lyricFallback 以外被取用', level: 'error' },
    D190: { name: '目錄歸屬存疑', level: 'warning' },

    // 2xx：library core 與 suite
    D201: { name: 'core 依賴 UI', level: 'error' },
    D202: { name: '契約引用實現', level: 'error' },
    D203: { name: 'model 不是叶子', level: 'error' },
    D204: { name: 'service/state 依賴繫結', level: 'error' },
    D205: { name: 'suite 互相依賴', level: 'error' },
    D206: { name: 'suite 直用 core service', level: 'error' },
    D207: { name: '繞過 registry', level: 'error' },
    D208: { name: 'registry 引用了契約和模型以外的實現', level: 'error' },
    D209: { name: '賬戶宿主依賴元件', level: 'error' },
    D210: { name: 'grid 檢視直接用資料 service', level: 'error' },
    D211: { name: '可注入的 core service 直接裝配依賴', level: 'error' },

    // 3xx：耦合與結構
    D301: { name: '新增迴圈依賴', level: 'error' },
    D306: { name: '首屏閉包引入重型包', level: 'error' },
    D307: { name: '模組接入點沒登記', level: 'error' },
    // 由 test/unit/dedicatus/contracts/packageIndependence.test.ts 檢查
    D308: { name: '獨立包依賴了宿主儲存庫', level: 'error' },
    D309: { name: 'suite 入口靜態引入了渲染程式碼', level: 'error' },
    D310: { name: '當前歌曲在 currentSong.ts 之外改寫', level: 'error' },
    D311: { name: '播放路徑等待之後不復核', level: 'error' },
    D312: { name: '用引用相等判斷還是同一個佇列', level: 'error' },
    D313: { name: 'store 之間的依賴沒登記', level: 'error' },

    // 4xx：程式碼規則（ESLint）
    D401: { name: '懸空 Promise', level: 'error' },
    D402: { name: 'Promise 誤用', level: 'error' },
    D403: { name: '顯式 any', level: 'error' },
    D404: { name: 'switch 不窮盡', level: 'error' },
    D405: { name: '型別匯入不一致', level: 'error' },
    D406: { name: 'hook 規則', level: 'error' },
    D407: { name: 'hook 依賴不全', level: 'error' },
    D410: { name: '系統下拉框', level: 'error' },
    D411: { name: '元件直讀儲存', level: 'error' },
    D412: { name: '非 lucide 圖示', level: 'error' },
    D413: { name: '日誌缺模組字首', level: 'warning' },
    D414: { name: '日志只交 message', level: 'warning' },
    D420: { name: '失效的抑制註釋', level: 'error' },
    D421: { name: '抑制註釋缺原因', level: 'error' },
    D430: { name: '縮排不是 4 空格', level: 'error' },
    D431: { name: '不是單引號', level: 'error' },
    D432: { name: '換行不規範', level: 'error' },
    D440: { name: '高頻回撥裡無條件寫狀態', level: 'error' },
    D441: { name: 'effect 裡註冊的東西沒有 cleanup', level: 'error' },
    D442: { name: '除錯掛件進了正式包', level: 'error' },
    // warning：不阻斷，介面文字儘量走 i18n，但不硬性要求（2026-11-08 放寬）
    D443: { name: '介面硬編碼文案', level: 'warning' },
    D444: { name: '介面直接顯示錯誤原文', level: 'error' },
    D445: { name: '自建按詞分割器', level: 'error' },
    D446: { name: 'store 裡放逐幀的值', level: 'error' },
    D447: { name: '發光關鍵幀寫在 wordGlow 之外', level: 'error' },
    D448: { name: 't() 的鍵不在語言表裡', level: 'error' },
    D490: { name: '其他嚴格規則', level: 'error' },
    // no-unnecessary-condition：一半是對的（必填的 prop 寫 ?.()），一半是防執行環境（navigator.mediaDevices?.、import.meta.env?.），只提醒
    D491: { name: '多餘的條件判斷', level: 'warning' },

    // 5xx：契約與持久化
    D506: { name: '@note 註釋被改動', level: 'error' },
    // D507 由 test/unit/dedicatus/contracts/storageKeys.test.ts 檢查
    D507: { name: '儲存鍵沒登記或被改名', level: 'error' },
    D508: { name: 'store / service 直接讀寫 localStorage', level: 'error' },
    D509: { name: '快取鍵字首沒有清理分類', level: 'error' },
    D511: { name: '外觀設定的去向沒有宣告', level: 'error' },
    D512: { name: '外觀配置碼短鍵改名或刪除', level: 'error' },
    D513: { name: 'Folium 穩定介面被刪改', level: 'error' },
    D514: { name: '桌布模式繞過桌面設定 store', level: 'error' },
    D515: { name: 'Ponder 選擇器依賴的屬性不在原始碼裡', level: 'error' },
    // 由 test/unit/dedicatus/contracts 下的契約測試檢查
    D510: { name: '以主程序為準的設定被渲染層直接寫', level: 'error' },
    // 彩蛋保留號（Dedicatus545），不分配給任何檢查
    D545: { name: 'You have encountered a Certain Magical Index', level: 'notice', reserved: true },

    // 6xx：程序與安全邊界
    D604: { name: '賬號憑據在登記的入口外寫入', level: 'error' },
    // D605、D606 的通道部分由 test/unit/dedicatus/contracts/ipc.test.ts 檢查；D605 的視窗部分是 preload-window-isolation 和 restricted-apis，D606 另有 restricted-apis 一條
    D605: { name: 'IPC 通道缺來源校驗或沒登記', level: 'error' },
    D606: { name: '通道在 preload、主程序、型別三處不一致', level: 'error' },
    D610: { name: '重建主視窗不帶播放交接', level: 'error' },
    D607: { name: '同步 IPC', level: 'error' },
    D608: { name: '系統加密的可用性各自判斷', level: 'error' },
    D609: { name: '外鏈繞過協議白名單', level: 'error' },
    D611: { name: '讀取別的應用的憑據', level: 'error' },
    D612: { name: '主程序自己設桌面身份', level: 'error' },
    D614: { name: '模組目錄讀寫沒用對 fs', level: 'error' },

    // 7xx：測試、形式化模型和給代理看的文件
    D701: { name: '單測讀原始碼文本沒登記', level: 'error' },
    D702: { name: '形式化模型和登記表對不上', level: 'error' },
    D703: { name: '規則文件引用了不存在的路徑或指令碼', level: 'error' },
    D704: { name: 'skill 索引和目錄對不上', level: 'error' },

    // 8xx 是 Coven 流程的程式碼，由 harness 自己定義（packages/coven/src/codes.mjs），Dedicatus 的檢查不報它們。
};

/** ESLint 規則 id → 程式碼。沒列出的規則統一報 D490 並附規則 id；訊息以 `Dxxx` 開頭的（專案約定規則）按訊息裡的程式碼。 */
export const ESLINT_RULE_CODES = {
    '@typescript-eslint/no-floating-promises': 'D401',
    '@typescript-eslint/no-misused-promises': 'D402',
    '@typescript-eslint/no-explicit-any': 'D403',
    '@typescript-eslint/switch-exhaustiveness-check': 'D404',
    '@typescript-eslint/consistent-type-imports': 'D405',
    '@typescript-eslint/no-unnecessary-condition': 'D491',
    'react-hooks/rules-of-hooks': 'D406',
    'react-hooks/exhaustive-deps': 'D407',
    'dedicatus/no-icon-libraries': 'D412',
    'dedicatus/log-module-prefix': 'D413',
    'dedicatus/log-error-object': 'D414',
    'dedicatus/credential-write-sites': 'D604',
    'dedicatus/hot-callback-state': 'D440',
    'dedicatus/effect-cleanup': 'D441',
    'dedicatus/ui-literal-text': 'D443',
    'dedicatus/stale-after-await': 'D311',
    'dedicatus/window-rebuild-handoff': 'D610',
    'dedicatus/error-text-in-ui': 'D444',
    '@eslint-community/eslint-comments/require-description': 'D421',
    '@stylistic/indent': 'D430',
    '@stylistic/quotes': 'D431',
    '@stylistic/eol-last': 'D432',
    '@stylistic/linebreak-style': 'D432',
};

/** D412：介面圖示只用 lucide-react，這些庫一律不許 import（字首匹配）。 */
export const FORBIDDEN_ICON_LIBRARIES = [
    'react-icons',
    '@heroicons/',
    '@tabler/icons',
    '@mui/icons-material',
    '@phosphor-icons/',
    '@fortawesome/',
    '@radix-ui/react-icons',
    'react-feather',
    '@iconify/',
    'remixicon',
    'iconoir-react',
];

export const CODE_PATTERN = /^D\d{3}$/;

/** 一個程式碼當前的定義；不存在、已廢棄或保留返回 null。 */
export const codeInfo = code => {
    const info = CODES[code];
    return info && !info.retired && !info.reserved ? info : null;
};
