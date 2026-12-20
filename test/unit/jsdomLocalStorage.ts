// test/unit/jsdomLocalStorage.ts
// 單測的 localStorage 墊片（vitest setupFiles）。Node 25 起自帶實驗性的 Web Storage：
// 沒傳 --localstorage-file 時 globalThis.localStorage 是一個佔位（Node 25 上是沒有方法的空物件，Node 26 上是 undefined），
// 又因為這個 key 已經在 global 上，vitest 的 jsdom 環境不會用 jsdom 的那份蓋掉它，
// store 和 i18n 在匯入時一讀就拋。這裡在 jsdom 環境裡一律換成記憶體實現（不讀佔位，免得 Node 打實驗性警告）；
// node 環境把佔位刪掉，和 Node 24 上一樣沒有 localStorage（`typeof localStorage === 'undefined'` 的守衛才攔得住），
// delete 不經過佔位的 getter，也不打警告。各 Node 版本上的行為就一致了。

if (typeof document !== 'undefined') {
    const entries = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
        value: {
            getItem: (key: string) => (entries.has(String(key)) ? entries.get(String(key))! : null),
            setItem: (key: string, value: string) => { entries.set(String(key), String(value)); },
            removeItem: (key: string) => { entries.delete(String(key)); },
            clear: () => { entries.clear(); },
            key: (index: number) => Array.from(entries.keys())[index] ?? null,
            get length() { return entries.size; },
        },
        configurable: true,
        writable: true,
    });
} else {
    delete (globalThis as { localStorage?: unknown }).localStorage;
}
