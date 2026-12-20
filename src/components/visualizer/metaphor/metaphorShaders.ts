// src/components/visualizer/metaphor/metaphorShaders.ts
// 隱喻的著色器。畫面分兩步：
// 1. 墨場：字形和融球、裝飾圖形用加法混合畫進一張半浮點的離屏圖，三路各管一樣——R 是墨、G 是網點的濃淡、B 是強調色的墨。
//    字形貼圖有兩個通道：緊的（輕微模糊，閾值一切就是字形）和寬的（大模糊，字周圍的一團），所以字和融球挨近了會連在一起。
// 2. 顯影：全屏一遍。先讓流場把取樣位置推歪（每秒 8 格地跳，像逐格動畫，流場本身走得很慢），再對墨切閾值（閾值被噪點攪過，邊緣是毛的），
//    閾值以下的那圈模糊變成半調網點，最後壓上砂紙顆粒和雜點。紙墨對調、漫墨也在這裡。
// 墨場還有第二張圖（uTint，多目標渲染的第二個輸出）：強調色的墨各是什麼顏色——rgb 是顏色乘墨量、a 是墨量，顯影時相除得到那一處的顏色。
//    關鍵字各有各的顏色（主題的 wordColors），強調色融球是主題的強調色；幾樣疊在一起時按墨量混。
// 著色器裡的平方、立方都寫成相乘：負數的 pow 在 D3D 上是 NaN。

