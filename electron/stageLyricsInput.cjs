// electron/stageLyricsInput.cjs
// Stage API 的 POST /stage/lyrics 與 /stage/lyrics/clock 裡，外部播放器推來的時鐘、曲目長度和封面的校驗（stageApi.cjs 用）。
// 只做校驗和規整，不碰檔案和伺服器狀態；不合法時交給 invalid(message, code) 丟擲 400。

// Cover images a lyrics session may upload inline (POST /stage/lyrics `cover`), by MIME type.
const STAGE_COVER_EXTENSIONS = Object.freeze({
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
});

/** invalid(message, code) builds the error thrown for a bad field. */
function createStageLyricsInput({ invalid }) {
  // 外部播放器的時鐘：它在哪、停沒停，Folia 按收到的時刻往前推（positionMs 必填，paused 預設為在放）
  const normalizeStageLyricsClock = (payload, previousClock = null) => {
    const positionMs = Number(payload?.positionMs);
    if (!Number.isFinite(positionMs) || positionMs < 0) {
      throw invalid(
        'Stage lyrics clock requires a non-negative positionMs.',
        'INVALID_STAGE_LYRICS_CLOCK',
      );
    }
    if (payload.paused !== undefined && typeof payload.paused !== 'boolean') {
      throw invalid(
        'Stage lyrics clock paused must be a boolean.',
        'INVALID_STAGE_LYRICS_CLOCK',
      );
    }
    return {
      positionMs: Math.round(positionMs),
      paused: typeof payload.paused === 'boolean' ? payload.paused : Boolean(previousClock?.paused),
      sampledAtMs: Date.now(),
    };
  };

  const normalizeStageDurationMs = (value) => {
    if (value === undefined || value === null) return null;
    const durationMs = Number(value);
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      throw invalid(
        'Stage durationMs must be a positive number of milliseconds.',
        'INVALID_STAGE_DURATION',
      );
    }
    return Math.round(durationMs);
  };

  // 封面：coverUrl 只收 http(s) 地址；cover 是 base64 的圖片位元組（外部播放器的封面常是 file://，頁面讀不到），寫進 Stage 的會話目錄再由本服務發出去
  const normalizeStageLyricsCover = (payload) => {
    const hasCoverUrl = payload.coverUrl !== undefined && payload.coverUrl !== null && payload.coverUrl !== '';
    const hasCover = payload.cover !== undefined && payload.cover !== null;
    if (hasCoverUrl && hasCover) {
      throw invalid(
        'Provide at most one cover: either coverUrl or cover.',
        'INVALID_STAGE_COVER',
      );
    }
    if (hasCoverUrl) {
      let url = null;
      try {
        url = typeof payload.coverUrl === 'string' && payload.coverUrl.length <= 4096 ? new URL(payload.coverUrl) : null;
      } catch {
        url = null;
      }
      if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
        throw invalid(
          'Stage coverUrl must be an http(s) URL.',
          'INVALID_STAGE_COVER',
        );
      }
      return { coverUrl: url.href, upload: null };
    }
    if (hasCover) {
      const mimeType = (typeof payload.cover?.mimeType === 'string' ? payload.cover.mimeType.trim() : '').toLowerCase();
      const data = typeof payload.cover?.data === 'string' ? payload.cover.data : '';
      const extension = STAGE_COVER_EXTENSIONS[mimeType];
      const bytes = extension && /^[A-Za-z0-9+/]+={0,2}$/.test(data) ? Buffer.from(data, 'base64') : null;
      if (!bytes || bytes.length === 0) {
        throw invalid(
          'Stage cover requires base64 data and an image mimeType (png, jpeg, webp or gif).',
          'INVALID_STAGE_COVER',
        );
      }
      return { coverUrl: null, upload: { bytes, mimeType, extension } };
    }
    return { coverUrl: null, upload: null };
  };

  return { normalizeStageLyricsClock, normalizeStageDurationMs, normalizeStageLyricsCover };
}

module.exports = {
  STAGE_COVER_EXTENSIONS,
  createStageLyricsInput,
};
