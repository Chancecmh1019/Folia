// src/components/visualizer/nebbia/nebbiaFireGlsl.ts
// 冰的火彩（色散），nebbiaSnowGl.ts 畫雪花和結了冰的水珠的冰芯（也排成雪花例項）時用：不按時間隨機閃，只在固定的幾何關係下出現——
// 冰面的斜面方向和身後亮光照過來的方向（霧光暈層亮度的梯度）的夾角，落在這塊冰面自己固定的折射角附近時，
// 這一小段角度按色散從紅到紫分開。光不動、冰不動，顏色就不變；窗外的燈移過去，彩色才沿著冰稜掃過。

export const NEBBIA_FIRE_GLSL = /* glsl */ `
// glow：霧的光暈層；fu：螢幕 uv（y 向上）；n：冰面斜面（螢幕方向，y 向上）；seed：這塊冰面的隨機數（定它的折射角）
vec3 fixedFire(sampler2D glow, vec2 fu, vec2 n, float seed) {
  const vec3 W = vec3(0.3, 0.59, 0.11);
  vec2 e = vec2(0.025, 0.0);
  vec2 lg = vec2(dot(textureLod(glow, fu + e.xy, 0.0).rgb - textureLod(glow, fu - e.xy, 0.0).rgb, W),
                 dot(textureLod(glow, fu + e.yx, 0.0).rgb - textureLod(glow, fu - e.yx, 0.0).rgb, W));
  float ll = length(lg), nl = length(n);
  if (ll < 1e-4 || nl < 1e-4) return vec3(0.0);
  float x = (dot(n / nl, lg / ll) - mix(0.6, 0.95, seed)) / 0.05;
  if (abs(x) >= 1.0) return vec3(0.0);
  float h = (x * 0.5 + 0.5) * 0.75;
  vec3 spec = clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return spec * (1.0 - x * x) * smoothstep(0.002, 0.03, ll);
}
`;
