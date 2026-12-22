import type { Line } from '../../../src/types';

// dev/probes/icu-folia/songs.ts
// Whole Chinese songs for comparing the old default split (Intl.Segmenter) with icu-folia.
//
// 《送別》 is Li Shutong's 1915 lyric (public domain), a real song from start to end. 《晚風信》 was
// written for this probe in the style of a modern pop lyric, so it carries what 《送別》's classical
// diction does not: particles (的/了/著/地/嗎), reduplication, idioms, a 的話 clause, interjections and
// vocables. Neither is quoted from a copyrighted song.

export interface ProbeSong {
    id: string;
    title: string;
    /** Sections of lines; a gap is left between sections, as between verses of a real song. */
    sections: string[][];
}

export const SONGS: ProbeSong[] = [
    {
        id: 'songbie',
        title: '送別（李叔同）',
        sections: [
            ['長亭外', '古道邊', '芳草碧連天', '晚風拂柳笛聲殘', '夕陽山外山'],
            ['天之涯', '地之角', '知交半零落', '一壺濁酒盡餘歡', '今宵別夢寒'],
            ['長亭外', '古道邊', '芳草碧連天', '問君此去幾時來', '來時莫徘徊'],
        ],
    },
    {
        id: 'wanfeng',
        title: '晚風信',
        sections: [
            ['街角的路燈又亮起來了', '我把今天的心事折進口袋', '您說過的話還留在耳邊', '像一場下不完的小雨'],
            ['我們慢慢地走過那條長長的街', '風輕輕地吹亂了您的頭髮', '那年我們十七歲', '以為時間會一直這樣停著'],
            ['啊 晚風啊', '請替我把思念帶給遠方的您', '如果可以的話', '我想再陪您看一次海', '千言萬語都說不出口', '只剩下一句我想您'],
            ['後來終於在人山人海里明白', '有些人一旦走散了就不會再回來', '城市的燈火一盞一盞地熄滅', '我還站在原地等著'],
            ['啊 晚風啊', '請替我把思念帶給遠方的您', '如果可以的話', '我想再陪您看一次海', '千言萬語都說不出口', '只剩下一句我想您'],
            ['啦啦啦 啦啦啦', '晚安 我的少年'],
        ],
    },
];

const INTRO_SECONDS = 4;
const SECTION_GAP_SECONDS = 3;
const LINE_GAP_SECONDS = 0.3;

/** Karaoke-style timing: one parser word per character, the line's length setting its duration. */
export const buildSongLines = (song: ProbeSong): Line[] => {
    const lines: Line[] = [];
    let time = INTRO_SECONDS;
    song.sections.forEach((section, sectionIndex) => {
        section.forEach(fullText => {
            const chars = Array.from(fullText);
            const duration = 1 + chars.length * 0.26;
            const step = duration / chars.length;
            lines.push({
                id: `line-${lines.length}`,
                startTime: time,
                endTime: time + duration,
                fullText,
                words: chars.map((text, offset) => ({
                    text,
                    startTime: time + offset * step,
                    endTime: text.trim() ? time + (offset + 1) * step : time + offset * step,
                })),
                isChorus: song.id === 'wanfeng' && (sectionIndex === 2 || sectionIndex === 4),
            });
            time += duration + LINE_GAP_SECONDS;
        });
        time += SECTION_GAP_SECONDS;
    });
    return lines;
};