export const METAPHOR_GLYPH_VERTEX = /* glsl */ `
attribute vec2 aOffset;
attribute vec2 aTime;
attribute vec3 aMeta;
attribute vec3 aTint;
uniform float uTime;
uniform float uMelt;
uniform float uPop;
varying vec2 vUv;
varying vec2 vTime;
varying vec3 vMeta;
varying vec2 vWorld;
varying vec2 vQuad;
varying vec3 vTint;

void main() {
    float dt = uTime - aTime.x;
    float on = step(0.0, dt);
    // 開唱的一下鼓起來，慢慢收回去；還沒唱到的略小一點
    float scale = mix(0.94, 1.0 + uPop * 0.18 * exp(-max(dt, 0.0) * 2.2), on);
    vec3 p = position;
    // 化開：各自朝自己的方向散出去（不是往下淌）
    float away = aMeta.x * 6.2832;
    p.xy += vec2(cos(away), sin(away)) * uMelt * uMelt * (0.4 + fract(aMeta.x * 7.31) * 0.9) * aMeta.z;
    scale *= 1.0 + uMelt * 0.25;
    p.xy += aOffset * scale;
    vUv = uv;
    vTime = aTime;
    vMeta = aMeta;
    vTint = aTint;
    vWorld = (modelMatrix * vec4(p, 1.0)).xy;
    // 這一格里的位置（-1..1）：四個角按左下、右下、右上、左上的順序排
    int corner = gl_VertexID - (gl_VertexID / 4) * 4;
    vQuad = vec2(corner == 0 || corner == 3 ? -1.0 : 1.0, corner < 2 ? -1.0 : 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const METAPHOR_GLYPH_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uTime;
uniform float uReveal;
uniform float uMelt;
uniform float uShakeTime;
uniform float uWobble;
varying vec2 vUv;
varying vec2 vTime;
varying vec3 vMeta;
varying vec2 vWorld;
varying vec2 vQuad;
varying vec3 vTint;
layout(location = 1) out highp vec4 outTint;

// 註記的字比線細，抖得比線小一點，不然筆畫會斷
const float NOTE_SHAKE = 0.6;
// 註記周圍那圈網點往外探多遠（世界單位）。字本身的那團模糊在畫面上只有一兩個畫素，比一顆網點還小，得往外多取幾下
const float NOTE_FRINGE = 0.05;

void main() {
    // 註記（結束時間是個很大的負數）和線稿是同一支筆寫的：用線稿那張世界位移場把取樣位置推歪（和 METAPHOR_SHAPE_FRAGMENT 裡的是同一個式子）。
    float note = step(vTime.y, -10000.0);
    vec2 w = vWorld;
    vec2 shake = vec2(sin(w.y * 1.7 + uShakeTime * 0.35) + sin(w.x * 0.9 - uShakeTime * 0.2), sin(w.x * 1.3 - uShakeTime * 0.3) + sin(w.y * 1.1 + uShakeTime * 0.25)) * 0.5
        + 0.32 * vec2(sin(w.y * 7.1 + w.x * 2.3 + uShakeTime * 0.6), sin(w.x * 6.3 - w.y * 1.9 - uShakeTime * 0.5))
        + 0.12 * vec2(sin(w.y * 37.0 + w.x * 17.0) + sin(w.x * 53.0), sin(w.x * 41.0 - w.y * 13.0) + sin(w.y * 59.0));
    shake *= uWobble * NOTE_SHAKE * note;
    // 世界裡的位移換成貼圖座標的位移：用螢幕上相鄰畫素的差解出來，字轉了角度也對
    vec2 wx = dFdx(vWorld);
    vec2 wy = dFdy(vWorld);
    float det = wx.x * wy.y - wx.y * wy.x;
    float inv = abs(det) > 1e-12 ? 1.0 / det : 0.0;
    vec2 ux = dFdx(vUv);
    vec2 uy = dFdy(vUv);
    vec2 qx = dFdx(vQuad);
    vec2 qy = dFdy(vQuad);
    vec2 step2 = vec2(shake.x * wy.y - shake.y * wy.x, shake.y * wx.x - shake.x * wx.y) * inv;
    vec2 uv = vUv + ux * step2.x + uy * step2.y;
    vec2 s = texture2D(uAtlas, uv).rg;
    float fringe = 0.0;
    if (note > 0.5) {
        // 繞一圈取六下寬通道，取最濃的：字周圍就有了和線兩邊一樣寬的一圈。探出這一格的不算（那邊是圖集裡別的字）
        for (int i = 0; i < 6; i++) {
            float a = float(i) * 1.0472 + 0.3;
            vec2 o = vec2(cos(a), sin(a)) * NOTE_FRINGE;
            vec2 k = vec2(o.x * wy.y - o.y * wy.x, o.y * wx.x - o.x * wx.y) * inv;
            vec2 q = vQuad + qx * k.x + qy * k.y;
            float inside = step(max(abs(q.x), abs(q.y)), 1.0);
            fringe = max(fringe, textureLod(uAtlas, uv + ux * k.x + uy * k.y, 0.0).g * inside);
        }
    }
    float dt = uTime - vTime.x;
    float on = step(0.0, dt);
    float age = max(dt, 0.0);
    // 墨凝出來：先是一團（寬通道），很快收緊成字形（緊通道）
    float set = on * (1.0 - exp(-age * 4.5));
    float bulge = on * exp(-age * 1.5);
    float keep = 1.0 - uMelt;
    float ink = s.r * set * keep * keep + s.g * (bulge * 1.25 + 0.3 * set + 0.9 * uMelt * set) * keep;
    // 沒唱到的字只是一層網點的影子；唱過的字周圍留一圈網點
    float tone = (s.r * (1.0 - set) * 0.85 + s.g * (0.3 + 0.45 * set)) * uReveal * keep;
    // 註記到時候直接出現：細的墨字，沒有那一團；字周圍留一圈淡的網點，和線兩邊的毛邊是一回事
    ink = mix(ink, s.r * on * keep * keep * 1.12, note);
    tone = mix(tone, min(0.55, max(s.g, fringe) * 1.6) * on * keep, note);
    gl_FragColor = vec4(ink * (1.0 - vMeta.y), tone, ink * vMeta.y, 1.0);
    outTint = vec4(vTint * (ink * vMeta.y), ink * vMeta.y);
}
`;

