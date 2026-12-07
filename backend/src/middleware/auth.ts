/**
 * Authentication (short-lived JWT access tokens) and authorization (RBAC with
 * record scopes). Every protected route goes through `authenticate`; every
 * action is checked with `requirePermission` or `can()` on the server — the
 * frontend hiding a button is never the only control.
 */
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { Principal, Grant, Scope, scopeFor, can as domainCan, canAccessRecord, RecordFacts } from '@dulan/domain';
import { env } from '../config/env.js';
import { prisma, unauthorized, forbidden } from '../lib/core.js';

export interface AuthUser extends Principal {
  id: number;
  name: string;
  email: string;
  roleKey: string;
  kind: 'STAFF' | 'CLIENT' | 'CONTRACTOR';
  sessionVersion: number;
  clientId: number | null;
  departmentId: number | null;
  employeeId: number | null;
  teamUserIds: number[];
  isAdmin: boolean;
}

declare module 'express-serve-static-core' {
  interface Request { user?: AuthUser }
}

export interface AccessClaims { sub: string; sv: number; typ: 'access' }

export function signAccessToken(u: { id: number; sessionVersion: number }): string {
  return jwt.sign({ sv: u.sessionVersion, typ: 'access' }, env.JWT_ACCESS_SECRET, { subject: String(u.id), expiresIn: `${env.ACCESS_TOKEN_TTL_MINUTES}m`, algorithm: 'HS256', issuer: 'dulan-one' });
}

const cache = new Map<string, { user: AuthUser; at: number }>();
export const invalidatePrincipal = (userId: number) => { for (const k of cache.keys()) if (k.startsWith(`${userId}:`)) cache.delete(k); };

export async function loadPrincipal(userId: number, sessionVersion: number): Promise<AuthUser | null> {
  const key = `${userId}:${sessionVersion}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.user;
  const u = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: { include: { permissions: true } }, employee: { select: { id: true, departmentId: true } }, reports: { select: { id: true } } },
  });
  if (!u || !u.active || u.sessionVersion !== sessionVersion) return null;
  const grants: Grant[] = u.role.permissions.map((p) => ({ permission: p.permission, scope: p.scope as Scope }));
  const user: AuthUser = {
    id: u.id, name: u.name, email: u.email, roleKey: u.role.key, kind: u.kind, sessionVersion: u.sessionVersion, clientId: u.clientId,
    departmentId: u.employee?.departmentId ?? null, employeeId: u.employee?.id ?? null, teamUserIds: u.reports.map((r) => r.id), grants,
    isAdmin: grants.some((g) => g.permission === '*'),
  };
  cache.set(key, { user, at: Date.now() });
  return user;
}

export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(unauthorized());
  let claims: AccessClaims;
  try {
    claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'dulan-one' }) as AccessClaims;
  } catch {
    return next(unauthorized('Your session has expired.'));
  }
  if (claims.typ !== 'access') return next(unauthorized());
  loadPrincipal(Number(claims.sub), claims.sv)
    .then((user) => {
      if (!user) return next(unauthorized('Your session is no longer valid.'));
      req.user = user;
      next();
    })
    .catch(next);
};

export const currentUser = (req: Request): AuthUser => {
  if (!req.user) throw unauthorized();
  return req.user;
};

export const can = (u: AuthUser, permission: string): boolean => domainCan(u, permission);
export const scope = (u: AuthUser, permission: string): Scope | null => scopeFor(u, permission);

export function assertCan(u: AuthUser, permission: string, message?: string): void {
  if (!can(u, permission)) throw forbidden(message);
}
export function assertRecord(u: AuthUser, permission: string, facts: RecordFacts, message?: string): void {
  if (!canAccessRecord(u, permission, { ...facts, teamUserIds: u.teamUserIds })) throw forbidden(message ?? 'You do not have access to this record.');
}

export const requirePermission = (...permissions: string[]): RequestHandler => (req: Request, _res: Response, next: NextFunction) => {
  const u = req.user;
  if (!u) return next(unauthorized());
  if (!permissions.some((p) => can(u, p))) return next(forbidden());
  next();
};

/** Internal staff only (clients and portal users are excluded). */
export const staffOnly: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (req.user.kind === 'CLIENT') return next(forbidden('This area is for staff only.'));
  next();
};
