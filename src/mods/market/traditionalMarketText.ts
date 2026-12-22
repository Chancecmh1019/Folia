import { Converter } from 'opencc-js/cn2t';
import type { ReadmeBlock, ReadmeInline } from './readmeMarkdown';

const toTaiwan = Converter({ from: 'cn', to: 'twp' });
const han = /\p{Script=Han}/u;
const chineseRuns = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]+/gu;
const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const literal = /(https?:\/\/[^\s<>"「」『』]+|`[^`]*`)/giu;

/** View-only: leave the original entry, identifiers, and code untouched. */
export function traditionalMarketText(text: string): string {
    if (!han.test(text)) return text;
    return text.split(literal).map((part, index) => index % 2 ? part : part.replace(
        chineseRuns, (run) => kana.test(run) ? run : toTaiwan(run).replaceAll('許可權', '權限').replaceAll('你', '您'),
    )).join('');
}

export const localizeMarketText = (text: string, language: string): string =>
    /^zh(?:-|_|$)/i.test(language) ? traditionalMarketText(text) : text;

/** The remote market schema uses zh-CN; both list and detail must display the same text. */
export const resolveMarketCategoryLabel = (label: { 'zh-CN': string; en: string }, language: string): string =>
    /^zh(?:-|_|$)/i.test(language) ? traditionalMarketText(label['zh-CN']) : label.en;

const localizeInline = (node: ReadmeInline): ReadmeInline => {
    switch (node.type) {
        case 'text': return { ...node, text: traditionalMarketText(node.text) };
        case 'image': return { ...node, alt: traditionalMarketText(node.alt) };
        case 'link': case 'strong': case 'em':
            return { ...node, children: node.children.map(localizeInline) };
        default: return node;
    }
};

export const traditionalMarketReadme = (blocks: ReadmeBlock[]): ReadmeBlock[] =>
    blocks.map((block) => {
        switch (block.type) {
            case 'heading': case 'paragraph': case 'quote':
                return { ...block, children: block.children.map(localizeInline) };
            case 'list': return { ...block, items: block.items.map((item) => item.map(localizeInline)) };
            default: return block;
        }
    });