export const METAPHOR_SHAPE_VERTEX = /* glsl */ `
attribute vec2 iPos;
attribute vec2 iScale;
attribute float iRot;
attribute vec3 iMix;
attribute float iShape;
attribute float iParam;
varying vec2 vL;
varying vec2 vWorld;
varying vec2 vTurn;
varying vec3 vMix;
varying float vShape;
varying float vParam;
varying vec2 vScale;

// 每一格四周多留的邊（世界單位）：給抖動和線兩邊那圈網點留地方
const float MARGIN = 0.2;

void main() {
    // 圓弧那一格是正方的：sy 是線寬的倍數，不是半軸
    vec2 scale = iShape > 2.5 && iShape < 3.5 ? vec2(iScale.x) : iScale;
    vec2 local = position.xy * (scale + MARGIN);
    float c = cos(iRot);
    float s = sin(iRot);
    vec2 o = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
    vL = local;
    vWorld = iPos + o;
    vTurn = vec2(c, s);
    vMix = iMix;
    vShape = iShape;
    vParam = iParam;
    vScale = iScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(iPos + o, 0.0, 1.0);
}
`;

export const METAPHOR_SHAPE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uWobble;
uniform vec3 uAccent;
layout(location = 1) out highp vec4 outTint;
varying vec2 vL;
varying vec2 vWorld;
varying vec2 vTurn;
varying vec3 vMix;
varying float vShape;
varying float vParam;
varying vec2 vScale;

// 線稿的線的半寬（世界單位），和 metaphorFigures.ts 的 STROKE 一致
const float STROKE = 0.016;
// 線兩邊那圈網點有多寬
const float FRINGE = 0.11;

