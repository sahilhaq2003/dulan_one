/**
 * Reference data with deterministic IDs. The application seed and the legacy
 * migration both use these IDs, so running either (or both, in any order) is
 * idempotent.
 */
import { DEFAULT_ROLES } from './rbac.js';
import { DEFAULT_PIPELINE } from './sales.js';
import { DEFAULT_CONTENT_TYPES } from './social.js';

/** Categories named in the specification plus those found in the legacy catalogue. */
export const DEFAULT_SERVICE_CATEGORIES = [
  'Software development',
  'Website development',
  'Social media marketing',
  'Digital marketing',
  'Business management systems',
  'Automation solutions',
  'E-commerce',
  'Other custom services',
] as const;

/** Legacy `service_category` values → category name. */
export const LEGACY_CATEGORY_MAP: Record<string, string> = {
  Systems: 'Business management systems',
  Website: 'Website development',
  'Social media': 'Social media marketing',
  'E-commerce': 'E-commerce',
};

export const DEFAULT_DEPARTMENTS = [
  'Management', 'Marketing', 'Sales', 'Software Development', 'UI/UX and Graphic Design', 'Finance', 'Human Resources', 'Administration', 'Customer Support',
] as const;

export const roleId = (key: string): number => {
  const i = DEFAULT_ROLES.findIndex((r) => r.key === key);
  if (i < 0) throw new Error(`Unknown role ${key}`);
  return i + 1;
};
export const stageId = (key: string): number => DEFAULT_PIPELINE.findIndex((s) => s.key === key) + 1;
export const contentTypeId = (key: string): number => {
  const i = DEFAULT_CONTENT_TYPES.findIndex((c) => c.key === key);
  if (i < 0) throw new Error(`Unknown content type ${key}`);
  return i + 1;
};
export const serviceCategoryId = (name: string): number => {
  const i = (DEFAULT_SERVICE_CATEGORIES as readonly string[]).indexOf(name);
  if (i < 0) throw new Error(`Unknown service category ${name}`);
  return i + 1;
};
