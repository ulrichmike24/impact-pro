import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { z } from 'zod';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  buildTotpQrFromSecret,
  consumeRecoveryCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSetup,
  hashPassword,
  signAuthToken,
  validateStrongPassword,
  verifyAuthToken,
  verifyPassword,
  verifyTotpCode,
} from './authCrypto.ts';
import {
  bindGoogleAccount,
  bumpTokenVersion,
  enableUserTotp,
  findAuthUserByEmail,
  findAuthUserByGoogleUid,
  findAuthUserById,
  insertAuthUser,
  recordFailedAttempt,
  resetFailedAttempts,
  updateRecoveryHashes,
  type AuthUserRow,
} from './authDb.ts';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const SETUP_TTL_SECONDS = 15 * 60;
const CHALLENGE_TTL_SECONDS = 5 * 60;

interface RateEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateEntry>();

function checkIpRateLimit(ip: string, bucket: string, maxRequests = 30, windowMs = 60_000): boolean {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const current = rateBuckets.get(key);
  if (!current || current.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= maxRequests) {
    return false;
  }
  current.count += 1;
  return true;
}

function getFirebaseProjectId(): string {
  if (process.env.GOOGLE_CLOUD_PROJECT) return process.env.GOOGLE_CLOUD_PROJECT;
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  if (process.env.VITE_FIREBASE_PROJECT_ID) return process.env.VITE_FIREBASE_PROJECT_ID;
  for (const candidate of [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ]) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as { projectId?: string };
        if (parsed.projectId) return parsed.projectId;
      }
    } catch {
      // ignore
    }
  }
  return 'genial-booth-n1ttq';
}

function getFirebaseAdminAuth() {
  const projectId = getFirebaseProjectId();
  const app = getApps().length
    ? getApp()
    : initializeApp(projectId ? { projectId } : undefined);
  return getAuth(app);
}

function sanitizeUser(row: AuthUserRow) {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    twoFactorEnabled: row.totp_enabled === 1,
    googleLinked: Boolean(row.google_uid),
    googleEmail: row.google_email || undefined,
    createdAt: row.created_at,
  };
}

