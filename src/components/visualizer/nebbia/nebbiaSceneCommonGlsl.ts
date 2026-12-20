// src/components/visualizer/nebbia/nebbiaSceneCommonGlsl.ts
// 窗外兩套場景（雨夜街景 nebbiaSceneGlsl.ts、水族箱 nebbiaAquaGlsl.ts）共用的 GLSL：雜湊和值噪聲、主題燈光色、
// 高斯光點和軟邊矩形、燈照多遠，幾個常量，和窗外開關的位（uScenery）。從街景裡拆出，街景拼起來的原始碼和拆之前逐字相同。
export const NEBBIA_SCENE_COMMON_GLSL = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// 格子編號 → 0..1 的偽隨機數（Dave Hoskins 的 hash11）。原來用 fract(sin(n) × 43758)，sin 的精度各家驅動不一樣、
// 編號隨行駛越來越大時平臺間會對不上；純算術的分佈一樣（均勻、相鄰編號不相關），只是每格具體的值換了
float h1(float n) { n = fract(n * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 pick(float h) { return h < 0.34 ? uLa : (h < 0.67 ? uLb : uLc); }
// 高斯光點：r 光點半徑，b 模糊半徑，streak 橫向拖影半長；模糊越大越暗、越散
float glowPt(vec2 d, float r, float b, float streak) {
  d.x = sign(d.x) * max(abs(d.x) - streak, 0.0);
  float s2 = r * r + b * b;
  return (r * r / s2) * exp(-dot(d, d) / s2 * 1.6);
}
// 軟邊矩形：size 半寬高，soft 模糊半徑
float softBox(vec2 d, vec2 size, float soft) {
  vec2 q = abs(d) - size;
  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float k = min(size.x, size.y);
  return (1.0 - smoothstep(-soft * 0.5, soft, sd)) * k / (k + soft * 0.6);
}
// 半徑 r、模糊 b 的 glowPt 縱向照得到多遠：再遠指數項 < 1e-6，乘上最大的倍數（霓虹 2.8 × uNeon 2）也遠不到 8 位輸出的一級。
// 下面各組燈縱向照不到當前這一行就整組跳過，畫面不變
float reach(float r, float b) { return 3.0 * sqrt(r * r + b * b); }
const float HZ = 0.6, ROAD = 0.7;
const float WIND = 0.6;   // 車速 1 時，雨相對車身每往下 1 就往後 0.6（和 JS 裡的 WIND_DRIFT 對應）
const vec3 SODIUM = vec3(1.0, 0.68, 0.32);
// uScenery 的位：窗外畫哪幾樣（設定裡的開關，nebbiaFrameUniforms.ts）。聚光燈不佔位，關掉時 uSpotI 為 0
const int SCN_BUILDINGS = 1, SCN_LIGHTS = 2, SCN_CARS = 4, SCN_ROAD = 8, SCN_RAIN = 16, SCN_RAIN_SLANT = 32;
bool sceneryOn(int bit) { return (uScenery & bit) != 0; }
`;
