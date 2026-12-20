import React from 'react';
import { Play, Shuffle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BravaisSeamModel } from './bravaisLayer';

// src/library/suites/bravais/BravaisSeamPlayScope.tsx
// 縫、列表面板與海報上的「播放全部」。集合給了隨機播放（core 的 shuffle-scope）時按鈕切成兩半：
// 左邊照常從頭播放當前範圍，右邊一格隨機播放（當前範圍打亂後成為佇列）；沒給時還是原來的一顆按鈕。

type BravaisSeamPlayScopeProps = {
    seam: Pick<BravaisSeamModel, 'onPlayScope' | 'onShuffleScope' | 'scopeLabels'>;
    /** 這一處按鈕的樣式類（縫裡是 bravais-chrome-button，海報上是 bravais-poster-button）。 */
    buttonClassName: string;
};

const BravaisSeamPlayScope: React.FC<BravaisSeamPlayScopeProps> = ({ seam, buttonClassName }) => {
    const { t } = useTranslation();
    if (!seam.onPlayScope) return null;
    const split = Boolean(seam.onShuffleScope);
    const play = (
        <button type="button" className={`${buttonClassName} is-primary${split ? ' is-split-main' : ''}`} data-bravais-seam-action="play-scope"
            onClick={seam.onPlayScope}>
            <Play aria-hidden />{seam.scopeLabels?.play ?? t('libraryBravais.playAll')}
        </button>
    );
    if (!split) return play;
    const shuffleLabel = t('playlist.shufflePlay');
    return (
        <span className="bravais-split-button" role="group" aria-label={seam.scopeLabels?.play ?? t('libraryBravais.playAll')}>
            {play}
            <button type="button" className={`${buttonClassName} is-primary is-split-side`} data-bravais-seam-action="shuffle-scope"
                onClick={seam.onShuffleScope} aria-label={shuffleLabel} title={shuffleLabel}>
                <Shuffle aria-hidden />
            </button>
        </span>
    );
};

export default BravaisSeamPlayScope;
