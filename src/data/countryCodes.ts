export type CountryCode = {
  iso: string;
  name: string;
  dialCode: string;
  flag: string;
};

const PRIORITY_ISO = ['AU', 'IN', 'US'] as const;

const ALL_COUNTRIES: CountryCode[] = [
  { iso: 'IN', name: 'India', dialCode: '+91', flag: '🇮🇳' },
  { iso: 'AU', name: 'Australia', dialCode: '+61', flag: '🇦🇺' },
  { iso: 'US', name: 'United States', dialCode: '+1', flag: '🇺🇸' },
  { iso: 'GB', name: 'United Kingdom', dialCode: '+44', flag: '🇬🇧' },
  { iso: 'CA', name: 'Canada', dialCode: '+1', flag: '🇨🇦' },
  { iso: 'NZ', name: 'New Zealand', dialCode: '+64', flag: '🇳🇿' },
  { iso: 'SG', name: 'Singapore', dialCode: '+65', flag: '🇸🇬' },
  { iso: 'AE', name: 'United Arab Emirates', dialCode: '+971', flag: '🇦🇪' },
  { iso: 'DE', name: 'Germany', dialCode: '+49', flag: '🇩🇪' },
  { iso: 'FR', name: 'France', dialCode: '+33', flag: '🇫🇷' },
  { iso: 'IT', name: 'Italy', dialCode: '+39', flag: '🇮🇹' },
  { iso: 'ES', name: 'Spain', dialCode: '+34', flag: '🇪🇸' },
  { iso: 'NL', name: 'Netherlands', dialCode: '+31', flag: '🇳🇱' },
  { iso: 'CH', name: 'Switzerland', dialCode: '+41', flag: '🇨🇭' },
  { iso: 'SE', name: 'Sweden', dialCode: '+46', flag: '🇸🇪' },
  { iso: 'NO', name: 'Norway', dialCode: '+47', flag: '🇳🇴' },
  { iso: 'DK', name: 'Denmark', dialCode: '+45', flag: '🇩🇰' },
  { iso: 'IE', name: 'Ireland', dialCode: '+353', flag: '🇮🇪' },
  { iso: 'ZA', name: 'South Africa', dialCode: '+27', flag: '🇿🇦' },
  { iso: 'JP', name: 'Japan', dialCode: '+81', flag: '🇯🇵' },
  { iso: 'KR', name: 'South Korea', dialCode: '+82', flag: '🇰🇷' },
  { iso: 'CN', name: 'China', dialCode: '+86', flag: '🇨🇳' },
  { iso: 'HK', name: 'Hong Kong', dialCode: '+852', flag: '🇭🇰' },
  { iso: 'MY', name: 'Malaysia', dialCode: '+60', flag: '🇲🇾' },
  { iso: 'TH', name: 'Thailand', dialCode: '+66', flag: '🇹🇭' },
  { iso: 'ID', name: 'Indonesia', dialCode: '+62', flag: '🇮🇩' },
  { iso: 'PH', name: 'Philippines', dialCode: '+63', flag: '🇵🇭' },
  { iso: 'VN', name: 'Vietnam', dialCode: '+84', flag: '🇻🇳' },
  { iso: 'BR', name: 'Brazil', dialCode: '+55', flag: '🇧🇷' },
  { iso: 'MX', name: 'Mexico', dialCode: '+52', flag: '🇲🇽' },
  { iso: 'AR', name: 'Argentina', dialCode: '+54', flag: '🇦🇷' },
  { iso: 'SA', name: 'Saudi Arabia', dialCode: '+966', flag: '🇸🇦' },
  { iso: 'QA', name: 'Qatar', dialCode: '+974', flag: '🇶🇦' },
  { iso: 'KW', name: 'Kuwait', dialCode: '+965', flag: '🇰🇼' },
  { iso: 'BD', name: 'Bangladesh', dialCode: '+880', flag: '🇧🇩' },
  { iso: 'PK', name: 'Pakistan', dialCode: '+92', flag: '🇵🇰' },
  { iso: 'LK', name: 'Sri Lanka', dialCode: '+94', flag: '🇱🇰' },
  { iso: 'NP', name: 'Nepal', dialCode: '+977', flag: '🇳🇵' },
];

