import { Platform } from 'react-native';

export const GITHUB_REPO_URL = 'https://github.com/nadavWeisler/MedCodeTranslator';
export const LICENSE_URL = `${GITHUB_REPO_URL}/blob/dev/LICENSE`;

export function openExternalUrl(url: string): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
