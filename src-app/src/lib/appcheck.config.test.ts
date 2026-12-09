import { describe, expect, it } from 'vitest';
import { RECAPTCHA_ENTERPRISE_SITE_KEY, appCheckSiteKey } from './appcheck.config.ts';

describe('App Check site key', () => {
  it('uses the public fallback when the build variable is missing or blank', () => {
    expect(RECAPTCHA_ENTERPRISE_SITE_KEY).toBe('6LdDxEMuAAAAAI8wt6tsmomlI4_CWthtWCrVPz7n');
    expect(appCheckSiteKey(undefined)).toBe(RECAPTCHA_ENTERPRISE_SITE_KEY);
    expect(appCheckSiteKey('')).toBe(RECAPTCHA_ENTERPRISE_SITE_KEY);
    expect(appCheckSiteKey('   ')).toBe(RECAPTCHA_ENTERPRISE_SITE_KEY);
  });

  it('lets a set repo variable override the constant', () => {
    expect(appCheckSiteKey('from-the-workflow')).toBe('from-the-workflow');
  });
});
