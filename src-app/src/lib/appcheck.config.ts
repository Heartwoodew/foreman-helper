/**
 * Public reCAPTCHA Enterprise site key for heartwoodew.github.io.
 * VITE_RECAPTCHA_ENTERPRISE_SITE_KEY overrides this when the build sets it.
 * A site key is public. Leave both blank to skip App Check.
 */
export const RECAPTCHA_ENTERPRISE_SITE_KEY = '6LdDxEMuAAAAAI8wt6tsmomlI4_CWthtWCrVPz7n';

/** The repo variable wins when it is non-empty. Otherwise the constant is used. */
export function appCheckSiteKey(fromBuild: string | undefined): string {
  const build = typeof fromBuild === 'string' ? fromBuild.trim() : '';
  return build || RECAPTCHA_ENTERPRISE_SITE_KEY.trim();
}
