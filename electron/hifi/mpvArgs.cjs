'use strict';

// mpv 的啟動引數和 loadfile 命令（純函式）：只開音訊、不讀使用者配置、不做任何處理，源只經 IPC 下發，不上命令列。

const MAX_AUDIO_DEVICE_CHARS = 512;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// mpv 列出的裝置名只用到這些字元：WASAPI 的 {…} id、PipeWire / PulseAudio 的節點名、Core Audio 的 UID（聚合裝置的帶 ~）、
// ALSA 的 PCM 名。引號、|、$、;、反引號一律不收。
const AUDIO_DEVICE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._:=,/+{}~-]*$/;
// ALSA 的裝置：mpv 原樣交給 snd_pcm_open。這裡只收外掛名加 CARD=…,DEV=… 這樣的引數：不收路徑、空格和花括號（花括號能在引數裡寫一段配置）。
const ALSA_DEVICE_PATTERN = /^alsa(\/[A-Za-z0-9._:=,+-]*)?$/i;
// 會寫檔案、跑命令或載入程式碼的 ALSA 外掛：file / tee 把聲音寫進檔案，檔名以 | 開頭時交給 shell 執行；其餘幾個連外部程式或庫。
const ALSA_UNSAFE_PLUGIN = /(^|[/:,=])(file|tee|pipe|shm|ladspa|hooks|meter|exec|shell)(?=$|[:,=])/i;
const AO_OVERRIDE_PATTERN = /^[a-z0-9_,-]+$/i;
const PIPE_HEX_PATTERN = /^[0-9a-f]+$/i;
const LOADFILE_MODES = new Set(['replace', 'append']);
/**
 * mpv 交給系統音訊服務的客戶端名：PipeWire 的輸出把它寫進流節點的 node.name 和 application.name，
 * pipewireProbe.cjs 靠它在 pw-dump 裡認出這路流（PulseAudio 輸出寫進 application.name）。
 */
const AUDIO_CLIENT_NAME = 'Folia HiFi';

// 順序固定：先關掉一切會碰聲音或介面的東西，再是位精確要的那幾項。不設 --audio-samplerate / --audio-format，
// 讓 mpv 按源的格式開輸出。
const BASE_ARGS = Object.freeze([
    '--idle=yes',
    '--no-config',
    '--no-video',
    '--audio-display=no',
    '--load-scripts=no',
    '--ytdl=no',
    '--osc=no',
    '--input-default-bindings=no',
    '--input-terminal=no',
    '--input-media-keys=no',
    '--media-controls=no',
    '--terminal=no',
    '--msg-level=all=warn',
    '--keep-open=yes',
    '--gapless-audio=weak',
    '--prefetch-playlist=yes',
    '--replaygain=no',
    '--af=',
    '--audio-pitch-correction=no',
    '--audio-normalize-downmix=no',
    '--audio-channels=auto',
    '--volume=100',
    '--volume-max=100',
    '--audio-fallback-to-null=no',
    `--audio-client-name=${AUDIO_CLIENT_NAME}`,
]);

/**
 * 設定裡存的裝置名；空、不是字串、過長、帶控制字元或 mpv 列出的裝置名裡不會有的字元時回落到 'auto'。
 * ALSA 裝置再擋掉會寫檔案或跑命令的外掛（alsa/file:|… 會被 ALSA 當成命令執行）。這只是第一道：
 * 會話只把這個 mpv 自己列出的裝置交給它（見 mpvSession.cjs 的 resolveDevice）。
 */
const sanitizeAudioDevice = value => {
    if (typeof value !== 'string') return 'auto';
    if (value.trim() === '' || value.length > MAX_AUDIO_DEVICE_CHARS || CONTROL_CHARS.test(value)) return 'auto';
    if (!AUDIO_DEVICE_PATTERN.test(value)) return 'auto';
    if (/^alsa(\/|$)/i.test(value) && (!ALSA_DEVICE_PATTERN.test(value) || ALSA_UNSAFE_PLUGIN.test(value.slice(5)))) return 'auto';
    return value;
};

/**
 * 實際交給 mpv 的獨佔開關。Linux 上總是關：ALSA 的 hw: 裝置不論開關都直連，PipeWire / PulseAudio 是混音器，
 * 開著獨佔只會把 mpv 的流節點標成獨佔，音效卡上已經連著別的流時 mpv 的流連不上，它丟幀快進到結尾，像是放完了。
 */
const effectiveExclusive = (platform, exclusive) => exclusive === true && platform !== 'linux';

/** Windows 上 mpv 的 IPC 命名管道，hex 是隨機串。 */
const buildPipeName = hex => {
    if (typeof hex !== 'string' || !PIPE_HEX_PATTERN.test(hex)) {
        throw new TypeError('HiFi pipe name needs a hex string');
    }
    return `\\\\.\\pipe\\folia-hifi-${hex}`;
};

const buildIpcArg = (platform, ipc) => {
    if (ipc?.kind === 'fd') {
        // fd://3 要 spawn 時把 stdio[3] 開成 socketpair，Windows 上沒有這條路。
        if (platform === 'win32') throw new TypeError('HiFi fd IPC is not available on Windows');
        return '--input-ipc-client=fd://3';
    }
    if (ipc?.kind === 'pipe') {
        if (typeof ipc.path !== 'string' || ipc.path === '' || CONTROL_CHARS.test(ipc.path)) {
            throw new TypeError('HiFi pipe IPC needs a path');
        }
        return `--input-ipc-server=${ipc.path}`;
    }
    throw new TypeError('HiFi IPC kind must be fd or pipe');
};

/**
 * 啟動引數；ao 只給測試用（'null'、'pcm'），正式路徑不傳。裝置總是 auto：設定裡的裝置等 IPC 連上、核對過 mpv 的裝置表
 * 才用 set_property 換過去，渲染端給的名字不上命令列。
 */
const buildMpvArgs = ({ platform, ipc, exclusive, dsdMode, ao } = {}) => {
    const args = [
        ...BASE_ARGS,
        '--audio-device=auto',
        `--audio-exclusive=${effectiveExclusive(platform, exclusive) ? 'yes' : 'no'}`,
    ];
    if (dsdMode === 'dop') args.push('--audio-spdif=dsd');
    args.push(buildIpcArg(platform, ipc));
    if (ao !== undefined && ao !== null && ao !== '') {
        if (typeof ao !== 'string' || !AO_OVERRIDE_PATTERN.test(ao)) throw new TypeError('HiFi ao override is invalid');
        args.push(`--ao=${ao}`);
    }
    return args;
};

// 起播位置寫成最多三位小數的秒數，不出現指數寫法。
const formatStartSec = startSec => String(Number(startSec.toFixed(3)));

/** loadfile 命令陣列；startSec 大於 0 時帶上 index -1 和 start= 選項（mpv 0.38 起的四參寫法）。 */
const buildLoadfileCommand = (url, mode, { startSec = 0 } = {}) => {
    if (typeof url !== 'string' || url === '') throw new TypeError('HiFi loadfile needs a url');
    if (!LOADFILE_MODES.has(mode)) throw new TypeError('HiFi loadfile mode must be replace or append');
    const command = ['loadfile', url, mode];
    if (typeof startSec === 'number' && Number.isFinite(startSec) && startSec > 0) {
        command.push(-1, `start=${formatStartSec(startSec)}`);
    }
    return command;
};

module.exports = {
    AUDIO_CLIENT_NAME,
    buildMpvArgs,
    sanitizeAudioDevice,
    effectiveExclusive,
    buildPipeName,
    buildLoadfileCommand,
};
