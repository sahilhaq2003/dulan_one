/**
 * Optional external integrations. Each is disabled unless configured and the
 * core system works without any of them. Every external call is recorded in
 * integration_runs (without secrets) for troubleshooting.
 */
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { prisma, logger } from '../lib/core.js';
import { decrypt, sha256, timingSafeEqualStr } from '../lib/security.js';
import { getSetting } from '../lib/services.js';

async function secretsFor(provider: string): Promise<Record<string, string>> {
  const row = await prisma.integrationSetting.findUnique({ where: { provider } });
  if (!row?.secretBlob) return {};
  try { return JSON.parse(decrypt(row.secretBlob, env.DATA_ENCRYPTION_KEY)); } catch { return {}; }
}
async function enabled(provider: string): Promise<boolean> {
  const row = await prisma.integrationSetting.findUnique({ where: { provider } });
  return row ? row.enabled : true; // env-configured providers are enabled unless switched off
}

export async function recordRun(provider: string, operation: string, status: 'ok' | 'error', extra: { entityType?: string; entityId?: number; externalId?: string; error?: string; durationMs?: number; request?: unknown; response?: unknown } = {}) {
  await prisma.integrationRun.create({ data: { provider, operation, status, entityType: extra.entityType, entityId: extra.entityId, externalId: extra.externalId, error: extra.error?.slice(0, 5000), durationMs: extra.durationMs, request: extra.request as never, response: extra.response as never } }).catch((e) => logger.warn({ e }, 'integration run log failed'));
}

// ------------------------------------------------------------------ email
let transport: nodemailer.Transporter | null = null;
export async function sendEmail(to: string, subject: string, text: string): Promise<'sent' | 'skipped'> {
  if (!env.SMTP_HOST || !(await enabled('email'))) return 'skipped';
  transport ??= nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined });
  await transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
  return 'sent';
}

// ------------------------------------------------------------------ Claude (Anthropic Messages API)
export interface ClaudeResult { text: string; inputTokens: number; outputTokens: number; model: string; costUsd: string | null }
export async function claudeComplete(system: string, prompt: string, maxTokens = 1500): Promise<ClaudeResult> {
  const key = env.ANTHROPIC_API_KEY ?? (await secretsFor('anthropic')).apiKey;
  if (!key || !(await enabled('anthropic'))) throw new Error('Claude API is not configured.');
  const model = (await prisma.integrationSetting.findUnique({ where: { provider: 'anthropic' } }))?.config as { model?: string } | null;
  const started = Date.now();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: model?.model ?? env.ANTHROPIC_MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(120_000),
  });
  const body = (await res.json().catch(() => ({}))) as { content?: { type: string; text?: string }[]; usage?: { input_tokens: number; output_tokens: number }; model?: string; error?: { message?: string } };
  if (!res.ok) {
    await recordRun('anthropic', 'messages', 'error', { error: body.error?.message ?? `HTTP ${res.status}`, durationMs: Date.now() - started });
    throw new Error(body.error?.message ?? `Claude API error ${res.status}`);
  }
  const text = (body.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  const inTok = body.usage?.input_tokens ?? 0, outTok = body.usage?.output_tokens ?? 0;
  // Prices are configuration, not code: ai.inputUsdPerMTok / ai.outputUsdPerMTok in settings.
  const pin = Number(await getSetting('social.ai.inputUsdPerMTok', '')), pout = Number(await getSetting('social.ai.outputUsdPerMTok', ''));
  const cost = pin > 0 && pout > 0 ? ((inTok * pin + outTok * pout) / 1e6).toFixed(4) : null;
  await recordRun('anthropic', 'messages', 'ok', { durationMs: Date.now() - started, response: { inputTokens: inTok, outputTokens: outTok, model: body.model } });
  return { text, inputTokens: inTok, outputTokens: outTok, model: body.model ?? env.ANTHROPIC_MODEL, costUsd: cost };
}

