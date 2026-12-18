import type { CoverPalette } from './coverPaletteAnalysis';

// src/utils/builtinTheme/themeDescriptionTable.ts
// Atmosphere one-liners for built-in themes, bucketed by color family and light/dark. Style and
// length follow the AI theme contract's description rule (first-person, 15-30 Chinese chars) so a
// generated theme reads the same as an AI one inside Theme Park.

type DescriptionFamily = 'warm' | 'gold' | 'green' | 'blue' | 'purple' | 'neutral';

const NEUTRAL_SATURATION_CEILING = 0.12;

const LIGHT_DESCRIPTIONS: Record<DescriptionFamily, string[]> = {
    warm: [
        '陽光落在窗臺上，我忽然想起了那年的夏天。',
        '橘子汽水的味道，一整個下午都沒有散去。',
        '我把心事曬在陽臺，風一吹就全都跑掉了。',
        '熱氣騰騰的黃昏裡，我們誰也沒有先開口。',
        '像是握著一顆剛出爐的糖，燙手卻捨不得放。',
    ],
    gold: [
        '麥田的風從耳邊掠過，我又想起那條回家的路。',
        '午後的光把一切都鍍成蜜色，時間慢得像糖。',
        '我把耳機塞進耳朵，整個世界忽然溫柔起來。',
        '陽光穿過樹葉的縫隙，落成一地細碎的金子。',
        '騎車經過那條巷子時，風裡全是稻草的味道。',
    ],
    green: [
        '雨後的青草味鑽進鼻腔，我忽然想去很遠的地方。',
        '推開窗，整個春天都湧了進來，我卻說不出話。',
        '陽光落在葉脈上，我數著它們發呆了一下午。',
        '山間的風很輕，把我心裡的褶皺也撫平了。',
        '我躺在草地上，聽見這個世界安靜地生長。',
    ],
    blue: [
        '海風吹過晾曬的白襯衫，那年夏天還沒有結束。',
        '推開窗是一整片藍，我忽然不想去任何地方了。',
        '天空藍得不像話，我把心事都寄給了雲。',
        '清晨的水汽還沒散，整座城市都是淺藍色的。',
        '我沿著河堤走了很久，風一直安靜地陪著我。',
    ],
    purple: [
        '薰衣草的味道很淡，像一段快要忘掉的心事。',
        '黃昏把雲染成淡紫，我站在原地看了很久。',
        '夢醒之後天光微紫，我還留在昨夜的情節裡。',
        '紫丁香開了滿樹，我卻只想起一個人的名字。',
        '我把那封信折成四折，藏進了春天的口袋裡。',
    ],
    neutral: [
        '灰白的天空下，我把耳機音量調到了最大。',
        '霧還沒散，整座城市都像一張過曝的舊照片。',
        '我在空蕩的房間裡坐著，陽光淡得幾乎沒有。',
        '所有顏色都退去了，只剩下我和這段旋律。',
        '冬天的早晨很安靜，我聽見自己呼吸的聲音。',
    ],
};

const DARK_DESCRIPTIONS: Record<DescriptionFamily, string[]> = {
    warm: [
        '餘溫還留在指尖，夜色已經漫過了整條街。',
        '爐火熄了，我仍坐在原地想那句沒說完的話。',
        '深夜的紅燈一閃一閃，像誰沒能說出口的愛。',
        '我在暗處點了一支菸，把心事燒成了灰燼。',
        '熱烈過後的沉默裡，我聽見自己的心跳。',
    ],
    gold: [
        '路燈把影子拉得很長，我一個人慢慢走回去。',
        '夜裡的燈火像散落的碎金，我數著它們入睡。',
        '我在黑暗裡回憶那個金色的下午，久久不願醒。',
        '秋夜的風有點涼，可我還是不想早點回家。',
        '屋裡只剩一盞暖燈，照著我還沒寫完的信。',
    ],
    green: [
        '深林的夜沒有星星，只有風穿過樹梢的聲音。',
        '我在暗綠色的夜裡走著，像走進了一場舊夢。',
        '夜露沾溼了褲腳，我還捨不得離開這片安靜。',
        '整座山都睡著了，只有我的心事還醒著。',
        '苔蘚在黑暗裡悄悄蔓延，像我沒說出口的思念。',
    ],
    blue: [
        '深夜的海把所有聲音都吞掉了，只剩下呼吸。',
        '我在藍色的黑暗裡漂著，誰也找不到我。',
        '窗外下著雨，我把整個夜晚都聽成了潮聲。',
        '星星沉在海底，我在岸上等一句晚安。',
        '午夜的車窗外一片深藍，我不想到站。',
    ],
    purple: [
        '暮色一寸寸沉下去，我的心事也跟著沉了。',
        '紫色的夜裡我做了一個夢，夢裡全是舊時光。',
        '霓虹把夜色染成曖昧的紫，我不敢多看一眼。',
        '我在深夜反覆播放這首歌，像反覆回到了過去。',
        '月光穿過窗簾的縫，把我的孤獨照得很輕。',
    ],
    neutral: [
        '黑白的夜裡，我把所有心事都調成了靜音。',
        '墨色漫過窗臺，我在這片安靜裡慢慢沉下去。',
        '我關掉了所有的燈，只留這首歌陪著我。',
        '深夜的房間沒有顏色，只有旋律在輕輕發亮。',
        '世界安靜得像一場默片，而我是唯一的觀眾。',
    ],
};

const resolveDescriptionFamily = ({ baseHue, baseSaturation }: CoverPalette): DescriptionFamily => {
    if (baseSaturation < NEUTRAL_SATURATION_CEILING) return 'neutral';
    if (baseHue < 45 || baseHue >= 330) return 'warm';
    if (baseHue < 105) return 'gold';
    if (baseHue < 165) return 'green';
    if (baseHue < 255) return 'blue';
    return 'purple';
};

const pickFrom = (items: readonly string[], random: () => number) => (
    items[Math.min(items.length - 1, Math.floor(random() * items.length))]
);

// Both sides draw from the same color family so the pair reads as one theme seen day and night.
export const pickBuiltinThemeDescriptions = (
    palette: CoverPalette,
    random: () => number,
): { light: string; dark: string; } => {
    const family = resolveDescriptionFamily(palette);

    return {
        light: pickFrom(LIGHT_DESCRIPTIONS[family], random),
        dark: pickFrom(DARK_DESCRIPTIONS[family], random),
    };
};
