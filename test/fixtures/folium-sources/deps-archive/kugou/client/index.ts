import type { FoliumClientApi } from '@folia/folium';
// test/fixtures/folium-sources/deps-archive/kugou/client/index.ts
// 依賴歸檔樣例的 client 入口：建置要求音源模組有 client，樣例只驗 main 一側從歸檔載入上游庫，這裡不註冊音源。

/** client 入口：只記一行。 */
export default function activate(folium: FoliumClientApi): void {
    folium.log.info('deps archive sample: nothing to register');
}
