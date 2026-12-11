'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { createClient } from '@/utils/supabase/server';

export type LoginFormState = {
  email: string;
  error: string | null;
};

const PUBLIC_ROUTES = new Set(['/login', '/activate']);
const DEFAULT_AUTHENTICATED_PATH = '/';
const SIGNOUT_PATH = '/auth/signout';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

const INVALID_CREDENTIALS_MESSAGE = 'Email o contraseña incorrectos';
const GENERIC_LOGIN_MESSAGE = 'No pudimos iniciar sesión. Intentá nuevamente.';

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || (code >= 127 && code <= 159);
  });
}

function sanitizeNextPath(next: FormDataEntryValue | null): string {
  if (
    typeof next !== 'string' ||
    !next.startsWith('/') ||
    next.startsWith('//') ||
    next.includes('\\') ||
    hasControlCharacters(next)
  ) {
    return DEFAULT_AUTHENTICATED_PATH;
  }

  const internalOrigin = 'https://opendaycare.local';

  try {
    const destination = new URL(next, internalOrigin);

    if (destination.origin !== internalOrigin) {
      return DEFAULT_AUTHENTICATED_PATH;
    }

    const normalizedPathname = destination.pathname.replace(/\/+$/, '') || '/';

    if (
      PUBLIC_ROUTES.has(normalizedPathname) ||
      normalizedPathname === SIGNOUT_PATH
    ) {
      return DEFAULT_AUTHENTICATED_PATH;
    }

    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return DEFAULT_AUTHENTICATED_PATH;
  }
}

export async function login(
  _previousState: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const emailInput = formData.get('email');
  const passwordInput = formData.get('password');
  const email = typeof emailInput === 'string' ? emailInput.trim() : '';

  if (typeof emailInput !== 'string' || typeof passwordInput !== 'string') {
    return {
      email,
      error: 'Ingresá un email válido y tu contraseña.',
    };
  }

  if (!email || !passwordInput) {
    return {
      email,
      error: 'Completá tu email y contraseña.',
    };
  }

  if (!EMAIL_PATTERN.test(email)) {
    return {
      email,
      error: 'Ingresá un email válido.',
    };
  }

  try {
    const supabase = createClient(await cookies());
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: passwordInput,
    });

    if (error) {
      return {
        email,
        error:
          error.code === 'invalid_credentials'
            ? INVALID_CREDENTIALS_MESSAGE
            : GENERIC_LOGIN_MESSAGE,
      };
    }
  } catch {
    return {
      email,
      error: GENERIC_LOGIN_MESSAGE,
    };
  }

  const destination = sanitizeNextPath(formData.get('next'));

  revalidatePath('/', 'layout');
  redirect(destination);
}
