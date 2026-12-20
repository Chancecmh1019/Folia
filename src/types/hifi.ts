// HiFi 後端的跨程序契約：主程序 electron/hifi/* 經 preload 的 window.electron.hifi 與渲染端 src/services/hifi/* 共用這些形狀。

/**
 * 當前這首歌由哪套引擎發聲：web 是 <audio> + Web Audio，hifi 是 mpv，external 是應用外的播放器
 * （平臺自己的 companion，沒有 <audio> 源，應用只驅動它並跟隨它的時鐘）。
 */
export type PlaybackRoute = 'web' | 'hifi' | 'external';

/** 主程序只回傳錯誤碼，文案由渲染端按 hifi.errors.<code> 取。 */
export type HifiErrorCode =
    | 'MPV_NOT_FOUND'
    /** 找到的 mpv 比 0.39.0 舊，認不得我們的啟動引數。 */
    | 'MPV_TOO_OLD'
    | 'MPV_SPAWN_FAILED'
    | 'MPV_CRASHED'
    | 'IPC_TIMEOUT'
    | 'CIRCUIT_OPEN'
    | 'DEVICE_BUSY'
    | 'DEVICE_UNAVAILABLE'
    | 'SOURCE_UNREACHABLE'
    | 'SOURCE_REJECTED'
    | 'FORMAT_UNSUPPORTED'
    | 'LOAD_FAILED'
    | 'INVALID_REQUEST'
    | 'UNSUPPORTED_PLATFORM'
    | 'INSTALL_FAILED'
    | 'INSTALL_CHECKSUM_MISMATCH'
    | 'INSTALL_CANCELLED'
    | 'UNKNOWN';

export type HifiRuntimeSource = 'manual' | 'downloaded' | 'system';

export type HifiRuntimeDownloadInfo = {
    /** 清單裡有這個平臺和架構的建置。Linux 恆為 false。 */
    supported: boolean;
    /** 清單推薦的版本。 */
    version: string | null;
    /** userData 裡已裝好的最新版本；只算 `--version` 探測得通的，裝了但起不來的不算。 */
    installedVersion: string | null;
    updateAvailable: boolean;
    /** 正在下載、校驗或解壓。 */
    installing: boolean;
};

export type HifiRuntimeStatus = {
    available: boolean;
    path: string | null;
    /** 解析出的版本號，如 '0.41.0' 或 git 建置的 '0.41.0-123-gabcdef0'。 */
    version: string | null;
    source: HifiRuntimeSource | null;
    /**
     * 沒找到時為 MPV_NOT_FOUND；手動路徑不可用時也寫在這裡。只找到比 0.39.0 舊的 mpv（或手動路徑指向它）時為
     * MPV_TOO_OLD：available 為 false 時 path / version / source 填的就是那個太舊的。
     */
    errorCode: HifiErrorCode | null;
    /** 設定了手動路徑，但它不存在、不可執行、不是 mpv 或版本太舊。 */
    manualPathRejected: boolean;
    platform: string;
    arch: string;
    download: HifiRuntimeDownloadInfo;
    /** 這個 mpv 預計能做 DoP：Windows，且版本比 0.41.0 新。最終以實際輸出格式為準。 */
    dopCapable: boolean;
};

export type HifiInstallPhase = 'downloading' | 'verifying' | 'extracting' | 'done' | 'error' | 'cancelled';

export type HifiInstallProgress = {
    phase: HifiInstallPhase;
    version: string;
    receivedBytes: number;
    totalBytes: number;
    errorCode: HifiErrorCode | null;
};

export type HifiInstallResult = {
    ok: boolean;
    errorCode: HifiErrorCode | null;
    status: HifiRuntimeStatus;
};

export type HifiDevice = {
    /** mpv 的 audio-device 值，如 'auto'、'wasapi/{guid}'、'alsa/hw:CARD=D10,DEV=0'。 */
    name: string;
    description: string;
    /** name 裡 '/' 之前的驅動名，'auto' 為 'auto'。 */
    driver: string;
    /** Linux 上繞過混音器的 ALSA hw: 直連裝置。 */
    direct: boolean;
};

export type HifiDsdMode = 'pcm' | 'dop';