function issueSessionJwt(row: AuthUserRow, amr: string[]): string {
  return signAuthToken(
    {
      sub: row.id,
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      purpose: 'session',
      tokenVersion: row.token_version,
      amr,
      googleLinked: Boolean(row.google_uid),
    },
    SESSION_TTL_SECONDS,
  );
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

const registerSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional().default(''),
  password: z.string().min(10).max(128),
  termsAccepted: z.literal(true),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

const verifySetupSchema = z.object({
  setupToken: z.string().min(10),
  code: z.string().trim().min(6).max(16),
});

const verifyChallengeSchema = z.object({
  challengeToken: z.string().min(10),
  code: z.string().trim().min(6).max(32),
});

const googleTokenSchema = z.object({
  firebaseIdToken: z.string().min(20),
});

export function createAuthRouter(): express.Router {
  const router = express.Router();

  router.post('/register', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'register', 20, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_REGISTRATION_DATA', details: parsed.error.issues[0]?.message });
      return;
    }

    const strength = validateStrongPassword(parsed.data.password);
    if (!strength.valid) {
      res.status(400).json({ error: 'WEAK_PASSWORD' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existing = findAuthUserByEmail(normalizedEmail);
    if (existing) {
      res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' });
      return;
    }

    const { salt, hash } = hashPassword(parsed.data.password);
    const totpSetup = await generateTotpSetup(normalizedEmail);
    const recovery = generateRecoveryCodes(6);

    const created = insertAuthUser({
      id: `usr_${crypto.randomUUID()}`,
      email: normalizedEmail,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      phone: parsed.data.phone,
      passwordHash: hash,
      passwordSalt: salt,
      totpSecret: encryptTotpSecret(totpSetup.secretBase32),
      recoveryHashesJson: JSON.stringify(recovery.hashedCodes),
    });

    const setupToken = signAuthToken(
      {
        sub: created.id,
        email: created.email,
        firstName: created.first_name,
        lastName: created.last_name,
        purpose: '2fa_setup',
        tokenVersion: created.token_version,
        amr: ['pwd'],
        googleLinked: false,
      },
      SETUP_TTL_SECONDS,
    );

    res.status(201).json({
      requires2FASetup: true,
      setupToken,
      qrCodeDataUrl: totpSetup.qrCodeDataUrl,
      otpauthUrl: totpSetup.otpauthUrl,
      manualKey: totpSetup.secretBase32,
      recoveryCodes: recovery.plainCodes,
      user: sanitizeUser(created),
    });
  });

  router.post('/2fa/verify-setup', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, '2fa_setup', 30, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = verifySetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_2FA_PAYLOAD' });
      return;
    }

    let payload;
    try {
      payload = verifyAuthToken(parsed.data.setupToken, '2fa_setup');
    } catch {
      res.status(401).json({ error: 'INVALID_OR_EXPIRED_SETUP_TOKEN' });
      return;
    }

    const user = findAuthUserById(payload.sub);
    if (!user || user.token_version !== payload.tokenVersion) {
      res.status(401).json({ error: 'ACCOUNT_NOT_FOUND' });
      return;
    }

    const secretBase32 = decryptTotpSecret(user.totp_secret);
    if (!verifyTotpCode(secretBase32, parsed.data.code)) {
      res.status(401).json({ error: 'INVALID_2FA_CODE' });
      return;
    }

    const activated = enableUserTotp(user.id);
    const token = issueSessionJwt(activated, ['pwd', 'otp']);

    res.json({
      token,
      user: sanitizeUser(activated),
    });
  });

  router.post('/login', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'login', 25, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_CREDENTIALS_PAYLOAD' });
      return;
    }

    const user = findAuthUserByEmail(parsed.data.email);
    if (!user) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      return;
    }

    const now = Date.now();
    if (user.locked_until > now) {
      res.status(423).json({ error: 'ACCOUNT_TEMPORARILY_LOCKED', lockedUntil: user.locked_until });
      return;
    }

    const passwordOk = verifyPassword(parsed.data.password, user.password_salt, user.password_hash);
    if (!passwordOk) {
      const nextAttempts = user.failed_attempts + 1;
      const lockedUntil = nextAttempts >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_MS : 0;
      recordFailedAttempt(user.id, nextAttempts, lockedUntil);
      res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      return;
    }

    resetFailedAttempts(user.id);

    if (user.totp_enabled === 0) {
      const secretBase32 = decryptTotpSecret(user.totp_secret);
      const { otpauthUrl, qrCodeDataUrl } = await buildTotpQrFromSecret(user.email, secretBase32);
      const setupToken = signAuthToken(
        {
          sub: user.id,
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          purpose: '2fa_setup',
          tokenVersion: user.token_version,
          amr: ['pwd'],
          googleLinked: Boolean(user.google_uid),
        },
        SETUP_TTL_SECONDS,
      );
      res.json({
        requires2FASetup: true,
        setupToken,
        qrCodeDataUrl,
        otpauthUrl,
        manualKey: secretBase32,
        user: sanitizeUser(user),
      });
      return;
    }

    const challengeToken = signAuthToken(
      {
        sub: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        purpose: '2fa_challenge',
        tokenVersion: user.token_version,
        amr: ['pwd'],
        googleLinked: Boolean(user.google_uid),
      },
      CHALLENGE_TTL_SECONDS,
    );

    res.json({
      requires2FA: true,
      challengeToken,
      user: {
        email: user.email,
        firstName: user.first_name,
      },
    });
  });

  router.post('/2fa/verify', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, '2fa_verify', 30, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = verifyChallengeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_2FA_PAYLOAD' });
      return;
    }

    let payload;
    try {
      payload = verifyAuthToken(parsed.data.challengeToken, '2fa_challenge');
    } catch {
      res.status(401).json({ error: 'INVALID_OR_EXPIRED_CHALLENGE' });
      return;
    }

    const user = findAuthUserById(payload.sub);
    if (!user || user.token_version !== payload.tokenVersion) {
      res.status(401).json({ error: 'ACCOUNT_NOT_FOUND' });
      return;
    }

    const now = Date.now();
    if (user.locked_until > now) {
      res.status(423).json({ error: 'ACCOUNT_TEMPORARILY_LOCKED', lockedUntil: user.locked_until });
      return;
    }

    const secretBase32 = decryptTotpSecret(user.totp_secret);
    let verified = verifyTotpCode(secretBase32, parsed.data.code);

    if (!verified) {
      const storedHashes = JSON.parse(user.recovery_hashes_json || '[]') as string[];
      const recovery = consumeRecoveryCode(parsed.data.code, storedHashes);
      if (recovery.matched) {
        updateRecoveryHashes(user.id, JSON.stringify(recovery.remainingHashes));
        verified = true;
      }
    }

    if (!verified) {
      const nextAttempts = user.failed_attempts + 1;
      const lockedUntil = nextAttempts >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_MS : 0;
      recordFailedAttempt(user.id, nextAttempts, lockedUntil);
      res.status(401).json({ error: 'INVALID_2FA_CODE' });
      return;
    }

    resetFailedAttempts(user.id);
    const amr = user.google_uid ? ['pwd', 'otp', 'google'] : ['pwd', 'otp'];
    const token = issueSessionJwt(user, amr);

    res.json({
      token,
      user: sanitizeUser(user),
    });
  });

  router.get('/me', (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }

    try {
      const payload = verifyAuthToken(token, 'session');
      const user = findAuthUserById(payload.sub);
      if (!user || user.token_version !== payload.tokenVersion || user.totp_enabled !== 1) {
        res.status(401).json({ error: 'SESSION_REVOKED' });
        return;
      }
      res.json({ user: sanitizeUser(user) });
    } catch {
      res.status(401).json({ error: 'INVALID_SESSION_TOKEN' });
    }
  });

  router.post('/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      try {
        const payload = verifyAuthToken(token, 'session');
        bumpTokenVersion(payload.sub);
      } catch {
        // Ignore expired or invalid token on logout
      }
    }
    res.json({ ok: true });
  });

  router.post('/link-google', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }

    let jwtPayload;
    try {
      jwtPayload = verifyAuthToken(token, 'session');
    } catch {
      res.status(401).json({ error: 'INVALID_SESSION_TOKEN' });
      return;
    }

    const user = findAuthUserById(jwtPayload.sub);
    if (!user || user.token_version !== jwtPayload.tokenVersion || user.totp_enabled !== 1) {
      res.status(401).json({ error: 'SESSION_REVOKED' });
      return;
    }

    const parsed = googleTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_GOOGLE_TOKEN' });
      return;
    }

    try {
      const decodedGoogle = await getFirebaseAdminAuth().verifyIdToken(parsed.data.firebaseIdToken, true);
      if (!decodedGoogle.email_verified || !decodedGoogle.email) {
        res.status(403).json({ error: 'GOOGLE_EMAIL_NOT_VERIFIED' });
        return;
      }

      const existingOwner = findAuthUserByGoogleUid(decodedGoogle.uid);
      if (existingOwner && existingOwner.id !== user.id) {
        res.status(409).json({ error: 'GOOGLE_ALREADY_LINKED_TO_OTHER' });
        return;
      }

      const updated = bindGoogleAccount(user.id, decodedGoogle.uid, decodedGoogle.email);
      const nextToken = issueSessionJwt(updated, ['pwd', 'otp', 'google']);
      res.json({
        token: nextToken,
        user: sanitizeUser(updated),
      });
    } catch {
      res.status(401).json({ error: 'GOOGLE_TOKEN_VERIFICATION_FAILED' });
    }
  });

  router.post('/google-login', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'google_login', 30, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = googleTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_GOOGLE_TOKEN' });
      return;
    }

    try {
      const decodedGoogle = await getFirebaseAdminAuth().verifyIdToken(parsed.data.firebaseIdToken, true);
      if (!decodedGoogle.email_verified || !decodedGoogle.email) {
        res.status(403).json({ error: 'GOOGLE_EMAIL_NOT_VERIFIED' });
        return;
      }

      const byUid = findAuthUserByGoogleUid(decodedGoogle.uid);
      const user = byUid || findAuthUserByEmail(decodedGoogle.email);

      if (!user) {
        res.status(404).json({ error: 'ACCOUNT_CREATION_REQUIRED' });
        return;
      }

      if (user.totp_enabled !== 1) {
        res.status(403).json({ error: 'TWO_FACTOR_SETUP_REQUIRED' });
        return;
      }

      // If Google UID wasn't explicitly bound yet, require TOTP challenge before trusting email-based link
      if (!byUid) {
        const challengeToken = signAuthToken(
          {
            sub: user.id,
            email: user.email,
            firstName: user.first_name,
            lastName: user.last_name,
            purpose: '2fa_challenge',
            tokenVersion: user.token_version,
            amr: ['google'],
            googleLinked: false,
          },
          CHALLENGE_TTL_SECONDS,
        );
        res.json({
          requires2FA: true,
          challengeToken,
          user: {
            email: user.email,
            firstName: user.first_name,
          },
        });
        return;
      }

      const token = issueSessionJwt(user, ['google', 'otp']);
      res.json({
        token,
        user: sanitizeUser(user),
      });
    } catch {
      res.status(401).json({ error: 'GOOGLE_TOKEN_VERIFICATION_FAILED' });
    }
  });

  return router;
}
