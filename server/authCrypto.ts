import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';

export type AuthTokenPurpose = '2fa_setup' | '2fa_challenge' | 'session';

export interface AuthJwtPayload {
  sub: string;
  email: string;
  firstName: string;
  lastName: string;
  purpose: AuthTokenPurpose;
  tokenVersion: number;
  amr: string[];
  googleLinked: boolean;
}

export interface PasswordStrengthResult {
  valid: boolean;
  checks: {
    minLength: boolean;
    hasUppercase: boolean;
    hasLowercase: boolean;
    hasDigit: boolean;
    hasSpecial: boolean;
  };
}

const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');
const JWT_ISSUER = 'impact-connect';
const JWT_AUDIENCE = 'impact-connect-web';

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_JWT_SECRET;
}

function getEncryptionKeyBuffer(): Buffer | null {
  const raw = (process.env.AUTH_ENCRYPTION_KEY || process.env.JWT_SECRET || '').trim();
  if (!raw || raw.length < 16) return null;
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function validateStrongPassword(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 10 && password.length <= 128,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasDigit: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };
  return {
    valid: Object.values(checks).every(Boolean),
    checks,
  };
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return {
    salt,
    hash: derived.toString('hex'),
  };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export function encryptTotpSecret(secretBase32: string): string {
  const key = getEncryptionKeyBuffer();
  if (!key) {
    return `plain:${secretBase32}`;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptTotpSecret(stored: string): string {
  if (stored.startsWith('plain:')) {
    return stored.slice('plain:'.length);
  }
  if (!stored.startsWith('enc:v1:')) {
    return stored;
  }
  const key = getEncryptionKeyBuffer();
  if (!key) {
    throw new Error('AUTH_ENCRYPTION_KEY_MISSING');
  }
  const parts = stored.split(':');
  if (parts.length !== 5) {
    throw new Error('INVALID_ENCRYPTED_TOTP');
  }
  const [, , ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export async function generateTotpSetup(email: string): Promise<{
  secretBase32: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
}> {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: 'Impact Connect',
    label: email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });
  const otpauthUrl = totp.toString();
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 2,
    color: {
      dark: '#142B4A',
      light: '#FFFFFF',
    },
  });
  return {
    secretBase32: secret.base32,
    otpauthUrl,
    qrCodeDataUrl,
  };
}

export async function buildTotpQrFromSecret(email: string, secretBase32: string): Promise<{
  otpauthUrl: string;
  qrCodeDataUrl: string;
}> {
  const secret = OTPAuth.Secret.fromBase32(secretBase32);
  const totp = new OTPAuth.TOTP({
    issuer: 'Impact Connect',
    label: email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });
  const otpauthUrl = totp.toString();
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 2,
    color: {
      dark: '#142B4A',
      light: '#FFFFFF',
    },
  });
  return { otpauthUrl, qrCodeDataUrl };
}

export function verifyTotpCode(secretBase32: string, code: string): boolean {
  const clean = code.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  try {
    const totp = new OTPAuth.TOTP({
      issuer: 'Impact Connect',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });
    return totp.validate({ token: clean, window: 1 }) !== null;
  } catch {
    return false;
  }
}

function hashRecoveryCode(code: string): string {
  const normalized = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

export function generateRecoveryCodes(count = 6): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    plainCodes.push(formatted);
    hashedCodes.push(hashRecoveryCode(formatted));
  }
  return { plainCodes, hashedCodes };
}

export function consumeRecoveryCode(
  candidate: string,
  storedHashes: string[],
): { matched: boolean; remainingHashes: string[] } {
  const normalized = candidate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (normalized.length < 8) {
    return { matched: false, remainingHashes: storedHashes };
  }
  const candidateHash = hashRecoveryCode(normalized);
  const candidateBuf = Buffer.from(candidateHash, 'hex');
  const idx = storedHashes.findIndex((h) => {
    const hBuf = Buffer.from(h, 'hex');
    return hBuf.length === candidateBuf.length && crypto.timingSafeEqual(hBuf, candidateBuf);
  });
  if (idx === -1) {
    return { matched: false, remainingHashes: storedHashes };
  }
  const remainingHashes = [...storedHashes.slice(0, idx), ...storedHashes.slice(idx + 1)];
  return { matched: true, remainingHashes };
}

export function signAuthToken(
  payload: AuthJwtPayload,
  expiresInSeconds: number,
): string {
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: expiresInSeconds,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
}

export function verifyAuthToken(
  token: string,
  expectedPurpose: AuthTokenPurpose,
): AuthJwtPayload {
  const decoded = jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
  if (typeof decoded !== 'object' || decoded === null) {
    throw new Error('INVALID_TOKEN_PAYLOAD');
  }
  const record = decoded as unknown as AuthJwtPayload;
  if (record.purpose !== expectedPurpose || !record.sub || !record.email) {
    throw new Error('INVALID_TOKEN_PURPOSE');
  }
  return record;
}
