// src/components/login/loginMethodIcons.ts
// 登入方式的圖示。平臺只宣告圖示的名字（LoginMethod.iconKey），這裡按名字到 src/assets/providers/
// 裡取同名的 .svg；沒有這個檔案就沒有圖示。加一種登入方式的圖示只要往那個資料夾放一個檔案（原來的幾個隨平臺遷進了
// 音源模組的 core，現在這裡沒有檔案）。
// Folium 2.0 的音源模組給的是圖片的地址（模組目錄裡的圖片，folia-mod://；或 https、data: 地址），原樣用。

const ICONS = import.meta.glob<string>('../../assets/providers/*.svg', { eager: true, query: '?url', import: 'default' });

const PICTURE_URL = /^(?:folia-mod:\/\/|https:\/\/|data:image\/)/;

export const loginMethodIcon = (iconKey: string): string => (
    PICTURE_URL.test(iconKey) ? iconKey : ICONS[`../../assets/providers/${iconKey}.svg`] ?? ''
);
