import type React from 'react';
// dev/probes/definition.ts

export interface ProbeDefinition {
    /** URL 裡 ?probe= 用的標識，需與檔名保持一致 */
    id: string;
    /** 索引頁顯示的名字 */
    title: string;
    /** 這個探針要驗證什麼，寫給下一個人看 */
    description: string;
    Component: React.ComponentType;
}
