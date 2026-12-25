import { NEBBIA_SCENE_COMMON_GLSL } from './nebbiaSceneCommonGlsl';
import { NEBBIA_SPOT_GLSL } from './nebbiaSpotGlsl';

// src/components/visualizer/nebbia/nebbiaSceneGlsl.ts
// 公交車側窗外的雨夜街景（GLSL，主著色器和霧的預渲染共用）：遠近兩層樓群、主題色霓虹散景、路燈招牌、溼路面倒影、
// 車燈、斜著落的雨，和打向正在唱的字的兩盞聚光燈。scene(q, b) 裡 b 是模糊半徑（屏高的比例），霧後面的窗外用大的 b。
// 窗外每樣都能在設定裡單獨關掉（uScenery）。
// 雜湊、光點這些和水族箱共用的函式在 nebbiaSceneCommonGlsl.ts。
// 著色器從原型（feat/fog-write-prototype 分支 dev/prototypes/fog-write/index.html）搬來；格子偽隨機數 h1 後來換成了純算術雜湊，分佈不變、每格的樣子和原型不同。
export const NEBBIA_SCENE_GLSL = /* glsl */ `${NEBBIA_SCENE_COMMON_GLSL}// 路灯和招牌（倒影也用它）
vec3 lampsSigns(vec2 q, float b, float t) {
  vec3 c = vec3(0.0);
  // 招牌、店面：近，移動快，帶橫向拖影
  float xs = q.x + t * 0.42, cw = 0.34, streak = 0.012 * uBus;
  float cs = floor(xs / cw);
  // 招牌的燈在 0.46–0.56 高、店面在 0.645（倒影呼叫時 q、b 不一樣，各自判斷）
  bool sg = abs(q.y - 0.51) < 0.05 + reach(0.016, b + 0.002), sh = abs(q.y - 0.645) < reach(0.026, b + 0.003);
  if (sg || sh) for (float k = -1.0; k <= 1.0; k++) {
    float n = cs + k;
    // 招牌、店面的燈：都畫成圓的散景光斑（遠處的燈失焦後是圓的），不畫方塊
    if (sg) {
      vec2 cen = vec2((n + 0.2 + 0.6 * h1(n)) * cw, 0.46 + 0.1 * h1(n + 17.0));
      if (h1(n + 33.0) < 0.75) c += pick(h1(n + 2.0)) * glowPt(vec2(xs, q.y) - cen, 0.006 + 0.01 * h1(n + 5.0), b + 0.002, streak) * 1.6;
    }
    // 店面：底層一兩團暖光
    vec2 shop = vec2((n + 0.5) * cw, 0.645);
    if (sh && h1(n + 41.0) < 0.6) c += mix(SODIUM, pick(h1(n + 8.0)), 0.3) * glowPt(vec2(xs, q.y) - shop, 0.016 + 0.01 * h1(n + 3.0), b + 0.003, streak) * 0.9;
  }
  // 路燈：中景，燈頭 + 雨裡的大光暈（0.36 高，光暈半徑 0.07）
  float xl = q.x + t * 0.22, lw = 0.55;
  float cl = floor(xl / lw);
  if (abs(q.y - 0.36) < reach(0.07, b)) for (float k = -1.0; k <= 1.0; k++) {
    vec2 d = vec2(xl - (cl + k + 0.5) * lw, q.y - 0.36);
    c += SODIUM * (glowPt(d, 0.007, b, 0.004 * uBus) * 2.6 + glowPt(d, 0.07, b, 0.0) * 0.3);
  }
  return c;
}
// 一層樓群（layer 0 = 遠，1 = 近）。返回 rgb = 顏色，a = 覆蓋度。
// 每格一棟：寬度、高度隨機，一半帶收分的頂層，少數頂上有天線；立面下亮上暗（被街燈照）、一側有一道邊光；
// 窗是小格子，每棟亮燈比例不同，有的整層全黑，亮著的窗分暖白、冷白和主題色，亮度不一。
vec4 building(vec2 q, float b, float t, float layer) {
  float near = layer;
  float x = q.x + t * mix(0.02, 0.035, near) + layer * 7.7;
  float cw = mix(0.065, 0.12, near), aa = max(b, 0.0012);
  float c0 = floor(x / cw);
  vec4 res = vec4(0.0);
  // 每棟樓（連收分頂層、天線）都落在自己那一格里，左右鄰居只在離格邊不到模糊半徑（再加天線寬）時才碰得到這個畫素：
  // 離得更遠時鄰居的覆蓋度必然是 0，跳過，畫面不變。清晰窗外模糊半徑很小，大部分畫素只用算本格一棟
  float fx = x - c0 * cw, nbReach = aa + 0.0013;
  for (float k = -1.0; k <= 1.0; k++) {
    if ((k < 0.0 && fx > nbReach) || (k > 0.0 && cw - fx > nbReach)) continue;
    float n = c0 + k + layer * 100.0;
    float w = cw * (0.72 + 0.26 * h1(n));
    float left = (c0 + k) * cw + (cw - w) * h1(n + 1.0);
    float lx = x - left;
    float hgt = mix(0.07, 0.11, near) + mix(0.16, 0.27, near) * pow(h1(n + 2.0), 1.5);
    float base = HZ + near * 0.015;
    float top = base - hgt;
    // 收分的頂層
    bool tier = h1(n + 3.0) < 0.5;
    float tw = w * (0.5 + 0.25 * h1(n + 4.0)), tl = (w - tw) * 0.5, th = hgt * (0.12 + 0.15 * h1(n + 5.0));
    float body = smoothstep(-aa, aa, lx) * smoothstep(-aa, aa, w - lx) * smoothstep(-aa, aa, q.y - top);
    float up = tier ? smoothstep(-aa, aa, lx - tl) * smoothstep(-aa, aa, tl + tw - lx) * smoothstep(-aa, aa, q.y - (top - th)) : 0.0;
    float roof = tier ? top - th : top;
    // 天線
    float ant = h1(n + 6.0) < 0.3 ? smoothstep(0.0012 + aa, 0.0, abs(lx - w * 0.5)) * smoothstep(-aa, aa, q.y - (roof - 0.04 - 0.03 * h1(n + 7.0))) : 0.0;
    float cov = max(max(body, up), ant);
    if (cov <= 0.0) continue;
    // 立面：暗色，按樓略有差別；越往下越被街面的燈照亮；左側一道細邊光
    vec3 fac = mix(uSky0, vec3(0.015, 0.018, 0.025), 0.55) * (0.7 + 0.6 * h1(n + 8.0));
    float lowLit = pow(clamp((q.y - roof) / (base - roof), 0.0, 1.0), 2.5);
    fac += mix(SODIUM, uLa, 0.5) * 0.1 * lowLit * (1.0 - 0.75 * uDay);
    fac += mix(uSky1, uLb, 0.3) * 0.12 * smoothstep(0.003 + aa, 0.0, lx) * body;
    // 白天：立面被阴天的天光照成中灰（按楼略有深浅），夜里的暗轮廓和街灯照到的那截淡下去
    fac = mix(fac, mix(uSky0, uSky1, 0.45) * (0.78 + 0.2 * h1(n + 8.0)), uDay * 0.85);
    // 窗格
    float fh = mix(0.0075, 0.012, near), wc = mix(0.0055, 0.0085, near);
    vec2 g = vec2((lx - wc * 0.6) / wc, (q.y - roof - fh * 0.8) / fh);
    vec2 id = floor(g), f = fract(g);
    float dens = 0.15 + 0.5 * h1(n + 9.0);
    float floorOn = step(0.18, hash(vec2(id.y, n)));
    float on = step(hash(id + n * 3.7), dens) * floorOn;
    // 窗區邊界跟著模糊半徑變軟，糊開時不出硬邊
    float inside = smoothstep(-aa, aa, lx - wc * 0.6) * smoothstep(-aa, aa, w - wc * 0.6 - lx) * smoothstep(-aa, aa, q.y - roof - fh * 0.8) * smoothstep(-aa, aa, base - fh - q.y);
    float pane = smoothstep(0.32, 0.22, abs(f.x - 0.5)) * smoothstep(0.3, 0.2, abs(f.y - 0.5));
    // 被霧糊開時窗格變成平均亮度，不閃
    float blurMix = clamp(b / (wc * 0.8), 0.0, 1.0);
    float win = mix(pane * on, 0.3 * dens * 0.82, blurMix) * inside * max(body, up);
    // 白天窗里的灯基本关掉，只剩暗下来的玻璃
    win *= mix(1.0, 0.3, uDay);
    float hc = hash(id + n * 1.3);
    vec3 wcol = hc < 0.5 ? vec3(1.0, 0.78, 0.5) : (hc < 0.8 ? vec3(0.78, 0.88, 1.0) : pick(hash(id + 5.0)));
    // 糊開時每格的顏色、亮度也換成平均值，否則會出現馬賽克
    wcol = mix(wcol * (0.55 + 0.6 * hash(id + 2.9)), vec3(0.95, 0.82, 0.66) * 0.85, blurMix);
    vec3 bc = fac + wcol * win * mix(0.7, 1.0, near);
    // 遠層被大氣沖淡，往天色靠
    bc = mix(bc, mix(uSky0, uSky1, 0.7), mix(0.45, 0.12, near));
    res = vec4(mix(res.rgb, bc, cov), max(res.a, cov));
  }
  return res;
}
// 從樓群快取取一層（預乘顏色）：橫向按這層的速度（building 裡的 0.02、0.035）平移，環形取樣
vec4 bldAt(sampler2D s, vec2 q, float t, float speed, vec3 g) {
  // 沒有 mipmap；在分支裡取樣，用 textureLod 不依賴導數
  return textureLod(s, vec2((q.x + t * speed) / g.z, (q.y - g.x) / (g.y - g.x)), 0.0);
}
// 主題色霓虹（照雨湖的遠處燈光）：樓群之間密密的彩色小散景，偶爾一大團霓虹帶一圈很大的光暈。
// 顏色取這首歌的三個燈光色；移動速度介於樓群和路燈之間。倒影也用它。
vec3 neonLights(vec2 q, float b, float t) {
  vec3 c = vec3(0.0);
  float bb = b + 0.003;   // 散景本身就是虛的
  // 小散景：兩排格子，每格最多一顆，落在樓群那一段高度裡（0.38–0.58）
  if (abs(q.y - (HZ - 0.12)) < 0.1 + reach(0.012, bb)) for (float row = 0.0; row < 2.0; row++) {
    float x = q.x + t * (0.06 + row * 0.03) + row * 7.3, cw = 0.045 - row * 0.012;
    float c0 = floor(x / cw);
    for (float k = -1.0; k <= 1.0; k++) {
      float n = c0 + k + row * 300.0;
      if (h1(n + 11.0) > 0.85) continue;
      vec2 cen = vec2((c0 + k + 0.15 + 0.7 * h1(n)) * cw, HZ - 0.02 - 0.2 * pow(h1(n + 3.0), 1.6));
      float r = 0.004 + 0.008 * pow(h1(n + 6.0), 3.0);
      c += pick(h1(n + 9.0)) * glowPt(vec2(x, q.y) - cen, r, bb, 0.0) * (1.0 + 1.8 * h1(n + 13.0));
    }
  }
  // 大霓虹：稀疏，一個亮核 + 一圈很大的同色光暈（雨湖左邊那盞洋紅燈）
  float xb = q.x + t * 0.1, bw = 0.75, cb = floor(xb / bw);
  if (abs(q.y - (HZ - 0.14)) < 0.06 + reach(0.13, b)) for (float k = -1.0; k <= 1.0; k++) {
    float n = cb + k + 500.0;
    vec2 d = vec2(xb - (cb + k + 0.2 + 0.6 * h1(n)) * bw, q.y - (HZ - 0.08 - 0.12 * h1(n + 2.0)));
    vec3 lc = pick(h1(n + 4.0));
    c += lc * (glowPt(d, 0.014, bb, 0.0) * 2.0 + glowPt(d, 0.13, b, 0.0) * 0.4);
  }
  return c;
}
${NEBBIA_SPOT_GLSL}
// 雪夜的地面：一层哑光的积雪，不是镜面。低频起伏加细颗粒，灯光只在雪上摊成软软的一团亮，不拉竖直光柱。
// uSnowLight 是这一主题下的实际雪地亮度（深色 0..0.33、浅色 0.67..1）：低时只剩很暗的底色，高时雪面发亮；底色整体压得比原来的亮雪低一截。
vec3 snowGround(vec2 q, float b, float t) {
  float n = vnoise(vec2(q.x * 5.0 + t * 0.03, q.y * 16.0));
  float grain = vnoise(vec2(q.x * 90.0, q.y * 260.0));
  vec3 base = mix(vec3(0.26, 0.32, 0.44), vec3(0.52, 0.60, 0.74), smoothstep(ROAD, 1.02, q.y));
  return base * (0.86 + 0.2 * n + 0.07 * grain) * (0.75 + 0.25 * min(uSnowLight, 1.0));
}
float snowDisc(vec2 d, float r, float aa) { return 1.0 - smoothstep(r - aa, r + aa, length(d)); }
// 路边一个雪人：三个雪球摞起来，煤球眼睛、胡萝卜鼻子、树枝手臂、主题色围巾；跟着街景往后退，隔着一段路一个。
// 返回预乘颜色和覆盖度，和楼群缓存一样由调用方混进去。
vec4 snowman(vec2 q, float b, float t) {
  float aa = max(b, 0.0016);
  float x = q.x + t * 0.22, cw = 1.9, c0 = floor(x / cw);
  vec4 res = vec4(0.0);
  for (float k = -1.0; k <= 1.0; k++) {
    float n = c0 + k;
    if (h1(n + 77.0) < 0.4) continue;   // 隔一段路才有一个
    float sx = (n + 0.35 + 0.3 * h1(n + 3.0)) * cw;
    float dx = x - sx;
    if (abs(dx) > reach(0.11, aa)) continue;
    vec2 d = vec2(dx, q.y - 0.94);
    if (abs(d.y) > reach(0.2, aa)) continue;
    float lo = snowDisc(d - vec2(0.0, -0.05), 0.050, aa);
    float mid = snowDisc(d - vec2(0.0, -0.12), 0.037, aa);
    float head = snowDisc(d - vec2(0.0, -0.175), 0.027, aa);
    float body = max(max(lo, mid), head);
    if (body <= 0.0) continue;
    // 雪球：上亮下暗，带一点蓝；雪地被压暗时雪人也跟着暗一点，不至于从地上跳出来
    vec3 snow = vec3(0.90, 0.94, 1.0) * (0.82 + 0.18 * smoothstep(0.06, -0.04, d.y)) * (0.85 + 0.15 * min(uSnowLight, 1.0));
    // 手臂（两根枯枝）、围巾、眼睛、胡萝卜鼻子
    float arms = softBox(d - vec2(-0.058, -0.135), vec2(0.035, 0.0022), aa) + softBox(d - vec2(0.058, -0.135), vec2(0.035, 0.0022), aa);
    float scarf = softBox(d - vec2(0.0, -0.155), vec2(0.030, 0.0055), aa);
    float eyes = snowDisc(d - vec2(-0.009, -0.179), 0.0032, aa) + snowDisc(d - vec2(0.009, -0.179), 0.0032, aa);
    float nose = softBox(d - vec2(0.015, -0.173), vec2(0.013, 0.003), aa);
    vec3 col = mix(snow, vec3(0.16, 0.12, 0.09), clamp(arms, 0.0, 1.0));
    col = mix(col, mix(uLa, SODIUM, 0.2), clamp(scarf, 0.0, 1.0));
    col = mix(col, vec3(0.03, 0.04, 0.06), clamp(eyes, 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.52, 0.14), clamp(nose, 0.0, 1.0));
    res = vec4(mix(res.rgb, col, body), max(res.a, body));
  }
  return res;
}
// 公交车侧窗外的街景：远处楼群慢、路灯中速、招牌和车灯快。深色主题是细雨都市的夜景，
// 浅色主题（uDay = 1）是白天的细雨都市：阴天的灰天空、立面被天光照亮，霓虹、招牌和聚光灯压暗，霓虹完全关掉。
vec3 scene(vec2 q, float b) {
  float t = uTime * uBus;
  // 白天：灯光都压暗；霓虹（楼群间的彩色散景、天边的辉光和它们的倒影）整块关掉，浅色模式下不闪
  float dayDim = mix(1.0, 0.22, uDay);
  float neonAmt = uNeon * (1.0 - uDay);
  vec3 col = mix(uSky0, uSky1, smoothstep(0.0, HZ, q.y));
  col += mix(uLa, SODIUM, 0.4) * 0.14 * exp(-abs(q.y - HZ + 0.12) * 6.0) * dayDim * (1.0 - uDay);
  // 楼群：远近两层，远层矮、淡、窗小；近层高、细节多
  float aa = max(b, 0.0015), c0;
  // 樓群走快取（nebbiaBuildingCache.ts）。水珠透鏡（b = 0.006）折射得遠，會取到快取範圍外面，照舊現算（只佔幾顆水珠的面積）；
  // 快取還沒畫好的那檔也現算
  bool bldOn = sceneryOn(SCN_BUILDINGS);
  bool cached = b < 0.002 ? uBldOn.x : (b > 0.05 ? uBldOn.z : (b > 0.02 ? uBldOn.y : false));
  if (bldOn && cached) {
    vec4 bf, bn;
    if (b > 0.05) { bf = bldAt(uBld4, q, t, 0.02, uBldGeo[2]); bn = bldAt(uBld5, q, t, 0.035, uBldGeo[2]); }
    else if (b > 0.02) { bf = bldAt(uBld2, q, t, 0.02, uBldGeo[1]); bn = bldAt(uBld3, q, t, 0.035, uBldGeo[1]); }
    else { bf = bldAt(uBld0, q, t, 0.02, uBldGeo[0]); bn = bldAt(uBld1, q, t, 0.035, uBldGeo[0]); }
    col = col * (1.0 - bf.a) + bf.rgb;
    col = col * (1.0 - bn.a) + bn.rgb;
  } else if (bldOn) {
    vec4 bf = building(q, b, t, 0.0);
    col = mix(col, bf.rgb, bf.a);
    vec4 bn = building(q, b, t, 1.0);
    col = mix(col, bn.rgb, bn.a);
  }
  // 主題色霓虹壓在樓群前面；天邊再鋪一層很寬的主題色輝光
  bool lightsOn = sceneryOn(SCN_LIGHTS);
  if (lightsOn) {
    col += (neonLights(q, b, t) + uLa * 0.12 * exp(-abs(q.y - HZ + 0.1) * 5.0)) * neonAmt;
    col += lampsSigns(q, b, t) * dayDim;
  }
  // 溼路面和倒影（路面關掉時車燈也沒有倒影）
  float road = sceneryOn(SCN_ROAD) ? smoothstep(ROAD - aa, ROAD + aa, q.y) : 0.0;
  if (uSnowNight > 0.5) {
    col = mix(col, snowGround(q, b, t), road * 0.92);
    if (road > 0.0 && lightsOn) {
      // 灯光在雪上摊成一小片柔光，不拉倒影：大幅模糊、只在雪面上加色；强度跟雪地光照一起调
      col += lampsSigns(vec2(q.x, 0.36), b + 0.05, t) * road * 0.5 * uSnowLight;
      col += neonLights(vec2(q.x, HZ - 0.12), b + 0.05, t) * road * 0.3 * neonAmt * uSnowLight;
    }
    // 雪人立在雪地上（路面关掉就不画）
    if (road > 0.0) {
      vec4 sm = snowman(q, b, t);
      col = col * (1.0 - sm.a) + sm.rgb;
    }
  } else {
    col = mix(col, uSky0 * 0.5, road * 0.85);
    // 倒影都乘 road，路面以上恰好是 0：直接跳过，画面不变，省掉屏上大半像素的两整套招牌、霓虹计算
    if (road > 0.0 && lightsOn) {
      vec2 qr = vec2(q.x, ROAD - (q.y - ROAD) * 0.55);
      col += lampsSigns(qr, b + 0.012, t) * road * 0.35;
      // 霓虹倒影：纵向压得更扁，所以在湿路面上拉成竖直的光柱（雨湖的倒影做法）
      vec2 qn = vec2(q.x, HZ - (q.y - ROAD) * 0.22);
      col += neonLights(qn, b + 0.008, t) * road * 0.45 * neonAmt;
    }
  }
  // 車燈：同向車道尾燈（紅），對向車道前燈（白），快速掠過拖出長影
  if (sceneryOn(SCN_CARS)) for (float lane = 0.0; lane < 2.0; lane++) {
    float sp = lane < 0.5 ? 0.55 : -1.1, ly = lane < 0.5 ? 0.76 : 0.83, ww = 0.9;
    float xc = q.x + t * sp, cc = floor(xc / ww);
    vec3 lc = (lane < 0.5 ? vec3(1.0, 0.18, 0.12) : vec3(1.0, 0.95, 0.85)) * mix(1.0, 0.6, uDay);
    // 车灯和它在路面上的倒影纵向都照不到这一行（倒影乘 road，路面以上本来就是 0）就跳过这条车道
    bool hd = abs(q.y - ly) < reach(0.004, b), rf = road > 0.0 && abs((q.y - ly) * 3.0 - 0.03) < reach(0.02, b * 2.0);
    if (!hd && !rf) continue;
    for (float k = -1.0; k <= 1.0; k++) {
      float n = cc + k + lane * 50.0;
      if (h1(n) > 0.6) continue;
      float cx = (cc + k + 0.2 + 0.6 * h1(n + 4.0)) * ww;
      float st = abs(sp) * 0.03 * uBus;
      if (hd) {
        c0 = glowPt(vec2(xc - cx + 0.035, q.y - ly), 0.004, b, st) + glowPt(vec2(xc - cx - 0.035, q.y - ly), 0.004, b, st);
        col += lc * c0 * 2.2;
      }
      if (rf) {
        // 雪地上是化开的柔光斑，不是湿路面被拉长的镜面灯影
        if (uSnowNight > 0.5) col += lc * glowPt(vec2(xc - cx, (q.y - ly) * 1.6 - 0.02), 0.022, b + 0.012, st) * road * 0.22 * uSnowLight;
        else col += lc * glowPt(vec2(xc - cx, (q.y - ly) * 3.0 - 0.03), 0.02, b * 2.0, st) * road * 0.3;
      }
    }
  }
  // 窗外的雨：相對車身的速度 = 往下落 + 往後（車往右開，窗外往左走），車越快越斜；停站時豎直落。
  // 雨絲只在聚光燈光柱裡畫（被照亮的那些）。設定裡可以讓它總是豎直落，或者不下（只剩光柱）
  float beam = spotBeam(q, b);
  if (!sceneryOn(SCN_RAIN)) return col + uLa * beam * dayDim;
  vec2 rd = normalize(vec2(sceneryOn(SCN_RAIN_SLANT) ? -WIND * uBus : 0.0, 1.0));
  vec2 r = vec2(dot(q, rd), dot(q, vec2(-rd.y, rd.x)));
  float colId = floor(r.y / 0.007), hr = h1(colId);
  float seg = fract(r.x * (1.5 + hr) - uTime * (2.5 + hr * 2.0) * (1.0 + 0.4 * uBus) + hr * 10.0);
  float line = smoothstep(0.0012 + b, 0.0, abs(fract(r.y / 0.007) - 0.5) * 0.007) * smoothstep(0.0, 0.1, seg) * smoothstep(0.3, 0.1, seg);
  // 聚光灯：光柱叠在最前面；光柱里的雨丝被照亮
  col += uLa * beam * dayDim + mix(uLa, vec3(1.0), 0.5) * line * beam * 1.6 * step(0.3, hr) * (1.0 - clamp(b * 40.0, 0.0, 1.0)) * dayDim;
  return col;
}
`;
