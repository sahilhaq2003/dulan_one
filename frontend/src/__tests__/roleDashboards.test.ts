import { describe, it, expect } from 'vitest';
import { scopeFor, DEFAULT_ROLES, expandGrants } from '@dulan/domain';
import { defaultDashboard } from '@/pages/roleDashboards';

const canFor = (roleKey: string) => {
  const grants = expandGrants(DEFAULT_ROLES.find((r) => r.key === roleKey)!);
  return (p: string) => scopeFor({ id: 1, grants }, p) !== null;
};

describe('role dashboards', () => {
  it.each([
    ['finance_officer', 'finance'], ['sales_manager', 'sales'], ['sales_executive', 'sales'], ['marketing_manager', 'marketing'],
    ['graphic_designer', 'marketing'], ['project_manager', 'projects'], ['department_manager', 'projects'], ['hr_officer', 'hr'],
    ['director', 'company'], ['super_admin', 'company'], ['employee', 'workspace'], ['intern', 'workspace'],
  ])('%s lands on the %s dashboard', (role, kind) => {
    expect(defaultDashboard(role, canFor(role))).toBe(kind);
  });
  it('falls back to a permitted dashboard for unknown roles', () => {
    expect(defaultDashboard('custom_role', (p) => p === 'finance.view')).toBe('finance');
  });
});