/** 渲染端設定推給主程序的那部分；主程序只在記憶體裡儲存，變化時對執行中的 mpv 直接 set_property。 */
export type HifiEngineConfig = {
    /** 手動指定的 mpv 路徑，null 表示自動檢測。 */
    mpvPath: string | null;
    audioDevice: string;
    exclusive: boolean;
    dsdMode: HifiDsdMode;
    softwareVolume: boolean;
    /**
     * mpv 的 volume，0–100：應用音量（0–1）的立方根乘 100，不取整。mpv 按三次方曲線換成增益，增益就等於應用音量。
     * 渲染端總是填它；主程序只在 softwareVolume 時用，否則 mpv 固定 100。
     */
    volume: number;
    /** 應用裡的靜音：不論軟體音量開沒開都下發給 mpv 的 mute；不靜音時不碰樣本，位元完美不受影響。 */
    muted: boolean;
};

export type HifiSourceRequest =
    | {
        kind: 'local';
        /** 渲染端為這個 File 生成的隨機鍵；主程序據此向渲染端拉塊。 */
        sourceKey: string;
        size: number;
        mimeType: string;
        fileName: string;
    }
    | {
        kind: 'navidrome';
        /** 帶憑據的 stream 地址（format=raw）；只在主程序內用於 net.fetch，不進 mpv 引數和日誌。 */
        url: string;
        fileName: string;
    };

export type HifiLoadRequest = {
    /** 渲染端為這一次起播生成的不透明鍵（songKey + 隨機字尾），用來丟棄過時事件。 */
    trackKey: string;
    /** getPlaybackSongKey(song)。 */
    songKey: string;
    source: HifiSourceRequest;
    startSec: number;
    paused: boolean;
    loopFile: boolean;
};

export type HifiLoadResult =
    | { ok: true; state: HifiEngineState }
    | { ok: false; errorCode: HifiErrorCode; detail?: string };

export type HifiPlaybackStatus = 'stopped' | 'starting' | 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

/** mpv 的 audio-params / audio-out-params，鍵名換成駝峰。format 如 's16'、's32'、'float'、'floatp'。 */
export type HifiMpvAudioParams = {
    samplerate: number;
    channelCount: number;
    channels: string;
    format: string;
};

/** track-list 裡選中的音軌。 */
export type HifiMpvTrackInfo = {
    codec: string | null;
    codecDesc: string | null;
    decoder: string | null;
    demuxSamplerate: number | null;
    demuxChannelCount: number | null;
    demuxBitrate: number | null;
    formatName: string | null;
};

export type HifiQueuedTrack = {
    trackKey: string;
    songKey: string;
};

export type HifiEngineState = {
    status: HifiPlaybackStatus;
    processRunning: boolean;
    trackKey: string | null;
    songKey: string | null;
    sourceKind: 'local' | 'navidrome' | null;
    /** 本地源的 sourceKey；視窗重建後新渲染程序用它重新登記同一個 File。 */
    localSourceKey: string | null;
    durationSec: number | null;
    positionSec: number;
    paused: boolean;
    loopFile: boolean;
    audioParams: HifiMpvAudioParams | null;
    audioOutParams: HifiMpvAudioParams | null;
    /** mpv 的 current-ao，如 'wasapi'、'coreaudio'、'alsa'、'pipewire'。 */
    currentAo: string | null;
    audioDevice: string | null;
    exclusive: boolean;
    /** mpv 的 audio-spdif，DoP 時為 'dsd'。 */
    spdif: string | null;
    volume: number;
    track: HifiMpvTrackInfo | null;
    /** 已用 loadfile append 預載、等著無縫接上的下一首。 */
    next: HifiQueuedTrack | null;
    errorCode: HifiErrorCode | null;
    circuitOpen: boolean;
    /** 每次推送加一，渲染端丟棄亂序到達的舊狀態。 */
    seq: number;
};

export type HifiClockReason = 'tick' | 'seek' | 'pause' | 'resume' | 'load';

export type HifiClockUpdate = {
    trackKey: string | null;
    positionSec: number;
    paused: boolean;
    reason: HifiClockReason;
    seq: number;
    /** 主程序從 mpv 讀到這個位置時的 Date.now()；渲染程序按它補上推送路上耽擱的時間。 */
    sampledAtMs: number;
};

export type HifiErrorEvent = {
    code: HifiErrorCode;
    trackKey: string | null;
    /** 已去掉查詢串和憑據的說明，只用於日誌。 */
    detail?: string;
    /** true 表示這次播放已經停了，渲染端要回落。 */
    fatal: boolean;
};

