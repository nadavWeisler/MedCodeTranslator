import React from 'react';
import { Platform } from 'react-native';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import SiteChrome from '../app/components/SiteChrome';
import i18n from '../i18n';

type NodeWithParent = {
  props: { accessibilityState?: { selected?: boolean } };
  parent: NodeWithParent | null;
};

function isInsideSelected(node: NodeWithParent | null): boolean {
  let current = node;
  while (current) {
    if (current.props.accessibilityState?.selected) return true;
    current = current.parent;
  }
  return false;
}

const mockPush = jest.fn();
const mockPathname = jest.fn(() => '/');

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname(),
}));

describe('SiteChrome', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    mockPush.mockClear();
    mockPathname.mockReturnValue('/');
    Platform.OS = 'web';
    return i18n.changeLanguage('en');
  });

  afterEach(async () => {
    cleanup();
    Platform.OS = originalOS;
    await i18n.changeLanguage('en');
  });

  it('links the lookup app, GitHub, about, legal pages, and the MIT license', () => {
    const { getAllByText, getByText, queryByText } = render(
      <SiteChrome>
        {null}
      </SiteChrome>
    );

    expect(queryByText('Launch lookup app')).toBeNull();
    expect(getAllByText('Lookup app').length).toBeGreaterThan(0);
    expect(getByText('View on GitHub')).toBeTruthy();
    expect(getAllByText('About').length).toBeGreaterThan(0);
    expect(getByText('Terms')).toBeTruthy();
    expect(getByText('Privacy')).toBeTruthy();
    expect(getByText('MIT License')).toBeTruthy();
    expect(getByText(/Dataset last updated:/)).toBeTruthy();
    expect(getByText(/Do not enter patient-identifiable/)).toBeTruthy();
  });

  it('returns to the lookup app and marks About selected on /about', () => {
    mockPathname.mockReturnValue('/about');
    const { getAllByText, getByText } = render(
      <SiteChrome>
        {null}
      </SiteChrome>
    );

    fireEvent.press(getByText('Terms'));
    expect(mockPush).toHaveBeenCalledWith('/legal/terms');

    fireEvent.press(getAllByText('Lookup app')[0]);
    expect(mockPush).toHaveBeenCalledWith('/');

    const aboutSelected = getAllByText('About').some(node => isInsideSelected(node as unknown as NodeWithParent));
    expect(aboutSelected).toBe(true);
  });

  it('uses Hebrew footer copy and right alignment when the UI language is Hebrew', async () => {
    await i18n.changeLanguage('he');
    const { getAllByText, getByText } = render(
      <SiteChrome>
        {null}
      </SiteChrome>
    );

    expect(getAllByText('אפליקציית חיפוש').length).toBeGreaterThan(0);
    expect(getAllByText('אודות').length).toBeGreaterThan(0);
    expect(getByText('תנאי שימוש')).toBeTruthy();
    expect(getByText('פרטיות')).toBeTruthy();
    expect(getByText('רישיון MIT')).toBeTruthy();
    const warning = getByText('אין להזין מידע מזהה מטופל או מידע בריאותי מוגן (PHI).');
    const style = Array.isArray(warning.props.style) ? warning.props.style : [warning.props.style];
    expect(style).toEqual(expect.arrayContaining([expect.objectContaining({ textAlign: 'right' })]));
  });
});
