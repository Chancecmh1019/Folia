import source from 'virtual:folia-source/audius';
import { createSource } from '../../../../sources/audius/core';
import { registerFoliumWebSource } from './foliumWebSource';

export const registerWebSource = (): string[] => registerFoliumWebSource({ package: source, create: () => createSource() });