/** 主程序向渲染端要本地檔案的一段位元組。 */
export type HifiReadRequest = {
    readId: string;
    sourceKey: string;
    offset: number;
    length: number;
};

export type HifiReadResponse =
    | { status: 'ok'; data: Uint8Array }
    | { status: 'unknown-source' }
    | { status: 'failed' };

/** 源的格式：本地取自 music-metadata，Navidrome 取自 Subsonic 的 bitDepth / samplingRate / channelCount。 */
export type HifiSourceSpec = {
    origin: 'local' | 'navidrome';
    codec: string | null;
    container: string | null;
    bitDepth: number | null;
    sampleRate: number | null;
    channels: number | null;
    lossless: boolean | null;
    isDsd: boolean;
    /** DSD 的位速率，如 2822400（DSD64）。 */
    dsdRate: number | null;
    bitrate: number | null;
};

/**
 * rate-passthrough：Linux 上經 PipeWire 輸出，PipeWire 報告的裝置取樣率和 mpv 交出的一致（沒被 PipeWire 重取樣）。
 * 這只是 PipeWire 自己報的狀態，DAC 實際收到什麼要在實機上由人確認。
 */
export type HifiSignalVerdict = 'bit-perfect' | 'dop' | 'rate-passthrough' | 'converted' | 'shared-mixer' | 'unknown';

/** system：mpv 之後、音效卡之前的系統音訊服務（目前只有 Linux 的 PipeWire）。 */
export type HifiSignalStageId = 'source' | 'transport' | 'decode' | 'process' | 'output' | 'system';

export type HifiSignalStageStatus = 'passthrough' | 'converted' | 'bypassed' | 'unknown';

/**
 * filter：PipeWire 裡 mpv 和音效卡之間的濾波鏈（均衡器、remap、loopback 這些虛擬節點）。volume：process 一級是 mpv 的軟體音量，
 * system 一級是 PipeWire 在流或裝置上乘的軟體音量。float-to-int：32 位浮點轉成 s32，±1.0 以內每個取樣的數值不變，
 * 只有超過 0 dBFS 的被截頂；資料格式變了，仍不算位元完美。to-float：轉成浮點而數值不變（有效位數不超過尾數的整數轉 float /
 * double、float 轉 double）。別的取樣格式變化（float 轉 s24 / s16、double 轉整數、32 bit 整數轉 float、縮窄位寬）是 format。
 */
export type HifiSignalConversion = 'resample' | 'format' | 'float-to-int' | 'to-float' | 'channels' | 'dsd-to-pcm' | 'dop' | 'volume' | 'shared-mixer' | 'filter';

export type HifiSignalFormat = {
    sampleRate: number | null;
    bitDepth: number | null;
    /** mpv 的取樣格式名（'s16'、's32'、'floatp'…）或源的編碼名。 */
    sampleFormat: string | null;
    channels: number | null;
    dsdRate: number | null;
};

export type HifiSignalStage = {
    id: HifiSignalStageId;
    status: HifiSignalStageStatus;
    conversions: HifiSignalConversion[];
    format: HifiSignalFormat | null;
    /** 這一級的補充說明，不翻譯：編碼名、'format=raw'、AO 名加裝置名。 */
    detail: string | null;
};

export type HifiSignalPath = {
    verdict: HifiSignalVerdict;
    stages: HifiSignalStage[];
    conversions: HifiSignalConversion[];
    output: {
        ao: string | null;
        device: string | null;
        exclusive: boolean;
    };
    /** 有 PipeWire 探測結果時，逐項列出 PipeWire 這一段對不對得上；沒有探測（非 Linux、沒有 pw-dump、找不到流）為 null。 */
    system: HifiSystemReport | null;
};

export type HifiPipewireVolume = {
    /** 節點的總音量（線性，1 為 100%）。 */
    volume: number | null;
    mute: boolean;
    channelVolumes: number[];
    /** PipeWire 在軟體里乘上去的那部分音量（硬體音量做不了的部分）；沒有時為 null。 */
    softVolumes: number[] | null;
    softMute: boolean | null;
};

export type HifiPipewireFormat = {
    /** PipeWire 的格式名：'S32LE'、'S24_32LE'、'F32P'… */
    format: string | null;
    rate: number | null;
    channels: number | null;
};