// ------------------------------------------------------------------ n8n
export function signPayload(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}
export function verifySignature(body: string, signature: string | undefined, secret: string | undefined): boolean {
  if (!secret || !signature) return false;
  return timingSafeEqualStr(signPayload(body, secret), signature);
}
export async function triggerN8n(payload: Record<string, unknown>): Promise<{ executionId?: string }> {
  if (!env.N8N_WEBHOOK_URL || !env.N8N_WEBHOOK_SECRET || !(await enabled('n8n'))) throw new Error('n8n is not configured (N8N_WEBHOOK_URL and N8N_WEBHOOK_SECRET are required).');
  const body = JSON.stringify(payload);
  const started = Date.now();
  const res = await fetch(env.N8N_WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-dulan-signature': signPayload(body, env.N8N_WEBHOOK_SECRET), 'x-dulan-timestamp': String(Date.now()) }, body, signal: AbortSignal.timeout(30_000) });
  const text = await res.text();
  await recordRun('n8n', 'webhook', res.ok ? 'ok' : 'error', { entityType: 'ai_generation', entityId: Number(payload.generationId), error: res.ok ? undefined : text.slice(0, 500), durationMs: Date.now() - started });
  if (!res.ok) throw new Error(`n8n webhook returned ${res.status}`);
  try { return JSON.parse(text); } catch { return {}; }
}

// ------------------------------------------------------------------ Meta Graph API publishing (Facebook Pages, Instagram Business)
export interface PublishResult { externalId: string; url: string | null }
export async function metaPublish(account: { platform: string; externalId: string | null; tokenCipher: string | null }, content: { caption: string; imageUrls: string[]; videoUrl?: string | null }): Promise<PublishResult> {
  if (!env.META_APP_ID || !(await enabled('meta'))) throw new Error('Meta integration is not configured.');
  if (!account.externalId || !account.tokenCipher) throw new Error('The social account is not connected (missing page/account ID or token).');
  const token = decrypt(account.tokenCipher, env.DATA_ENCRYPTION_KEY);
  const base = `https://graph.facebook.com/${env.META_GRAPH_VERSION}`;
  const proof = env.META_APP_SECRET ? `&appsecret_proof=${crypto.createHmac('sha256', env.META_APP_SECRET).update(token).digest('hex')}` : '';
  const post = async (path: string, params: Record<string, string>) => {
    const r = await fetch(`${base}/${path}?access_token=${encodeURIComponent(token)}${proof}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(60_000) });
    const j = (await r.json().catch(() => ({}))) as Record<string, any>;
    if (!r.ok || j.error) throw new Error(j.error?.message ?? `Graph API ${r.status}`);
    return j;
  };
  if (account.platform === 'facebook') {
    if (content.videoUrl) { const v = await post(`${account.externalId}/videos`, { file_url: content.videoUrl, description: content.caption }); return { externalId: v.id, url: `https://www.facebook.com/${v.id}` }; }
    if (content.imageUrls.length === 1) { const p = await post(`${account.externalId}/photos`, { url: content.imageUrls[0], caption: content.caption }); return { externalId: p.post_id ?? p.id, url: `https://www.facebook.com/${p.post_id ?? p.id}` }; }
    const media = [] as string[];
    for (const url of content.imageUrls) media.push((await post(`${account.externalId}/photos`, { url, published: 'false' })).id);
    const f = await post(`${account.externalId}/feed`, { message: content.caption, ...Object.fromEntries(media.map((m, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: m })])) });
    return { externalId: f.id, url: `https://www.facebook.com/${f.id}` };
  }
  if (account.platform === 'instagram') {
    let creation: string;
    if (content.videoUrl) creation = (await post(`${account.externalId}/media`, { media_type: 'REELS', video_url: content.videoUrl, caption: content.caption })).id;
    else if (content.imageUrls.length === 1) creation = (await post(`${account.externalId}/media`, { image_url: content.imageUrls[0], caption: content.caption })).id;
    else {
      const children = [] as string[];
      for (const url of content.imageUrls.slice(0, 10)) children.push((await post(`${account.externalId}/media`, { image_url: url, is_carousel_item: 'true' })).id);
      creation = (await post(`${account.externalId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: content.caption })).id;
    }
    const pub = await post(`${account.externalId}/media_publish`, { creation_id: creation });
    return { externalId: pub.id, url: null };
  }
  throw new Error(`Automatic publishing is not available for ${account.platform}; use the manual publishing workflow.`);
}

/** Short-lived signed URL so Meta can fetch an approved asset without making storage public. */
export function signedMediaToken(fileId: number, ttlSeconds = 3600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${fileId}.${exp}`;
  return `${payload}.${crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update(`media:${payload}`).digest('base64url')}`;
}
export function verifyMediaToken(token: string): number | null {
  const [id, exp, sig] = token.split('.');
  if (!id || !exp || !sig || Number(exp) < Date.now() / 1000) return null;
  const want = crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update(`media:${id}.${exp}`).digest('base64url');
  return timingSafeEqualStr(want, sig) ? Number(id) : null;
}

// ------------------------------------------------------------------ Google Calendar (company calendar, optional)
export async function googleCalendarInsert(event: { summary: string; description?: string; start: Date; end: Date; attendees?: string[] }): Promise<string | null> {
  const s = await secretsFor('google_calendar');
  const cfg = (await prisma.integrationSetting.findUnique({ where: { provider: 'google_calendar' } }))?.config as { calendarId?: string } | null;
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !s.refreshToken || !(await enabled('google_calendar'))) return null;
  const tok = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: s.refreshToken, grant_type: 'refresh_token' }) });
  const t = (await tok.json()) as { access_token?: string };
  if (!t.access_token) throw new Error('Google token refresh failed.');
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cfg?.calendarId ?? 'primary')}/events`, {
    method: 'POST', headers: { authorization: `Bearer ${t.access_token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ summary: event.summary, description: event.description, start: { dateTime: event.start.toISOString() }, end: { dateTime: event.end.toISOString() }, attendees: event.attendees?.map((email) => ({ email })) }),
  });
  const j = (await r.json()) as { id?: string; error?: { message?: string } };
  await recordRun('google_calendar', 'events.insert', r.ok ? 'ok' : 'error', { externalId: j.id, error: j.error?.message });
  if (!r.ok) throw new Error(j.error?.message ?? 'Calendar insert failed');
  return j.id ?? null;
}

