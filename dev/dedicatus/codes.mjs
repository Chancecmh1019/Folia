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
    D001: { name: '基线增长', level: 'error' },
    D002: { name: '基线过期', level: 'error' },
    D003: { name: '未知代码', level: 'error' },
    D004: { name: '配置无效', level: 'error' },

    // 1xx：分層方向
    D101: { name: 'store 依赖组件', level: 'error' },
    D102: { name: '纯变换依赖 UI 或状态', level: 'error' },
    D103: { name: '契约依赖实现', level: 'error' },
    D104: { name: 'service 依赖组件', level: 'error' },
    D105: { name: 'wall 引擎依赖内容', level: 'error' },
    D110: { name: '绕过 omni', level: 'error' },
    D112: { name: '绕过 AI 文本门面', level: 'error' },
    D113: { name: '歌词解析绕过 parserCore', level: 'error' },
    D114: { name: '导出窗口闭包拉进应用 store', level: 'error' },
    D115: { name: '失败分类依赖别的 service 或平台', level: 'error' },
    D120: { name: 'provider 把读失败当成读完了', level: 'error' },
    D121: { name: '下架不是来自平台明确的记录', level: 'error' },
    // 由 test/unit/dedicatus/contracts/providerRegistration.test.ts 檢查
    D122: { name: '新平台登记不全', level: 'error' },
    D123: { name: '平台目录外点名平台超出登记', level: 'error' },
    D124: { name: '登录模块点名平台', level: 'error' },
    // Folium 2.0 的音源模組（sources/<id>/）：只用公開介面、宿主只經 web/* 用 core、彼此不 import（rules.mjs）
    D130: { name: '音源模组 import 宿主', level: 'error' },
    D131: { name: '宿主绕过模组运行时用音源', level: 'error' },
    D132: { name: '音源模组互相 import', level: 'error' },
    D133: { name: '匿名歌词保底包在 lyricFallback 以外被取用', level: 'error' },
    D190: { name: '目录归属存疑', level: 'warning' },

    // 2xx：library core 與 suite
    D201: { name: 'core 依赖 UI', level: 'error' },
    D202: { name: '契约引用实现', level: 'error' },
    D203: { name: 'model 不是叶子', level: 'error' },
    D204: { name: 'service/state 依赖绑定', level: 'error' },
    D205: { name: 'suite 互相依赖', level: 'error' },
    D206: { name: 'suite 直用 core service', level: 'error' },
    D207: { name: '绕过 registry', level: 'error' },
    D208: { name: 'registry 引用了契约和模型以外的实现', level: 'error' },
    D209: { name: '账户宿主依赖组件', level: 'error' },
    D210: { name: 'grid 视图直接用数据 service', level: 'error' },
    D211: { name: '可注入的 core service 直接装配依赖', level: 'error' },

    // 3xx：耦合與結構
    D301: { name: '新增循环依赖', level: 'error' },
    D306: { name: '首屏闭包引入重型包', level: 'error' },
    D307: { name: '模组接入点没登记', level: 'error' },
    // 由 test/unit/dedicatus/contracts/packageIndependence.test.ts 檢查
    D308: { name: '独立包依赖了宿主仓库', level: 'error' },
    D309: { name: 'suite 入口静态引入了渲染代码', level: 'error' },
    D310: { name: '当前歌曲在 currentSong.ts 之外改写', level: 'error' },
    D311: { name: '播放路径等待之后不复核', level: 'error' },
    D312: { name: '用引用相等判断还是同一个队列', level: 'error' },
    D313: { name: 'store 之间的依赖没登记', level: 'error' },

    // 4xx：程式碼規則（ESLint）
    D401: { name: '悬空 Promise', level: 'error' },
    D402: { name: 'Promise 误用', level: 'error' },
    D403: { name: '显式 any', level: 'error' },
    D404: { name: 'switch 不穷尽', level: 'error' },
    D405: { name: '类型导入不一致', level: 'error' },
    D406: { name: 'hook 规则', level: 'error' },
    D407: { name: 'hook 依赖不全', level: 'error' },
    D410: { name: '系统下拉框', level: 'error' },
    D411: { name: '组件直读存储', level: 'error' },
    D412: { name: '非 lucide 图标', level: 'error' },
    D413: { name: '日志缺模块前缀', level: 'warning' },
    D414: { name: '日志只交 message', level: 'warning' },
    D420: { name: '失效的抑制注释', level: 'error' },
    D421: { name: '抑制注释缺原因', level: 'error' },
    D430: { name: '缩进不是 4 空格', level: 'error' },
    D431: { name: '不是单引号', level: 'error' },
    D432: { name: '换行不规范', level: 'error' },
    D440: { name: '高频回调里无条件写状态', level: 'error' },
    D441: { name: 'effect 里注册的东西没有 cleanup', level: 'error' },
    D442: { name: '调试挂件进了正式包', level: 'error' },
    // warning：不阻斷，介面文字儘量走 i18n，但不硬性要求（2026-11-08 放寬）
    D443: { name: '界面硬编码文案', level: 'warning' },
    D444: { name: '界面直接显示错误原文', level: 'error' },
    D445: { name: '自建按词分割器', level: 'error' },
    D446: { name: 'store 里放逐帧的值', level: 'error' },
    D447: { name: '发光关键帧写在 wordGlow 之外', level: 'error' },
    D448: { name: 't() 的键不在语言表里', level: 'error' },
    D490: { name: '其他严格规则', level: 'error' },
    // no-unnecessary-condition：一半是對的（必填的 prop 寫 ?.()），一半是防執行環境（navigator.mediaDevices?.、import.meta.env?.），只提醒
    D491: { name: '多余的条件判断', level: 'warning' },

    // 5xx：契約與持久化
    D506: { name: '@note 注释被改动', level: 'error' },
    // D507 由 test/unit/dedicatus/contracts/storageKeys.test.ts 檢查
    D507: { name: '存储键没登记或被改名', level: 'error' },
    D508: { name: 'store / service 直接读写 localStorage', level: 'error' },
    D509: { name: '缓存键前缀没有清理分类', level: 'error' },
    D511: { name: '外观设置的去向没有声明', level: 'error' },
    D512: { name: '外观配置码短键改名或删除', level: 'error' },
    D513: { name: 'Folium 稳定接口被删改', level: 'error' },
    D514: { name: '壁纸模式绕过桌面设置 store', level: 'error' },
    D515: { name: 'Ponder 选择器依赖的属性不在源码里', level: 'error' },
    // 由 test/unit/dedicatus/contracts 下的契約測試檢查
    D510: { name: '以主进程为准的设置被渲染层直接写', level: 'error' },
    // 彩蛋保留號（Dedicatus545），不分配給任何檢查
    D545: { name: 'You have encountered a Certain Magical Index', level: 'notice', reserved: true },

    // 6xx：程序與安全邊界
    D604: { name: '账号凭据在登记的入口外写入', level: 'error' },
    // D605、D606 的通道部分由 test/unit/dedicatus/contracts/ipc.test.ts 檢查；D605 的視窗部分是 preload-window-isolation 和 restricted-apis，D606 另有 restricted-apis 一條
    D605: { name: 'IPC 通道缺来源校验或没登记', level: 'error' },
    D606: { name: '通道在 preload、主进程、类型三处不一致', level: 'error' },
    D610: { name: '重建主窗口不带播放交接', level: 'error' },
    D607: { name: '同步 IPC', level: 'error' },
    D608: { name: '系统加密的可用性各自判断', level: 'error' },
    D609: { name: '外链绕过协议白名单', level: 'error' },
    D611: { name: '读取别的应用的凭据', level: 'error' },
    D612: { name: '主进程自己设桌面身份', level: 'error' },
    D614: { name: '模组目录读写没用对 fs', level: 'error' },

    // 7xx：測試、形式化模型和給代理看的文件
    D701: { name: '单测读源码文本没登记', level: 'error' },
    D702: { name: '形式化模型和登记表对不上', level: 'error' },
    D703: { name: '规则文档引用了不存在的路径或脚本', level: 'error' },
    D704: { name: 'skill 索引和目录对不上', level: 'error' },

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
