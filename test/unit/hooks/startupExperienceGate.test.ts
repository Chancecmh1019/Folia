import { describe, expect, it } from 'vitest';
import { resolveStartupExperienceStep } from '../../../src/hooks/useStartupExperienceGate';

// test/unit/hooks/startupExperienceGate.test.ts

const readyState = {
    isCurrentRelease: true,
    hasSeenPonder: false,
    hasFinishedThisRelease: false,
    hasSeenReleaseNotes: false,
    isReleaseNotesOpen: false,
    hasChosenPlaybackEntryView: false,
    needsLibrarySuitePrompt: false,
    needsSourcesPrompt: false,
    isPlaybackEntryViewPromptOpen: false,
    isPonderOnboardingOpen: false,
    needsLocalFolderAccessPrompt: false,
    isLocalFolderAccessPromptOpen: false,
    isLocalFolderAccessPending: false,
    needsQishuiRetiredPrompt: false,
    isQishuiRetiredPromptOpen: false,
    needsExternalSourcesPrompt: false,
    isExternalSourcesPromptOpen: false,
};

describe('startup experience gate', () => {
    it('orders release notes, playback entry choice, then Ponder onboarding', () => {
        expect(resolveStartupExperienceStep(readyState)).toBe('release-notes');

        expect(resolveStartupExperienceStep({
            ...readyState,
            hasSeenReleaseNotes: true,
        })).toBe('playback-entry-view');

        expect(resolveStartupExperienceStep({
            ...readyState,
            hasSeenReleaseNotes: true,
            hasChosenPlaybackEntryView: true,
        })).toBe('ponder');
    });

    it('waits for each blocking surface to close before advancing', () => {
        expect(resolveStartupExperienceStep({
            ...readyState,
            isReleaseNotesOpen: true,
        })).toBeNull();

        expect(resolveStartupExperienceStep({
            ...readyState,
            hasSeenReleaseNotes: true,
            hasChosenPlaybackEntryView: true,
            isPlaybackEntryViewPromptOpen: true,
        })).toBeNull();
    });

    it('does nothing once the sequence has finished for this release', () => {
        expect(resolveStartupExperienceStep({
            ...readyState,
            hasSeenPonder: true,
            hasFinishedThisRelease: true,
        })).toBeNull();
    });

    it('shows Ponder only once per install, while each release still gets its notes', () => {
        const upgraded = { ...readyState, hasChosenPlaybackEntryView: true, hasSeenPonder: true };
        expect(resolveStartupExperienceStep(upgraded)).toBe('release-notes');
        expect(resolveStartupExperienceStep({ ...upgraded, hasSeenReleaseNotes: true })).toBeNull();
    });

    it('stays quiet on builds without release notes', () => {
        expect(resolveStartupExperienceStep({ ...readyState, isCurrentRelease: false })).toBeNull();
    });

    // 2026-10-10：「資料庫介面」那一頁每個安裝都問一次，不看版本（發版說明的版本號每版都變，不能拿來門控它）。
    it('asks for the library interface once on every install, whatever the release', () => {
        const owed = { ...readyState, needsLibrarySuitePrompt: true };
        // 發版說明照舊排在前面。
        expect(resolveStartupExperienceStep(owed)).toBe('release-notes');
        expect(resolveStartupExperienceStep({ ...owed, hasSeenReleaseNotes: true })).toBe('playback-entry-view');
        // 答過舊版單頁提問、這一版的流程也走完了的老安裝：仍然問一次。
        const answered = { ...owed, hasSeenReleaseNotes: true, hasChosenPlaybackEntryView: true, hasSeenPonder: true, hasFinishedThisRelease: true };
        expect(resolveStartupExperienceStep(answered)).toBe('playback-entry-view');
        // 不是自動彈發版說明的那一版也問。
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false, hasChosenPlaybackEntryView: true })).toBe('playback-entry-view');
        // 問過就不再問；開著時等它關。
        expect(resolveStartupExperienceStep({ ...answered, needsLibrarySuitePrompt: false })).toBeNull();
        expect(resolveStartupExperienceStep({ ...answered, isPlaybackEntryViewPromptOpen: true })).toBeNull();
    });

    // Folium 2.0 S8：全新安裝欠「您用哪些平臺聽歌」那一頁，不看版本；答過（主程序記成 done）就不欠了。
    it('opens the prompt for a fresh profile that owes the sources page, whatever the release', () => {
        const owed = { ...readyState, needsSourcesPrompt: true };
        expect(resolveStartupExperienceStep(owed)).toBe('release-notes');
        expect(resolveStartupExperienceStep({ ...owed, hasSeenReleaseNotes: true })).toBe('playback-entry-view');
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false, hasChosenPlaybackEntryView: true })).toBe('playback-entry-view');
        const answered = { ...owed, hasSeenReleaseNotes: true, hasChosenPlaybackEntryView: true, hasSeenPonder: true, hasFinishedThisRelease: true };
        expect(resolveStartupExperienceStep(answered)).toBe('playback-entry-view');
        expect(resolveStartupExperienceStep({ ...answered, isPlaybackEntryViewPromptOpen: true })).toBeNull();
        expect(resolveStartupExperienceStep({ ...answered, needsSourcesPrompt: false })).toBeNull();
    });
    it('ends with the local folder access page, after everything else and outside the release', () => {
        const owed = { ...readyState, needsLocalFolderAccessPrompt: true };
        expect(resolveStartupExperienceStep(owed)).toBe('release-notes');
        expect(resolveStartupExperienceStep({ ...owed, hasSeenReleaseNotes: true, hasChosenPlaybackEntryView: true })).toBe('ponder');
        expect(resolveStartupExperienceStep({
            ...owed, hasSeenReleaseNotes: true, hasChosenPlaybackEntryView: true, hasSeenPonder: true,
        })).toBe('local-folder-access');
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false })).toBe('local-folder-access');
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false, isPonderOnboardingOpen: true })).toBeNull();
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false, isLocalFolderAccessPromptOpen: true })).toBeNull();
    });
    it('shows the Qishui removal notice last, after the local folder page and outside the release', () => {
        const owed = { ...readyState, needsQishuiRetiredPrompt: true };
        expect(resolveStartupExperienceStep(owed)).toBe('release-notes');
        expect(resolveStartupExperienceStep({
            ...owed, hasSeenReleaseNotes: true, hasChosenPlaybackEntryView: true, hasSeenPonder: true,
        })).toBe('qishui-retired');
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false })).toBe('qishui-retired');
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false, needsLocalFolderAccessPrompt: true })).toBe('local-folder-access');
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false, isLocalFolderAccessPromptOpen: true })).toBeNull();
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false, isQishuiRetiredPromptOpen: true })).toBeNull();
        // The folder check has not answered yet: its page may still come first, so the notice waits for it.
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: false, isLocalFolderAccessPending: true })).toBeNull();
    });
    it('shows the notice for a source Folia no longer ships after everything else, the Qishui notice included', () => {
        const owed = { ...readyState, isCurrentRelease: false, needsExternalSourcesPrompt: true };
        expect(resolveStartupExperienceStep(owed)).toBe('external-sources');
        expect(resolveStartupExperienceStep({ ...owed, isCurrentRelease: true })).toBe('release-notes');
        expect(resolveStartupExperienceStep({ ...owed, needsSourcesPrompt: true })).toBe('playback-entry-view');
        expect(resolveStartupExperienceStep({ ...owed, needsLocalFolderAccessPrompt: true })).toBe('local-folder-access');
        expect(resolveStartupExperienceStep({ ...owed, needsQishuiRetiredPrompt: true })).toBe('qishui-retired');
        expect(resolveStartupExperienceStep({ ...owed, isQishuiRetiredPromptOpen: true })).toBeNull();
        expect(resolveStartupExperienceStep({ ...owed, isPlaybackEntryViewPromptOpen: true })).toBeNull();
        expect(resolveStartupExperienceStep({ ...owed, isExternalSourcesPromptOpen: true })).toBeNull();
        expect(resolveStartupExperienceStep({ ...owed, isLocalFolderAccessPending: true })).toBeNull();
    });
});