/** 主程序用 pw-dump 讀出的、mpv 那路流在 PipeWire 裡的去向。欄位都是 PipeWire 報的原樣，沒有推斷。 */
export type HifiOutputProbe = {
    backend: 'pipewire';
    /**
     * 第一次讀到這份結果的時刻（主程序讀 pw-dump 時的 Date.now()）。之後讀到一樣的結果時 store 不重寫
     * （isSameOutputProbe 不比 at），所以它不是最近一次探測的時刻。
     */
    at: number;
    stream: {
        nodeId: number;
        state: string | null;
        format: HifiPipewireFormat;
        volume: HifiPipewireVolume | null;
    };
    /**
     * 從 mpv 的流到裝置之間經過的虛擬節點（濾波鏈、remap、loopback），按先後。鏈路停在沒有 link-group 的虛擬 sink
     * （EasyEffects 這類）時，它是最後一項，device 為 null。
     */
    filters: Array<{ nodeId: number; name: string; description: string | null }>;
    /** 最後接到的裝置節點；沒接上、鏈路走不到裝置或停在虛擬 sink 時為 null。 */
    device: {
        nodeId: number;
        name: string;
        description: string | null;
        /** 'alsa'、'bluez5'… 取自 device.api 或 api.* 屬性。 */
        api: string | null;
        /** ALSA 的 api.alsa.path，如 'hw:D10'。 */
        path: string | null;
        state: string | null;
        format: HifiPipewireFormat;
        volume: HifiPipewireVolume | null;
    } | null;
    /** pw-metadata settings 裡的時鐘設定。 */
    graph: {
        clockRate: number | null;
        allowedRates: number[];
        forceRate: number | null;
    };
    /** 同一裝置上別的正在放的流（不含 mpv 這一路）。own：來自 Folia 自己的程序（系統媒體控制的靜音保活、Web 引擎）。 */
    otherStreams: Array<{ nodeId: number; name: string; own: boolean }>;
};

export type HifiSystemCheckId = 'rate' | 'filters' | 'streamVolume' | 'deviceVolume' | 'otherStreams' | 'channels';

export type HifiSystemCheck = {
    id: HifiSystemCheckId;
    ok: boolean;
    /**
     * 不翻譯的補充：'96000 → 48000'、濾波節點名、'87%'、別的流名。rate 一項為 'unknown' 時：鏈路停在虛擬 sink
     * （EasyEffects 這類），PipeWire 報不出最後接到哪塊音效卡（SYSTEM_DEVICE_UNKNOWN，在 signalPathSystem.ts）。
     */
    detail: string | null;
};

export type HifiSystemReport = {
    backend: 'pipewire';
    checks: HifiSystemCheck[];
    /** 裝置名；鏈路停在虛擬 sink、不知道最後接到哪塊音效卡時為 null。 */
    deviceName: string | null;
    deviceRate: number | null;
    deviceFormat: string | null;
    /** pw-metadata 允許的取樣率；判斷「為什麼沒切」時要用。 */
    allowedRates: number[];
    /** pw-metadata 裡的 clock.force-rate：強制的取樣率；沒強制（0 或沒設）時為 null。 */
    forceRate: number | null;
};

/** Linux：推給主程序 MPRIS 的 HiFi 播放狀態（electron/hifi/mpris/mprisIpc.cjs 校驗）。active 為假時主程序交還匯流排名。 */
export type HifiMprisState =
    | { active: false }
    | {
        active: true;
        trackKey: string;
        title: string;
        artists: string[];
        album: string;
        durationSec: number | null;
        status: 'Playing' | 'Paused' | 'Stopped';
        /** atMs（Date.now()）那一刻的位置；在放時主程序從這裡往後外推。 */
        positionSec: number;
        atMs: number;
        /** 這次推送是因為跳轉：主程序補發 Seeked。 */
        seeked: boolean;
    };

/** MPRIS 的封面：頁面讀到的圖片位元組，讀不到時退回 http(s) 原址（主程序下載成檔案，原址不交給 MPRIS）。 */
export type HifiMprisArtwork = { bytes: Uint8Array; mimeType: string } | { url: string };

/** HiFi 在放時主程序有沒有在會話總線上登記好 MPRIS。 */
export type HifiMprisStatus = { registered: boolean };

/** 系統媒體面板經 MPRIS 發來的按鍵。 */
export type HifiMprisCommand = 'play' | 'pause' | 'playpause' | 'stop' | 'next' | 'previous';
