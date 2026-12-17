import type { FoliumClientApi } from '@folia/folium';
import { createSource } from '../core';

export default function activate(folium: FoliumClientApi): void {
    folium.sources.register(createSource());
}
