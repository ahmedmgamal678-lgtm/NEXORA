import { q } from './db';
export type WorkspaceSettings = { currency: string; timezone: string; dateFormat: string };
export async function getWorkspaceSettings(): Promise<WorkspaceSettings> {
  const rows = await q("select key,value from app_settings where key in ('company','preferences')");
  const values = Object.fromEntries(rows.map((r: any) => [r.key, r.value || {}]));
  return {
    currency: ['EGP','USD','EUR','SAR','AED'].includes(values.company?.currency) ? values.company.currency : 'EGP',
    timezone: ['Africa/Cairo','UTC','Europe/London','Asia/Riyadh','Asia/Dubai'].includes(values.company?.timezone) ? values.company.timezone : 'Africa/Cairo',
    dateFormat: ['DD/MM/YYYY','MM/DD/YYYY','YYYY-MM-DD'].includes(values.preferences?.date_format) ? values.preferences.date_format : 'DD/MM/YYYY',
  };
}
export function formatMoney(value: unknown, currency: string) {
  return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value || 0));
}
export function formatDate(value: string | Date | null | undefined, settings: WorkspaceSettings) {
  if (!value) return '—';
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: settings.timezone, day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  if (settings.dateFormat === 'YYYY-MM-DD') return new Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  if (settings.dateFormat === 'MM/DD/YYYY') return parts.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$2/$1/$3');
  return parts;
}
