export type UserRole = 'Estudiante' | 'Docente';

export const CAREERS = [
  'Enfermería',
  'Farmacia',
  'Fisioterapia',
  'Laboratorio',
] as const;

export type CareerName = (typeof CAREERS)[number];

export const PROFILE_CAREERS = [...CAREERS, 'Otra'] as const;

export const STICKER_OPTIONS = [
  'Sobreviviendo a anatomía',
  'Modo prácticas ON',
  'Profe, ¿entra en el examen?',
  'Clase de química',
  'Tarea de matemáticas',
  'Café para la guardia',
  '¡Fuerza Carrión!',
] as const;

export type UserProfile = {
  id: string;
  full_name: string;
  role: UserRole;
  student_code: string;
  contact_info: string;
  career: string;
  is_founder?: boolean;
  created_at?: string;
};

export const INSTITUTION_CODE_ERROR =
  'Acceso exclusivo para estudiantes y docentes del Instituto Carrión';

const PHONE_9_DIGITS_REGEX = /^9\d{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INSTITUTION_CODE_REGEX = /^[A-Z0-9]{7,10}$/;

/** Strip spaces and hyphens from a potential 9-digit phone input. */
export function extractNineDigitPhone(rawInput: string): string | null {
  const compact = rawInput.replace(/[\s-]+/g, '');
  return PHONE_9_DIGITS_REGEX.test(compact) ? compact : null;
}

/**
 * Converts a 9-digit Peruvian phone number (9XXXXXXXX) into
 * `9XXXXXXXX@carrion.edu.pe` for Supabase Auth; otherwise returns lowercase email.
 */
export function normalizeAuthEmail(rawInput: string): string {
  const phone = extractNineDigitPhone(rawInput);
  if (phone) {
    return `${phone}@carrion.edu.pe`;
  }
  return rawInput.trim().toLowerCase();
}

export function isValidContactInput(rawInput: string): boolean {
  if (extractNineDigitPhone(rawInput)) {
    return true;
  }
  return EMAIL_REGEX.test(rawInput.trim());
}

/**
 * Validates the Instituto Carrión student/teacher code (7 to 10 alphanumeric chars).
 */
export function validateInstitutionalCode(rawCode: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = rawCode.trim().toUpperCase().replace(/\s+/g, '');
  if (!normalized || !INSTITUTION_CODE_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: INSTITUTION_CODE_ERROR,
    };
  }
  return { valid: true, normalized };
}

/**
 * Determines whether the profile/credentials belong to founder Fredy Silva
 * so he automatically receives the golden "Fundador" badge and Admin Monitor access.
 */
export function isFounderAccount(input: {
  email?: string | null;
  contact_info?: string | null;
  student_code?: string | null;
  is_founder?: boolean | null;
}): boolean {
  if (input.is_founder) return true;

  const code = (input.student_code ?? '').trim().toUpperCase();
  if (
    code === 'FREDY' ||
    code.startsWith('FREDY') ||
    code.startsWith('FSILVA') ||
    code.startsWith('FUNDADOR')
  ) {
    return true;
  }

  const candidates = [input.email, input.contact_info]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.trim().toLowerCase());

  return candidates.some((value) => {
    const localPart = value.split('@')[0] ?? value;
    const hasFredyAndSilva =
      (value.includes('fredy') && value.includes('silva')) ||
      localPart === 'fsilva' ||
      localPart === 'fredysilva' ||
      localPart === 'fredy.silva' ||
      localPart === 'fredy_silva' ||
      value === 'fredy@carrion.edu.pe';
    return hasFredyAndSilva;
  });
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function formatRelativeTime(isoDate?: string): string {
  if (!isoDate) return 'Ahora';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'Ahora';
  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 60) return 'Ahora';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `Hace ${diffMinutes} min`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  return date.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
}
