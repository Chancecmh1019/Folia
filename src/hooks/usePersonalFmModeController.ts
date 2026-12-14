import { useCallback, useMemo, useRef } from 'react';
import type React from 'react';
import { omni } from '../services/onlineMusic/omni';
import {
    getPersonalFmSelectionLabel,
    getPersonalFmStatusText,
    isSamePersonalFmSelection,
    normalizePersonalFmSelection,
    toPersonalFmRequestOptions,
    type PersonalFmSelection,
} from '../services/onlineMusic/fmModes';
import { usePersonalFmModeStore, selectActiveStation, selectFmRun, selectProviderPersonalFm } from '../stores/usePersonalFmModeStore';
import { usePersonalFmCatalog, usePersonalFmStationCatalog } from './usePersonalFmCatalog';
import { getPlaybackSourceRef } from '../utils/appPlaybackGuards';
import { useOnlineProviderAccountStore } from '../stores/useOnlineProviderAccountStore';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { wholeQueueWritesSoFar } from '../services/wholeQueueWrites';
import { queueStartsSoFar } from '../components/app/playback/start/queueStarts';
import { registerPersonalFmLanding } from '../components/app/playback/start/personalFmLanding';
import type { SongResult, StatusMessage } from '../types';
import { setStatusMessage as setStatusMsg } from '../stores/useStatusMessageStore';

// src/hooks/usePersonalFmModeController.ts
// Owns "apply a Personal FM mode": persist it, and when FM is on air jump straight to the first
// track of the new mode, the way the official client does — the mode change is meant to be heard.

type UsePersonalFmModeControllerParams = {
    isFmMode: boolean;
    currentSong: SongResult | null;
    playSong: (song: SongResult, queue?: SongResult[], isFmCall?: boolean) => void | Promise<void>;
    t: (key: string, fallback?: string) => string;
};

export function usePersonalFmModeController({
    isFmMode,
    currentSong,
    playSong,
    t,
}: UsePersonalFmModeControllerParams) {
    const activeProviderId = useOnlineProviderAccountStore(state => state.activeProviderId);
    const providerCatalog = usePersonalFmCatalog(activeProviderId);
    // The extra radio on air, if FM plays one: the picker then offers its modes and its choice, kept in memory only.
    const station = usePersonalFmModeStore(state => (isFmMode ? selectActiveStation(state, activeProviderId) : null));
    const stationCatalog = usePersonalFmStationCatalog(activeProviderId, station?.id ?? null);
    const catalog = station ? stationCatalog : providerCatalog;
    const providerSelection = usePersonalFmModeStore(state => selectProviderPersonalFm(state, activeProviderId));
    const personalFmSelection = station ? station.selection : providerSelection;
    const request = useRef(0);

    const isPersonalFmModeSupported = useMemo(() => {
        try {
            // A radio's catalogue is the provider's offer of modes for it, so it needs no capability flag.
            if (station) return Boolean(stationCatalog);
            return Boolean(catalog && omni.getProviderCapabilities(activeProviderId).personalFmModes);
        } catch (error) {
            void error;
            return false;
        }
    }, [activeProviderId, catalog, station, stationCatalog]);

    const setPersonalFmSelection = useCallback(async (selection: PersonalFmSelection) => {
        const mine = ++request.current;
        const run = selectFmRun(usePersonalFmModeStore.getState(), activeProviderId);
        const applied = normalizePersonalFmSelection(selection, catalog ?? undefined);
        const label = getPersonalFmSelectionLabel(applied, t, catalog);
        // A radio on air is named in its status lines, as in the picker's title; the Personal FM keeps its own words.
        const statusOf = (kind: 'applied' | 'empty' | 'failed'): string => (station
            ? getPersonalFmStatusText(kind, catalog)
            : kind === 'applied' ? t('personalFmMode.statusApplied', 'Personal FM switched to')
                : kind === 'empty' ? t('personalFmMode.statusEmpty', 'This Personal FM mode returned nothing')
                    : t('personalFmMode.statusFailed', 'Failed to switch the Personal FM mode'));
        // The same FM stream is still on air when the batch comes: nothing started a queue of its own or
        // replaced the queue whole meanwhile. The queue itself is not asked: the next song landing, an add
        // or a library refresh write it anew while the same stream plays on, and the switch is still meant.
        const queueStartsAtStart = queueStartsSoFar();
        const queueWritesAtStart = wholeQueueWritesSoFar();
        const stillCurrent = () => mine === request.current
            && useOnlineProviderAccountStore.getState().activeProviderId === activeProviderId
            && usePlaybackStore.getState().isFmMode
            && (selectActiveStation(usePersonalFmModeStore.getState(), activeProviderId)?.id ?? null) === (station?.id ?? null)
            && selectFmRun(usePersonalFmModeStore.getState(), activeProviderId) === run
            && queueStartsSoFar() === queueStartsAtStart
            && wholeQueueWritesSoFar() === queueWritesAtStart;

        const source = currentSong ? getPlaybackSourceRef(currentSong) : null;
        if (!isFmMode || !currentSong || source?.kind !== 'online' || source.providerId !== activeProviderId) {
            // Keep an explicit future preference without cutting off a non-FM queue.
            usePersonalFmModeStore.getState().setProviderSelection(activeProviderId, applied);
            setStatusMsg({ type: 'info', text: `${t('personalFmMode.statusPending', 'Personal FM mode')}: ${label}`, channel: 'fm-mode' });
            return;
        }

        if (isSamePersonalFmSelection(applied, personalFmSelection)) return;

        try {
            // Do not change the refill mode of the playing queue while this replacement is pending.
            const songs = await omni.getPersonalFm(toPersonalFmRequestOptions(applied, station?.id));
            if (!stillCurrent()) return;
            if (songs.length === 0) {
                setStatusMsg({ type: 'error', text: statusOf('empty'), channel: 'fm-mode' });
                return;
            }

            // The playback controller owns landing. If beforePlay cancels or another play wins,
            // this queue never applies its mode, for a named station or regular Personal FM.
            registerPersonalFmLanding(songs, () => {
                const state = usePersonalFmModeStore.getState();
                if (mine !== request.current
                    || useOnlineProviderAccountStore.getState().activeProviderId !== activeProviderId
                    || !usePlaybackStore.getState().isFmMode
                    || (selectActiveStation(state, activeProviderId)?.id ?? null) !== (station?.id ?? null)
                    || selectFmRun(state, activeProviderId) !== run) return;
                if (station) state.setStationSelection(activeProviderId, applied);
                else state.setProviderSelection(activeProviderId, applied);
                setStatusMsg({ type: 'info', text: `${statusOf('applied')} ${label}`, channel: 'fm-mode' });
            });
            await playSong(songs[0], songs, true);
        } catch (error) {
            if (!stillCurrent()) return;
            console.error('[PersonalFm] Failed to refresh queue for mode', error);
            setStatusMsg({ type: 'error', text: statusOf('failed'), channel: 'fm-mode' });
        }
    }, [activeProviderId, catalog, currentSong, isFmMode, personalFmSelection, playSong, station, t]);

    const personalFmSelectionLabel = useMemo(
        () => getPersonalFmSelectionLabel(personalFmSelection, t, catalog),
        [catalog, personalFmSelection, t],
    );

    return { personalFmSelection, personalFmSelectionLabel, isPersonalFmModeSupported, setPersonalFmSelection, personalFmStation: station?.id ?? null };
}
