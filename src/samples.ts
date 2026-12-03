export interface DiffSample {
  id: string;
  label: string;
  leftName: string;
  rightName: string;
  jsonMode: boolean;
  left: string;
  right: string;
}

export const DIFF_SAMPLES: DiffSample[] = [
  {
    id: 'code',
    label: 'TypeScript Service',
    leftName: 'auth.service.old.ts',
    rightName: 'auth.service.new.ts',
    jsonMode: false,
    left: `export interface SessionConfig {
  tokenTtlSeconds: number;
  refreshEnabled: boolean;
  issuer: string;
}

export function createSession(userId: string, cfg: SessionConfig) {
  const issuedAt = Date.now();
  const expiresAt = issuedAt + cfg.tokenTtlSeconds * 1000;
  console.log('Creating session for', userId);
  return {
    userId,
    issuedAt,
    expiresAt,
    role: 'member',
  };
}`,
    right: `export interface SessionConfig {
  tokenTtlSeconds: number;
  refreshEnabled: boolean;
  issuer: string;
  strictSameSite: boolean;
}

export function createSession(userId: string, cfg: SessionConfig, role: 'admin' | 'member' = 'member') {
  const issuedAt = Date.now();
  const expiresAt = issuedAt + cfg.tokenTtlSeconds * 1000;
  return {
    userId,
    issuedAt,
    expiresAt,
    issuer: cfg.issuer,
    role,
  };
}`,
  },
  {
    id: 'json',
    label: 'JSON API Config',
    leftName: 'config.staging.json',
    rightName: 'config.prod.json',
    jsonMode: true,
    left: `{
  "service": "openedit-edge",
  "cacheTtl": 60,
  "features": {
    "offlinePwa": true,
    "betaRedaction": true,
    "maxUploadMb": 100
  },
  "region": "eu-central-1"
}`,
    right: `{
  "region": "eu-central-1",
  "service": "openedit-edge",
  "features": {
    "maxUploadMb": 250,
    "offlinePwa": true,
    "betaRedaction": false
  },
  "cacheTtl": 3600,
  "strictCsp": true
}`,
  },
  {
    id: 'env',
    label: '.env Production',
    leftName: '.env.staging',
    rightName: '.env.production',
    jsonMode: false,
    left: `APP_ENV=staging
API_URL=https://staging-api.example.com
RATE_LIMIT_RPM=600
LOG_LEVEL=debug
ENABLE_SWAGGER=true
REDIS_POOL_SIZE=8`,
    right: `APP_ENV=production
API_URL=https://api.example.com
RATE_LIMIT_RPM=120
LOG_LEVEL=warn
ENABLE_SWAGGER=false
REDIS_POOL_SIZE=32
FORCE_HTTPS=true`,
  },
];