// ------------------------------------------------------------------ status
export async function integrationStatus() {
  const rows = await prisma.integrationSetting.findMany();
  const row = (p: string) => rows.find((r) => r.provider === p);
  const item = (provider: string, label: string, configured: boolean, note: string) => ({ provider, label, configured, enabled: row(provider)?.enabled ?? configured, config: row(provider)?.config ?? {}, hasStoredSecrets: !!row(provider)?.secretBlob, note });
  return [
    item('email', 'Email (SMTP)', !!env.SMTP_HOST, 'Without SMTP, emails are queued in the outbox and not sent.'),
    item('anthropic', 'Claude API', !!env.ANTHROPIC_API_KEY || !!row('anthropic')?.secretBlob, 'Text only: research synthesis, strategy, concepts, captions, scripts, design prompts. It does not produce finished images.'),
    item('n8n', 'n8n automation', !!env.N8N_WEBHOOK_URL && !!env.N8N_WEBHOOK_SECRET, 'Signed webhooks out; signed callbacks in. Image generation is done by the image service configured inside n8n.'),
    item('meta', 'Meta Graph API (Facebook / Instagram)', !!env.META_APP_ID, 'Requires an approved Meta app and page/IG business tokens per connected account. Other platforms use manual publishing.'),
    item('google_calendar', 'Google Calendar', !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET, 'Pushes meetings to a company calendar after OAuth consent.'),
    item('storage', 'Cloud file storage (S3-compatible)', env.STORAGE_DRIVER === 's3', 'Default is private local storage.'),
  ];
}

export async function testIntegration(provider: string): Promise<{ ok: boolean; message: string }> {
  try {
    if (provider === 'anthropic') { const r = await claudeComplete('Reply with the single word OK.', 'Connection test', 5); return { ok: /ok/i.test(r.text), message: `Model ${r.model} responded.` }; }
    if (provider === 'email') { if (!env.SMTP_HOST) return { ok: false, message: 'SMTP_HOST is not set.' }; transport ??= nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined }); await transport.verify(); return { ok: true, message: 'SMTP connection verified.' }; }
    if (provider === 'n8n') { await triggerN8n({ type: 'ping', generationId: 0, at: new Date().toISOString() }); return { ok: true, message: 'Webhook accepted the signed test request.' }; }
    if (provider === 'meta') { if (!env.META_APP_ID) return { ok: false, message: 'META_APP_ID is not set.' }; const r = await fetch(`https://graph.facebook.com/${env.META_GRAPH_VERSION}/${env.META_APP_ID}?fields=id,name&access_token=${env.META_APP_ID}|${env.META_APP_SECRET}`); return { ok: r.ok, message: r.ok ? 'App credentials accepted.' : `Graph API returned ${r.status}.` }; }
    return { ok: false, message: 'No automated test for this integration.' };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

export const n8nCallbackHash = sha256;
