
import type { ConfigContext, ExpoConfig } from 'expo/config';
import testApiBases from './test-api-policy.json' with { type: 'json' };

function isPhoneLanApi(apiBase: string): boolean {
  const match = /^http:\/\/((?:\d{1,3}\.){3}\d{1,3}):5000\/api\/v1$/.exec(apiBase);
  if (!match || match[1] === '10.0.2.2') return false;
  const [first, second] = match[1].split('.').map(Number);
  return new URL(apiBase).hostname === match[1] &&
    (first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168));
}

/**
 * Local HTTP is enabled only for the two isolated mobile test profiles.
 * Production and all other builds remain HTTPS-only.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const profile = process.env.EAS_BUILD_PROFILE ?? '';

  const testProfile = Object.hasOwn(testApiBases, profile)
    ? (profile as keyof typeof testApiBases)
    : '';

  const allowHttp =
    process.env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP_API === '1';

  const apiBase = process.env.EXPO_PUBLIC_API_BASE_URL
    ?.trim()
    .replace(/\/+$/, '');

  if (profile && !testProfile && allowHttp) {
    throw new Error(
      'Local HTTP settings are permitted only in designated mobile test profiles.',
    );
  }

  const approvedLocalApi = testProfile && allowHttp && apiBase &&
    (testApiBases[testProfile] === 'private-lan' ? isPhoneLanApi(apiBase) : apiBase === testApiBases[testProfile])
    ? apiBase : undefined;

  if ((testProfile && !approvedLocalApi) || (profile && apiBase?.startsWith('http:') && !approvedLocalApi)) {
    throw new Error(
      'This build profile does not permit the configured HTTP API.',
    );
  }

  const isMobileTestBuild = Boolean(approvedLocalApi);
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim();

  return {
    ...config,
    name: config.name ?? 'Ghar Safar',
    slug: config.slug ?? 'ghar-safar',
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },

    // Build-time profile identity, not a user-supplied EXPO_PUBLIC_* switch.
    extra: {
      ...config.extra,
      mobileTestProfile: testProfile,
      mobileTestApiBase: approvedLocalApi,
      nativePushEnabled: Boolean(googleServicesFile),
    },

    plugins: [
      ...(config.plugins ?? []),
      [
        'expo-notifications',
        {
          icon: './assets/android-icon-monochrome.png',
          color: '#008f68',
          defaultChannel: 'ghar-safar-updates',
        },
      ],
      [
        'expo-build-properties',
        {
          android: {
            usesCleartextTraffic: isMobileTestBuild,
          },
        },
      ],
    ],
  };
};
