// Copyright (c) 2026 chthollyphile
// src/components/visualizer/pixiFilterVertex.ts
// Pixi 8 自定義 Filter 共用的頂點著色器：把單位方塊鋪到 filter 的輸出區域上，並按輸入紋理尺寸換算 vTextureCoord。
// 各模式的 filter 只寫自己的片元著色器，頂點階段統一用這一份。

export const PIXI_FILTER_VERTEX = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void) {
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    gl_Position = vec4(position, 0.0, 1.0);
    vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}
`;
