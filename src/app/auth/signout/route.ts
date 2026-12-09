import { revalidatePath } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

export async function POST(request: NextRequest) {
  if (isSupabaseConfigured && process.env.NEXT_PUBLIC_USE_MOCK_DATA !== 'true') {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      await supabase.auth.signOut();
    }
  }

  revalidatePath('/', 'layout');
  const redirectUrl = new URL('/login', request.url);
  const response = NextResponse.redirect(redirectUrl, { status: 302 });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
