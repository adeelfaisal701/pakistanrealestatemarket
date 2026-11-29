export const demoDatabase = 'ghar_safar_phase6_test';
export const demoReplicaSet = 'gharSafarPhase6Test';
export const demoNamespace = 'ghar-safar-phase6-demo-v1';
export const manifestName = 'ghar_safar_phase6_seed_manifest';

export class DemoSeedError extends Error {}

export function resolveDemoTarget(env: NodeJS.ProcessEnv, args: string[]) {
  if (env.NODE_ENV !== 'test' || env.ALLOW_DEMO_SEED !== 'true' ||
      ['RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME', 'VERCEL_ENV']
        .some(key => env[key]?.trim().toLowerCase() === 'production')) {
    throw new DemoSeedError('Use NODE_ENV=test and ALLOW_DEMO_SEED=true in a dedicated local test shell.');
  }
  if (args.length !== 1 || args[0] !== '--confirm-database=' + demoDatabase) {
    throw new DemoSeedError('Pass --confirm-database=' + demoDatabase + ' to confirm the dedicated local database.');
  }
  // Match the raw host before parsing so aliases, percent encoding, multiple
  // hosts, credentials, and socket paths cannot be normalized into an allowed URI.
  const match = env.DEMO_SEED_URI?.match(/^mongodb:\/\/127\.0\.0\.1:([1-9][0-9]{3,4})\/ghar_safar_phase6_test\?replicaSet=gharSafarPhase6Test&directConnection=true$/);
  if (!match || match[0] !== env.DEMO_SEED_URI || Number(match[1]) < 1024 || Number(match[1]) > 65535) {
    throw new DemoSeedError('DEMO_SEED_URI must name the local test database and replica set on 127.0.0.1 with directConnection=true.');
  }
  const password = env.DEMO_SEED_PASSWORD;
  if (!password || password.trim().length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new DemoSeedError('Set a synthetic DEMO_SEED_PASSWORD with at least 12 characters and at most 72 UTF-8 bytes.');
  }
  return { uri: env.DEMO_SEED_URI!, host: '127.0.0.1:' + match[1], password };
}

export function assertLocalReplicaSet(hello: Record<string, unknown>, host: string) {
  if (hello.setName !== demoReplicaSet || hello.isWritablePrimary !== true ||
      (typeof hello.logicalSessionTimeoutMinutes !== 'number' || hello.logicalSessionTimeoutMinutes <= 0) ||
      hello.me !== host || hello.primary !== host || hello.msg === 'isdbgrid' ||
      !Array.isArray(hello.hosts) || hello.hosts.length !== 1 || hello.hosts[0] !== host ||
      [hello.arbiters, hello.passives].some(value => value !== undefined && (!Array.isArray(value) || value.length))) {
    throw new DemoSeedError('The server is not the dedicated single-member loopback replica-set primary. No writes were made.');
  }
}
