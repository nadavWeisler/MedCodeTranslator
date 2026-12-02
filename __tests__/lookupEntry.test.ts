import en from '../i18n/locales/en.json';
import he from '../i18n/locales/he.json';

const fs = require('fs') as { readFileSync(path: string, encoding: string): string };

const FOOTER_KEYS = [
  'footer_info_title',
  'footer_info_phi_chip',
  'footer_info_body',
  'footer_phi_warning',
  'footer_updated',
  'footer_about',
  'footer_terms',
  'footer_privacy',
  'footer_license',
  'site_cta_github',
  'site_nav_app',
  'site_nav_about',
  'trust_offline',
  'trust_no_phi',
] as const;

describe('lookup entry', () => {
  it('serves the lookup screen at / and keeps /app for existing deep links', () => {
    const root = fs.readFileSync('app/index.tsx', 'utf8');
    const lookup = fs.readFileSync('app/app/index.tsx', 'utf8');
    const share = fs.readFileSync('app/services/share.ts', 'utf8');

    expect(root).toContain("import LookupScreen from './app'");
    expect(root).toContain('export default LookupScreen');
    expect(lookup).toContain('export default function HomeScreen');
    expect(lookup).toContain('LookupMetaLinks');
    expect(share).toContain("const appPath = `${basePath}/app`");
  });

  it('does not keep the marketing landing page on the site root', () => {
    const source = fs.readFileSync('app/index.tsx', 'utf8');
    expect(source).not.toContain('LandingPage');
    expect(source).not.toContain('site_hero_title');
    expect(source).not.toContain('site_cta_launch');
  });

  it('keeps Hebrew copy for the in-app footer and trust notes', () => {
    for (const key of FOOTER_KEYS) {
      expect(en[key].trim().length).toBeGreaterThan(0);
      expect(he[key].trim().length).toBeGreaterThan(0);
    }
    expect(he.footer_about).not.toBe(en.footer_about);
    expect(he.footer_license).not.toBe(en.footer_license);
    expect(he.trust_no_phi).not.toBe(en.trust_no_phi);
    expect(he.footer_updated).toContain('{{date}}');
  });
});
