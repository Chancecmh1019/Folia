// src/components/visualizer/nebbia/nebbiaSpotGlsl.ts
// 打向正在寫的字的兩盞聚光燈的光柱（GLSL，scene() 最後疊上去），從 nebbiaSceneGlsl.ts 拆出。
export const NEBBIA_SPOT_GLSL = /* glsl */ `
// 聚光燈光柱：從樓底的光源射向玻璃上的光斑，越近越寬越亮；b 是模糊半徑（霧後面看光柱更散）
float beamFrom(vec2 src, vec2 q, float b) {
  vec2 d = uSpotTgt - src;
  float L = length(d);
  if (uSpotI <= 0.0 || L < 1e-3) return 0.0;
  d /= L;
  vec2 rel = q - src;
  float along = dot(rel, d);
  // 到「光源—光斑」這條線段的距離，不是到無限長中軸線的：末端是以光斑為圓心的圓頭。
  // 原來按中軸線算、再沿光柱方向平切，末端是一道和光柱一樣寬的平口；兩盞燈從不同角度打到同一處，
  // 兩個平口的角露在光斑兩側，看著像個 X
  float perp = length(rel - d * clamp(along, 0.0, L));
  float k = clamp(along / L, 0.0, 1.0);
  float w = mix(0.004, uSpotR * 0.9, k) + b;
  float body = exp(-perp * perp / (w * w)) * smoothstep(-0.01, 0.04, along) * (0.25 + 0.75 * k * k);
  // 光源本身：樓底一顆很亮的燈
  float lamp = exp(-dot(rel, rel) / (0.00004 + b * b * 0.25)) * 2.5 / (1.0 + b * 50.0);
  return (body * 0.7 + lamp) * uSpotI;
}
// 左右兩盞，光源左右對稱，打到同一個字上
float spotBeam(vec2 q, float b) { return beamFrom(uSpotSrc, q, b) + beamFrom(uSpotSrc2, q, b); }
`;
