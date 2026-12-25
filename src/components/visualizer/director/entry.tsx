import { BEAT_EFFECT_IDS } from '../../../services/beatFx/beatEffects';
import React from 'react';
import { defineVisualizer } from '../definition';

const Director = React.lazy(() => import('./Director'));

export default defineVisualizer({
    mode: 'director',
    order: 140,
    labelKey: 'ui.visualizerDirector',
    labelFallback: 'Director',
    previewSeed: 'director',
    previewStartOffset: 0,
    glyph: <><circle cx="12" cy="12" r="4" /><ellipse cx="12" cy="12" rx="11" ry="6" transform="rotate(-35 12 12)" /></>,
    command: {
        title: 'Visualizer: Director',
        description: 'Switch to the Director visualizer',
        keywords: ['director', 'orbit', 'bilingual', '雙語', '導演'],
    },
    seeksOnLineClick: true,
    background: false,
    beatEffects: [{
        id: BEAT_EFFECT_IDS.directorCuts,
        nameKey: 'options.beatEffect_directorCuts',
        descKey: 'options.beatEffect_directorCutsDesc',
        source: 'beats',
    }],
    render: props => <Director {...props} />,
});
