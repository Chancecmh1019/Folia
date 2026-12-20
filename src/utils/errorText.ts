// src/utils/errorText.ts
// 宿主裡拆錯誤文字的入口（docs/repository-layout.md「日誌」一節說的那個）。實現在 packages/folium-source-kit/src/errorText.ts：
// 音源模組（sources/<id>/）不能 import src/，要和宿主用同一套，所以放進了 kit，這裡原樣轉出。
export { codeText, errorFields, errorMessage } from '@folia/folium-source-kit';
