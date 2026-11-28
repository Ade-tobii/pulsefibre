export const MB = 1024 * 1024;
export const GB = 1024 * MB;

export const mbToBytes = (mb) => (mb == null ? null : Number(mb) * MB);

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= GB) return `${(n / GB).toFixed(n >= 10 * GB ? 0 : 1)}GB`;
  if (n >= MB) return `${Math.round(n / MB)}MB`;
  return `${Math.round(n / 1024)}KB`;
}

export const formatNaira = (n) => `₦${Number(n).toLocaleString('en-NG')}`;

/** Nigerian numbers → international format without "+", as wa.me expects. */
export function toIntlPhone(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('234')) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `234${digits.slice(1)}`;
  if (digits.length === 10) return `234${digits}`;
  return digits;
}

export function whatsappLink(phone, text) {
  const intl = toIntlPhone(phone);
  if (!intl) return null;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

export function formatDateTime(date, timeZone) {
  return new Intl.DateTimeFormat('en-NG', {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(date));
}

/** "1w2d3h4m5s" (RouterOS uptime) → seconds */
export function parseRouterOsDuration(value) {
  if (!value) return 0;
  const units = { w: 604800, d: 86400, h: 3600, m: 60, s: 1 };
  let total = 0;
  for (const [, num, unit] of String(value).matchAll(/(\d+)([wdhms])/g)) total += Number(num) * units[unit];
  // Newer RouterOS may also print "hh:mm:ss" after days, e.g. "2d03:04:05"
  const clock = String(value).match(/(\d+):(\d{2}):(\d{2})$/);
  if (clock) total += Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  return total;
}

export function normalizeMac(mac) {
  const hex = String(mac ?? '')
    .replace(/[^0-9a-fA-F]/g, '')
    .toUpperCase();
  if (hex.length !== 12) return null;
  return hex.match(/.{2}/g).join(':');
}