void main() {
    // 手抖：整個世界共用一張位移場（大的慢慢晃、中的、細碎的三層），同一個地方的線和點挪得一樣，接頭不會散開。
    // 細碎的那層不隨時間動：它是紙的毛糙，線的邊緣靠它變毛。
    vec2 w = vWorld;
    vec2 shake = vec2(sin(w.y * 1.7 + uTime * 0.35) + sin(w.x * 0.9 - uTime * 0.2), sin(w.x * 1.3 - uTime * 0.3) + sin(w.y * 1.1 + uTime * 0.25)) * 0.5
        + 0.32 * vec2(sin(w.y * 7.1 + w.x * 2.3 + uTime * 0.6), sin(w.x * 6.3 - w.y * 1.9 - uTime * 0.5))
        + 0.12 * vec2(sin(w.y * 37.0 + w.x * 17.0) + sin(w.x * 53.0), sin(w.x * 41.0 - w.y * 13.0) + sin(w.y * 59.0));
    shake *= uWobble;
    // 位移場是世界方向的，轉回這一格自己的方向
    vec2 L = vL + vec2(shake.x * vTurn.x + shake.y * vTurn.y, shake.y * vTurn.x - shake.x * vTurn.y);
    float inked = min(1.0, vMix.x + vMix.z);
    float core;
    float halo;
    if (vShape < 0.5) {
        // 融球：中間高、邊上平滑落到 0，幾個挨近了相加就連成一片
        vec2 q = L / vScale;
        float k = max(0.0, 1.0 - dot(q, q));
        core = k * k * k * 1.45;
        halo = k * k * 0.55;
        gl_FragColor = vec4(core * vMix.x, k * k * vMix.y * 0.6 + halo * (vMix.x + vMix.z), core * vMix.z, 1.0);
        outTint = vec4(uAccent * (core * vMix.z), core * vMix.z);
        return;
    }
    if (vShape < 1.5) {
        // 圓環：一道細的環帶
        float band = abs(length(L / vScale) - 0.88);
        core = 1.0 - smoothstep(0.012, 0.03, band);
        halo = 1.0 - smoothstep(0.02, 0.12, band);
        gl_FragColor = vec4(core * vMix.x, core * vMix.y + halo * 0.35, core * vMix.z, 1.0);
        outTint = vec4(uAccent * (core * vMix.z), core * vMix.z);
        return;
    }
    // 細線、圓弧、波浪線：先算到線的中心有多遠（d）和線的半寬（reach）
    float d;
    float reach = STROKE;
    float cut = 1.0;
    if (vShape < 2.5) {
        // 細線（也是版面裡的色帶）：一個長方形；param 大於 0 時切成那麼多段虛線
        reach = vScale.y;
        d = max(abs(L.y), abs(L.x) - vScale.x + reach);
        if (vParam > 0.5) cut = step(fract((L.x / vScale.x * 0.5 + 0.5) * vParam + 0.25), 0.55);
    } else if (vShape < 3.5) {
        // 圓弧：線寬按世界單位算，不跟著半徑變粗；只畫轉角兩邊 param × π 以內的那一段
        reach = STROKE * vScale.y;
        d = abs(length(L) - 0.9 * vScale.x);
        cut = step(abs(atan(L.y, L.x)), vParam * 3.14159 + 0.001);
    } else {
        // 波浪線：param 個半波，兩頭都落在零點上；到曲線的距離按斜率折算
        float phase = 1.5708 * vParam * (L.x / vScale.x + 1.0);
        float amp = vScale.y * 0.75;
        float slope = amp * cos(phase) * 1.5708 * vParam / vScale.x;
        d = abs(L.y - amp * sin(phase)) / sqrt(1.0 + slope * slope);
        cut = step(abs(L.x), vScale.x);
    }
    // 線的邊是一道緩坡，不是一刀切：顯影時閾值被噪點攪過，緩坡上切出來的邊才是毛的
    float soft = min(reach, STROKE);
    core = (1.0 - smoothstep(reach - soft * 0.8, reach + soft * 1.4, d)) * cut;
    // 墨線兩邊一圈網點：線不是乾乾淨淨浮在紙上的
    halo = (1.0 - smoothstep(reach, reach + FRINGE, d)) * cut * max(inked * 0.55, vMix.y * 0.4);
    gl_FragColor = vec4(core * vMix.x, core * vMix.y + halo, core * vMix.z, 1.0);
    outTint = vec4(uAccent * (core * vMix.z), core * vMix.z);
}
`;

export const METAPHOR_DEVELOP_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const METAPHOR_DEVELOP_FRAGMENT = /* glsl */ `
uniform sampler2D uField;
uniform sampler2D uTint;
uniform vec2 uRes;
uniform float uPixelRatio;
uniform float uTime;
uniform float uFlow;
uniform float uGrain;
uniform float uDot;
uniform float uAngle;
uniform float uFlood;
uniform float uInvert;
uniform float uSeed;
uniform float uSeeThrough;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uAccent;
uniform vec3 uTone;
varying vec2 vUv;

