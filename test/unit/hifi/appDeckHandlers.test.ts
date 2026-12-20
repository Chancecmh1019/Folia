import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PLAYBACK_DECK_ATTRIBUTE } from '@/components/hifi/useWebEngineYield';

// test/unit/hifi/appDeckHandlers.test.ts
// HiFi 路線上是 mpv 在放歌：App 的兩個 deck 拿不到音源，它們還會發出的事件（讓位時的那一下 pause）什麼狀態都不動。
//
// App 不能在單測裡掛起來（它帶著整個應用）。deck 那個 <audio> 的事件處理函式、src 和 useWebEngineYield 的引數從
// App.tsx 裡原樣取出來執行，只給它在 HiFi 路線上該用到的名字：守衛在，處理函式直接返回；守衛沒了，
// 它會去碰沒給的名字（automix、setPlayerState……），以 ReferenceError 失敗。
// 取出來的幾段現在都是不帶型別的 JavaScript，直接執行；哪天裡面寫了型別標註，這裡會報 SyntaxError，到時先去掉型別再執行。

const appText = readFileSync(path.resolve(__dirname, '../../../src/App.tsx'), 'utf8');

// deck 就是帶著 useWebEngineYield 用來找它的那個屬性的 <audio>。
const deckElements = [...appText.matchAll(/\n( *)<audio\n([\s\S]*?)\n\1\/>/g)]
    .map(match => match[2])
    .filter(attributes => new RegExp(`^ *${PLAYBACK_DECK_ATTRIBUTE}=`, 'm').test(attributes));
const deckAttributes = deckElements[0] ?? '';

/** deck 上各屬性花括號裡的表示式，按屬性名：一行寫完的，和從 `name={` 到同一縮排的 `}` 的。 */
const deckExpressions = new Map<string, string>();
for (const [, , name, expression] of deckAttributes.matchAll(/^( *)([A-Za-z][\w-]*)=\{(.*|.*\n[\s\S]*?\n\1\})\}$/gm)) {
    deckExpressions.set(name, expression);
}

/** 按給定的名字對一段取出來的表示式求值。 */
const evaluate = (expression: string, scope: Record<string, unknown>) => {
    const names = Object.keys(scope);
    return new Function(...names, `return (${expression});`)(...names.map(name => scope[name])) as unknown;
};

// 每個會動播放狀態的事件。onLoadStart 只在出錯時打日誌，不在其中。
const GUARDED_HANDLERS = ['onPlay', 'onPlaying', 'onPause', 'onTimeUpdate', 'onSeeked', 'onEnded', 'onLoadedMetadata', 'onError'];

describe('the decks in App on the HiFi route', () => {
    it('finds the one deck element and its handlers', () => {
        expect(deckElements).toHaveLength(1);
        const handlers = [...deckExpressions.keys()].filter(name => /^on[A-Z]/.test(name) && name !== 'onLoadStart');
        // deck 多了一個事件處理時在這裡紅：它在 HiFi 路線上也得什麼都不做，加進上面的清單。
        expect(handlers.sort()).toEqual([...GUARDED_HANDLERS].sort());
        expect(handlers).toHaveLength(8);
    });

    it.each(GUARDED_HANDLERS)('%s touches nothing while the route is HiFi', (name) => {
        const event = { currentTarget: {} };
        // onPause 先認領沖刷淡出造成的那一下暫停，再看路線：這一個名字給它，其餘的都不給。
        const scope = (hifi: boolean) => ({ isHifiRoute: () => hifi, consumeProgrammaticPause: () => false });
        const onHifi = evaluate(deckExpressions.get(name) ?? 'undefined', scope(true)) as (e: unknown) => void;
        expect(typeof onHifi).toBe('function');
        expect(() => onHifi(event)).not.toThrow();
        // 同一個處理函式在 Web 路線上會往下走，碰到沒給的名字：說明上面不拋確實是守衛攔下的。
        const onWeb = evaluate(deckExpressions.get(name) ?? 'undefined', scope(false)) as (e: unknown) => void;
        expect(() => onWeb(event)).toThrow(ReferenceError);
    });

    it('hands no deck a source while mpv plays the song', () => {
        const deckSrc = vi.fn((deck: string) => `blob:${deck}`);
        const src = (playbackRoute: string) => evaluate(deckExpressions.get('src') ?? 'null', { playbackRoute, automix: { deckSrc }, deck: 'a' });
        expect(src('hifi')).toBeUndefined();
        expect(deckSrc).not.toHaveBeenCalled();
        expect(src('web')).toBe('blob:a');
    });

    it('mounts the Web engine yield with the decks it unloads', () => {
        const calls = [...appText.matchAll(/^ *useWebEngineYield\((.*)\);$/gm)];
        expect(calls).toHaveLength(1);
        const scope = { audioRef: { current: null }, audioContextRef: { current: null }, automix: {} };
        const params = evaluate(calls[0][1], scope) as typeof scope;
        expect(params.audioRef).toBe(scope.audioRef);
        expect(params.audioContextRef).toBe(scope.audioContextRef);
        expect(params.automix).toBe(scope.automix);
    });
});
