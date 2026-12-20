import type { WallMetrics } from '../../../components/wall/layout';

// src/library/suites/bravais/bravaisConstants.ts
// bravais 的幾何與開口常量。wall 引擎只認「開口寬度」這個引數（B5 的決定），開口等級的寬度、窄屏閾值、
// 相機縮放檔位這些 bravais 自己的 UI 語義放在這裡。數值來自原型（dev/prototypes/bravais/index.html）。

/** 與 Lattice、原型相同的格子：128 的格，8 的縫隙。 */
export const BRAVAIS_METRICS: WallMetrics = { cellSize: 128, gap: 8 };

/** 完整資訊條（集合頁）的開口。 */
export const BRAVAIS_SEAM_FULL_WIDTH = 300;
/** 首頁窄縫（只放頁籤與入口）的開口。 */
export const BRAVAIS_SEAM_HOME_WIDTH = 120;
/**
 * 首頁的寬資訊條（2026-12-13 使用者選定「書背版」）：視口夠寬時首頁窄縫換成兩欄——左邊一條書背（書庫、摺疊、豎排頁籤、
 * 賬戶頭像與 app 工具），右邊一頁目錄（頁名、二級切換、直達、本頁工具）。視口窄於閾值時退回 120px 的窄縫。
 */
export const BRAVAIS_SEAM_HOME_WIDE_WIDTH = 272;
export const BRAVAIS_SEAM_HOME_WIDE_MIN_VIEWPORT_PX = 1100;
/** 書脊。 */
export const BRAVAIS_SEAM_SPINE_WIDTH = 64;
/**
 * 資訊條橫向（設定「資訊條橫向」）：縫從塊的橫向縫隙（塊行邊界）裂開，牆上下分開。這三個是橫條的開口高度，依次對應
 * 完整資訊條（與首頁的搜尋框）、首頁窄縫、書脊（首頁與集合層同一個高度）。
 */
export const BRAVAIS_SEAM_ROW_FULL_HEIGHT = 212;
export const BRAVAIS_SEAM_ROW_HOME_HEIGHT = 72;
export const BRAVAIS_SEAM_ROW_SPINE_HEIGHT = 52;
/**
 * 歌手頁的海報（完整等級下的歌手頁縫）：寬度隨視口取 46%，夾在這個範圍裡。海報仍是牆上的開口（與資訊條同一層，
 * 從塊邊界裂開），只是相機把它帶到視口最左邊、貼邊不留距離（bravaisFrame 的 poster）。
 */
export const BRAVAIS_SEAM_POSTER_MIN_WIDTH = 520;
export const BRAVAIS_SEAM_POSTER_MAX_WIDTH = 680;
export const BRAVAIS_SEAM_POSTER_VIEWPORT_RATIO = 0.46;
/**
 * 整層（兩半牆與縫）傾斜的角度（度，負 = 逆時針，0 = 不傾斜），繞縫的右緣、視口半高轉。按縫裡此刻要畫的那一套內容取
 * （bravaisTilt 的 resolveBravaisTiltDeg）：
 * - home：首頁的窄縫、寬資訊條與書脊（不傾斜）；
 * - collection：集合頁（歌單、專輯與歌手頁不畫海報時）的資訊條與書脊；
 * - poster：歌手 / 專輯海報。
 * 面板、表單、首頁的搜尋框、橫向的縫與有限拼貼（過濾中）不傾斜。
 * 傾斜、裁剪、縫的出血與內容縮排、排開口時離視口邊多留的那一段、聚焦卡讓位、換錨點時牆不跳，都按這張表的角度走。
 * 還沒管的兩處，改 home 之前要看：空牆說明（BravaisWallHint，只在首頁）不跟著轉；資訊條設成橫向時不傾斜。
 */
export const BRAVAIS_TILT_DEG: Record<'home' | 'collection' | 'poster', number> = { home: 0, collection: -4, poster: -10 };
/**
 * 傾斜的補間：張開時等裂縫先走一小段（DELAY）再轉，轉得比開口與相機慢一點，三者一起落定；回正跟著縫合上走。
 * 緩動兩頭都平（ease-in-out），不是一下子甩過去。
 */
export const BRAVAIS_TILT_IN_DELAY_S = 0.12;
export const BRAVAIS_TILT_IN_S = 0.95;
export const BRAVAIS_TILT_OUT_S = 0.5;
export const BRAVAIS_TILT_EASE = [0.45, 0, 0.2, 1] as const;
/** 視口窄於它時預設收成書脊（設計稿 §5 的 NARROW_VW）。 */
export const BRAVAIS_NARROW_VIEWPORT_PX = 900;

/** 視口外多渲染的世界距離（世界單位）；翻牌也只翻這個範圍以內的磁貼。 */
export const BRAVAIS_OVERSCAN = 420;
/** 離已渲染範圍的邊緣還剩這麼多（世界單位）時重新裁剪。 */
export const BRAVAIS_CULL_EDGE_MARGIN = 160;

/** 相機縮放檔位，與 Lattice 的 PosterWall 相同（<640: .52，<1100: .64，否則 .76）。 */
export const getBravaisScale = (viewportWidth: number) => (
    viewportWidth < 640 ? 0.52 : viewportWidth < 1100 ? 0.64 : 0.76
);

/** 縫開合與相機讓位的補間時長（秒）。 */
export const BRAVAIS_SEAM_TWEEN_S = 0.36;
export const BRAVAIS_CAMERA_TWEEN_S = 0.42;

/** 縫內容翻轉：轉到 90° 換內容，再轉回來（毫秒）。 */
export const BRAVAIS_SEAM_FLIP_OUT_MS = 160;
export const BRAVAIS_SEAM_FLIP_IN_MS = 240;

/** 磁貼翻牌：前半段轉到 90°，後半段轉回來；兩段合計等於 wall 的 FLIP_DURATION_MS（360）。 */
export const BRAVAIS_TILE_FLIP_OUT_MS = 150;
export const BRAVAIS_TILE_FLIP_IN_MS = 210;
/**
 * 降低動態效果時（B11，bravaisMotion）翻牌換成的淡出 → 換內容 → 淡入：兩段合計 0.18s（與宿主中性背景板同一個時長），
 * 所有磁貼同時、不錯開；整牆波次（換頁籤、從搜尋 / 播放頁進出）也換成它。
 */
export const BRAVAIS_REDUCED_FADE_MS = 180;

/**
 * 專輯海報上封面取的尺寸。專輯牆的拼貼在大圖到之前拿同一個尺寸墊著（放大後是糊的），專輯頁開啟時海報已經在取它，
 * 兩邊共用一份快取。
 */
export const BRAVAIS_ALBUM_COVER_PX = 512;

/** 聚焦卡 / 鍵盤焦點讓相機露出一個矩形時保留的螢幕邊距。 */
export const BRAVAIS_REVEAL_PAD_PX = 24;
/** 縫內容底部在「播放條安全區」之上再多留的距離（設計稿 §5：底距 + 80 + 8）。 */
export const BRAVAIS_SEAM_SAFE_AREA_EXTRA_PX = 8;
/** 沒有播放條時縫內容的底邊距。 */
export const BRAVAIS_SEAM_BASE_BOTTOM_PX = 20;

/**
 * 兩個透明檔下縫的紙條要不要加 backdrop blur（亞克力）。先不加：紙條寬 300px，blur 是一筆隨解析度增長、
 * 每幀都要重算的 GPU 成本，要不要加按 B12 的換機實測決定（plan/bravais-transparency-handoff.md）。
 */
export const BRAVAIS_SEAM_ACRYLIC_BLUR = false;
