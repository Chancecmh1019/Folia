// test/fixtures/folium-sources/fixture-source/main/protocol.ts
// main 入口與它的 worker 之間來回的訊息。

export interface WorkerQuestion {
    id: number;
    query: string;
}

export interface WorkerAnswer {
    id: number;
    from: string;
}
