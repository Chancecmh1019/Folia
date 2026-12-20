import React, { type ReactNode } from 'react';
import BravaisSeamBlurb from './BravaisSeamBlurb';
import './bravaisAbout.css';

// src/library/suites/bravais/BravaisSeamAbout.tsx
// 完整資訊條裡「關於」這一節（設計稿 §10.2「描述」、§10.4）：像書勒口上的作者簡介，沒有小節標題，層次靠內容本身——
// 可選的署名（歌手頁：頭像 + 名字 + 別名）一組，一段舒展的正文（BravaisSeamBlurb：4 行截斷，點開 / 收起），
// 最後一行不搶眼的附註（歌手頁：「N 首歌 · M 張專輯」）。歌手頁與集合頁共用這一套，只是署名與附註不同。
// 沒有正文也沒有署名時由呼叫方不渲染這一節（不佔位）。

export type BravaisSeamAboutProps = {
    /** 署名一行（歌手頁的頭像與名字）；集合頁沒有。 */
    byline?: ReactNode;
    /** 正文；沒有就只剩署名與附註。 */
    text?: string;
    /** 正文那一塊掛的 data-* 屬性（用例按它找），值是 expanded / collapsed。 */
    textAttribute: `data-${string}`;
    /** 正文下面的附註（統計），一行。 */
    note?: string;
    noteAttribute?: `data-${string}`;
} & { [attribute: `data-${string}`]: string | boolean | undefined };

const BravaisSeamAbout: React.FC<BravaisSeamAboutProps> = ({ byline, text, textAttribute, note, noteAttribute, ...rest }) => (
    <section className="bravais-seam-about" {...rest}>
        {byline}
        {text && <BravaisSeamBlurb text={text} className="bravais-seam-about-text" dataAttribute={textAttribute} />}
        {note && <p className="bravais-seam-about-note" {...(noteAttribute ? { [noteAttribute]: true } : {})}>{note}</p>}
    </section>
);

export default BravaisSeamAbout;
