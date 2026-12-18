export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.trim().replace(/\D/g, '');
  if (!digits) return null;

  let normalized: string;
  if (digits.startsWith('0')) {
    normalized = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    normalized = `62${digits}`;
  } else if (digits.startsWith('62')) {
    normalized = digits;
  } else {
    return null;
  }

  if (normalized.length < 8 || normalized.length > 15) {
    return null;
  }
  return normalized;
}

export function toChatId(phone: string): string {
  return `${phone}@c.us`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 5) {
    return '****';
  }
  return `${digits.slice(0, 2)}****${digits.slice(-3)}`;
}
