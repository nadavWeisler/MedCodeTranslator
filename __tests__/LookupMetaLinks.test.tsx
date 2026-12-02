import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import LookupMetaLinks from '../app/components/LookupMetaLinks';

const LINKS = [
  { key: 'about', label: 'About & sources', onPress: jest.fn() },
  { key: 'terms', label: 'Terms', onPress: jest.fn() },
  { key: 'privacy', label: 'Privacy', onPress: jest.fn() },
  { key: 'github', label: 'View on GitHub', onPress: jest.fn() },
  { key: 'license', label: 'MIT License', onPress: jest.fn() },
];

describe('LookupMetaLinks', () => {
  beforeEach(() => {
    LINKS.forEach(link => link.onPress.mockClear());
  });

  it('shows about, legal, GitHub, license, and the dataset date', () => {
    const { getByText } = render(
      <LookupMetaLinks links={LINKS} updatedLabel="Dataset last updated: 2026-07-06" />
    );

    expect(getByText('About & sources')).toBeTruthy();
    expect(getByText('Terms')).toBeTruthy();
    expect(getByText('Privacy')).toBeTruthy();
    expect(getByText('View on GitHub')).toBeTruthy();
    expect(getByText('MIT License')).toBeTruthy();
    expect(getByText('Dataset last updated: 2026-07-06')).toBeTruthy();
  });

  it('invokes the pressed link', () => {
    const { getByText } = render(
      <LookupMetaLinks links={LINKS} updatedLabel="Dataset last updated: 2026-07-06" />
    );

    fireEvent.press(getByText('View on GitHub'));

    expect(LINKS[3].onPress).toHaveBeenCalledTimes(1);
    expect(LINKS[0].onPress).not.toHaveBeenCalled();
  });

  it('aligns the dataset date to the right for RTL', () => {
    const { getByText } = render(
      <LookupMetaLinks
        links={[{ key: 'about', label: 'אודות ומקורות', onPress: jest.fn() }]}
        updatedLabel="המאגר עודכן לאחרונה: 2026-07-06"
        isRTL
      />
    );

    const updated = getByText('המאגר עודכן לאחרונה: 2026-07-06');
    const style = Array.isArray(updated.props.style) ? updated.props.style : [updated.props.style];
    expect(style).toEqual(expect.arrayContaining([expect.objectContaining({ textAlign: 'right' })]));
  });
});
