import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';

import { createClient } from '@/utils/supabase/server';

function logoutErrorResponse() {
  return NextResponse.json(
    { error: 'No pudimos cerrar la sesión. Intentá nuevamente.' },
    { status: 500 },
  );
}

export async function POST(request: NextRequest) {
  try {
    const supabase = createClient(await cookies());
    const { data, error: claimsError } = await supabase.auth.getClaims();

    if (claimsError) {
      return logoutErrorResponse();
    }

    if (!data?.claims) {
      return NextResponse.redirect(new URL('/login', request.url), 302);
    }

    const { error } = await supabase.auth.signOut({ scope: 'local' });

    if (error) {
      return logoutErrorResponse();
    }
  } catch {
    return logoutErrorResponse();
  }

  revalidatePath('/', 'layout');
  return NextResponse.redirect(new URL('/login', request.url), 302);
}