export const COUNTRY_CODES: CountryCode[] = [
  ...PRIORITY_ISO.map((iso) => ALL_COUNTRIES.find((c) => c.iso === iso)!),
  ...ALL_COUNTRIES.filter((c) => !PRIORITY_ISO.includes(c.iso as (typeof PRIORITY_ISO)[number])).sort(
    (a, b) => a.name.localeCompare(b.name),
  ),
];

export const DEFAULT_COUNTRY_CODE = '+61';
export const DEFAULT_COUNTRY_ISO = 'AU';

export function findCountryByDialCode(dialCode: string): CountryCode | undefined {
  return COUNTRY_CODES.find((country) => country.dialCode === dialCode);
}

export function findCountryByIso(iso: string): CountryCode | undefined {
  return COUNTRY_CODES.find((country) => country.iso === iso);
}

/**
 * E.164 from a dial code and what the person typed: `+61` + `0412 228 301` → `+61412228301`.
 * The national trunk 0 is dropped (never `+610…`), and a number typed with its own
 * country code is not doubled.
 */
export function formatMobileWithCountryCode(dialCode: string, nationalNumber: string): string {
  const code = (dialCode.startsWith('+') ? dialCode : `+${dialCode}`).replace(/[^+\d]/g, '');
  const codeDigits = code.slice(1);
  let digits = nationalNumber.replace(/\D/g, '');
  if (nationalNumber.trim().startsWith('+') && digits.startsWith(codeDigits)) digits = digits.slice(codeDigits.length);
  // Italy keeps its leading 0 after the country code; everywhere else it is a trunk prefix.
  if (codeDigits !== '39') digits = digits.replace(/^0+/, '');
  return `${code}${digits}`;
}

/** Australian numbers in their usual groups: `0412 228 301`, `02 9123 4567`. */
function groupAustralian(national: string): string {
  if (national.length !== 10) return national;
  if (national.startsWith('04') || national.startsWith('1')) {
    return `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`;
  }
  return `${national.slice(0, 2)} ${national.slice(2, 6)} ${national.slice(6)}`;
}

/**
 * A phone number as people read it: Australian numbers as `0412 228 301` (never with
 * `+61` and a 0), others without their country code. Fixes numbers saved as `+610…`.
 */
export function formatPhoneForDisplay(raw: string | null | undefined): string {
  const national = formatMobileForDisplay(raw);
  if (!/^\d+$/.test(national)) return national;
  const digits = String(raw ?? '').replace(/\D/g, '');
  const isAustralian = digits.startsWith('61') || (national.startsWith('0') && national.length === 10);
  return isAustralian ? groupAustralian(national) : national;
}

/** A number for `tel:` / `sms:` links: E.164 for Australian numbers, else the digits as given. */
export function phoneForDialing(raw: string | null | undefined): string {
  const trimmed = String(raw ?? '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('61') && digits.length >= 10) return `+61${digits.slice(2).replace(/^0+/, '')}`;
  return trimmed.replace(/[^+\d]/g, '');
}

/**
 * Display phones without country code. Australian numbers become `04XXXXXXXX`.
 * Handles both E.164 (`+61412228301`) and local-with-zero-after-code (`+610412228301`).
 */
export function formatMobileForDisplay(raw: string | null | undefined): string {
  if (raw == null) return '';
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '-') return trimmed;

  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return trimmed;

  if (digits.startsWith('61') && digits.length >= 10) {
    const national = digits.slice(2);
    return national.startsWith('0') ? national : `0${national}`;
  }

  if (digits.startsWith('91') && digits.length >= 12) {
    return digits.slice(2);
  }

  if (digits.startsWith('1') && digits.length === 11) {
    return digits.slice(1);
  }

  if (digits.startsWith('44') && digits.length >= 12) {
    const national = digits.slice(2);
    return national.startsWith('0') ? national : `0${national}`;
  }

  return digits;
}

export type SignupMobileFields = {
  mobile: string;
  mobileCountryCode: string;
};

/** Backend DTOs only accept `mobile` / `mobileNumber` — send full E.164 (e.g. +919876543210). */
export function appendSignupMobileFields(
  form: FormData,
  fields: SignupMobileFields,
  mobileFieldName: 'mobile' | 'mobileNumber' = 'mobile',
) {
  const digits = fields.mobile.replace(/\D/g, '');
  if (!digits) return;
  form.append(
    mobileFieldName,
    formatMobileWithCountryCode(fields.mobileCountryCode, fields.mobile),
  );
}
