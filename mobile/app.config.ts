
import type { ConfigContext, ExpoConfig } from 'expo/config';
import testApiBases from './test-api-policy.json' with { type: 'json' };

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

  if (
    apiBase?.startsWith('http:') &&
    profile &&
    (!testProfile || !allowHttp || apiBase !== testApiBases[testProfile])
  ) {
    throw new Error(
      'This build profile does not permit the configured HTTP API.',
    );
  }

  const isMobileTestBuild = Boolean(testProfile) && allowHttp;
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
