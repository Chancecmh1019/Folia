import React from 'react';
import { Disc } from 'lucide-react';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import type { BravaisSeamArtist as BravaisSeamArtistModel } from './bravaisSeamModels';
import BravaisSeamAbout from './BravaisSeamAbout';
import './bravaisArtist.css';

// src/library/suites/bravais/BravaisSeamArtist.tsx
// 完整資訊條裡歌手頁的「關於藝術家」（設計稿 §10.4「縫承載 ArtistGridView 的資訊」）：像書勒口上的作者簡介——
// 不加小節標題，頭像與名字（下面一行別名）作為署名，簡介是正文（截斷 + 展開 / 收起，與集合頁的描述共用 BravaisSeamAbout），
// 統計（「N 首歌 · M 張專輯」）是最後一行附註；後設資料行與它相同時縫不再重複顯示（BravaisSeamContent）。文案都由 surface 翻譯好。

const AVATAR_PX = 40;

const BravaisSeamArtist: React.FC<{ artist: BravaisSeamArtistModel }> = ({ artist }) => {
    const byline = (
        <div className="bravais-seam-artist-head">
            <span className="bravais-seam-artist-avatar" style={{ width: AVATAR_PX, height: AVATAR_PX }}>
                {artist.coverUrl ? (
                    <img src={getSizedCoverUrl(artist.coverUrl, 128)} alt={artist.name} draggable={false} decoding="async" />
                ) : (
                    <Disc aria-hidden />
                )}
            </span>
            <span className="bravais-seam-artist-facts">
                <span className="bravais-seam-artist-name" data-bravais-artist-name>{artist.name}</span>
                {artist.aliases && <span className="bravais-seam-artist-aliases" data-bravais-artist-aliases>{artist.aliases}</span>}
            </span>
        </div>
    );
    return (
        <BravaisSeamAbout
            data-bravais-seam-artist
            byline={byline}
            text={artist.description}
            textAttribute="data-bravais-artist-bio"
            note={artist.stats}
            noteAttribute="data-bravais-artist-stats"
        />
    );
};

export default BravaisSeamArtist;