// 座標是整畫素、數值大：用這個不帶 sin 的雜湊，便宜的那種在大座標上會排出一列列豎紋
float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
    // CSS 畫素：網點、顆粒的大小不跟著螢幕的畫素密度變
    vec2 frag = vUv * uRes / uPixelRatio;
    float aspect = uRes.x / uRes.y;
    vec2 p = vec2(vUv.x * aspect, vUv.y);
    // 流場每秒 8 格，顆粒每秒 6 格
    float tq = floor(uTime * 8.0) / 8.0;
    float beat = floor(uTime * 6.0);

    // 流場：一層大的慢慢推，一層小的抖
    vec2 warp = (vec2(vnoise(p * 3.2 + vec2(0.0, tq * 0.16)), vnoise(p * 3.2 + vec2(17.3, -tq * 0.13))) - 0.5) * 0.024
        + (vec2(vnoise(p * 9.0 + vec2(tq * 0.3, 3.0)), vnoise(p * 9.0 + vec2(31.7, -tq * 0.27))) - 0.5) * 0.007;
    warp *= uFlow;
    warp.x /= aspect;
    vec2 uv = vUv + warp;
    vec4 field = texture2D(uField, uv);
    // 這一處強調色的墨是什麼顏色（關鍵字各有各的）；沒有墨的地方用主題的強調色
    vec4 tint = texture2D(uTint, uv);
    vec3 accentColor = tint.a > 0.002 ? clamp(tint.rgb / tint.a, 0.0, 1.0) : uAccent;

    // 閾值被噪點攪過：墨的邊緣像砂紙上蹭出來的
    float rough = (vnoise(frag * 0.45 + uSeed * 91.0) - 0.5) * 0.16 + (hash(floor(frag * 0.9) + uSeed * 13.0) - 0.5) * 0.08;
    float threshold = 0.5 + rough * uGrain;
    float inkField = field.r + uFlood;
    float inkEdge = max(fwidth(inkField), 0.0001) * 0.75;
    float ink = smoothstep(threshold - inkEdge, threshold + inkEdge, inkField);
    float accentEdge = max(fwidth(field.b), 0.0001) * 0.75;
    float accent = smoothstep(threshold - accentEdge, threshold + accentEdge, field.b);

    // 半調：閾值以下的那圈模糊、沒唱到的字、網點雲和四角的暗角，都畫成大小不一的圓點
    vec2 centered = vUv - 0.5;
    float vignette = smoothstep(0.42, 1.0, length(centered) * 1.3);
    float tone = clamp(field.g * 0.9 + (field.r + field.b) * 0.5 + vignette * 0.3, 0.0, 1.0);
    float ca = cos(uAngle);
    float sa = sin(uAngle);
    vec2 grid = vec2(frag.x * ca - frag.y * sa, frag.x * sa + frag.y * ca) / uDot;
    // 最濃的地方圓點也只是剛好相連，留著格子間的紙，不糊成一片平的灰
    float radius = sqrt(tone) * 0.58;
    float soft = 0.9 / uDot;
    float dots = (1.0 - smoothstep(radius - soft, radius + soft, length(fract(grid) - 0.5))) * step(0.015, tone);

    vec3 paper = mix(uPaper, uInk, uInvert);
    vec3 inkColor = mix(uInk, uPaper, uInvert);
    vec3 color = mix(paper, mix(paper, uTone, 0.82), dots);
    color = mix(color, accentColor, accent);
    // 強調色融球蓋著還沒唱到的字時：字的網點影子壓在它上面，照樣看得見
    color = mix(color, mix(accentColor, inkColor, 0.4), dots * accent * smoothstep(0.85, 1.0, field.g));
    // 墨最後畫：強調色融球漂到字上時，字壓在它上面照樣讀得出來
    color = mix(color, inkColor, ink);

    // 畫面四角的裁切標記：釘在螢幕上，不跟著鏡頭走
    vec2 edge = min(frag, uRes / uPixelRatio - frag);
    float mark = max(
        step(abs(edge.x - 18.0), 0.75) * step(18.0, edge.y) * step(edge.y, 34.0),
        step(abs(edge.y - 18.0), 0.75) * step(18.0, edge.x) * step(edge.x, 34.0));
    color = mix(color, inkColor, mark * 0.85);

    // 砂紙：細顆粒每格換一次，紙的斑駁不動，再撒一點雜點（紙上是墨色的，墨裡是紙色的）
    float fine = hash(floor(frag / 1.4) + beat * 7.13 + uSeed * 3.0);
    float mottle = vnoise(frag * 0.12 + uSeed * 50.0);
    float speck = step(0.988, hash(floor(frag / 2.2) + beat * 3.7 + 0.5));
    color *= 1.0 + ((fine - 0.5) * 0.22 + (mottle - 0.5) * 0.1) * uGrain;
    color = mix(color, mix(inkColor, paper, ink), speck * 0.55 * min(uGrain, 1.5));

    // 播放頁透明時紙不畫：只留墨、強調色和網點（反相的鏡頭整個是實的）
    float alpha = mix(1.0, max(max(ink, accent), max(max(dots * 0.82, mark), uInvert)), uSeeThrough);
    gl_FragColor = vec4(clamp(color, 0.0, 1.0) * alpha, alpha);
}
`;
