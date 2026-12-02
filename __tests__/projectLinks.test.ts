import { Platform } from 'react-native';
import { GITHUB_REPO_URL, LICENSE_URL, openExternalUrl } from '../app/services/projectLinks';

describe('projectLinks', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Platform.OS = originalOS;
  });

  it('keeps the license URL on the repository LICENSE file', () => {
    expect(GITHUB_REPO_URL).toBe('https://github.com/nadavWeisler/MedCodeTranslator');
    expect(LICENSE_URL).toBe(`${GITHUB_REPO_URL}/blob/dev/LICENSE`);
  });

  it('opens external URLs in a new tab on web', () => {
    Platform.OS = 'web';
    const open = jest.fn();
    const previousWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { open },
    });

    openExternalUrl(LICENSE_URL);

    expect(open).toHaveBeenCalledWith(LICENSE_URL, '_blank', 'noopener,noreferrer');
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: previousWindow,
    });
  });
});
