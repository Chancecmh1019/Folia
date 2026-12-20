import React from 'react';
import { useTranslation } from 'react-i18next';
import { Group, Reveal, Row, Segmented, Toggle, type SettingsGroupDef } from '../../modal/settings/kit';
import { useChosenScene } from '../registry';
import { useSoundTracingStore, type SoundTracingOutput } from './useSoundTracingStore';

// src/components/scenes/settings/SoundTracingGroup.tsx
// 場景視窗「聲線追蹤」標籤裡的一組（標籤就是它的標題）：總開關，開著時下面是耳機/音箱。所有場景共用；
// 沒選場景或選的場景不放音樂（清單 sound.music 不是 'speakers'）時開關不能點。

const OUTPUTS: readonly SoundTracingOutput[] = ['headphones', 'speakers'];

const SOUND: SettingsGroupDef = { id: 'soundTracing', titleKey: 'ui.soundTracing' };

const SoundTracingGroup: React.FC = () => {
    const { t } = useTranslation();
    const supported = useChosenScene()?.manifest.sound?.music === 'speakers';
    const enabled = useSoundTracingStore(state => state.enabled);
    const output = useSoundTracingStore(state => state.output);
    const setEnabled = useSoundTracingStore(state => state.setEnabled);
    const setOutput = useSoundTracingStore(state => state.setOutput);
    const on = supported && enabled;

    return (
        <Group def={SOUND} bare>
            <Row desktopOnly label={t('ui.soundTracing')} hint={supported ? undefined : t('ui.soundTracingUnsupported')} disabled={!supported}>
                <Toggle checked={on} onChange={setEnabled} disabled={!supported} />
            </Row>
            <Reveal when={on}>
                <Row sub label={t('ui.soundTracingOutput')}>
                    <Segmented value={output} options={OUTPUTS.map(value => ({ value, label: t(`ui.soundTracingOutput_${value}`) }))} onChange={setOutput} />
                </Row>
            </Reveal>
        </Group>
    );
};

export default SoundTracingGroup;
