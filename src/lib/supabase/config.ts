const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';

function cleanKey(raw?: string): string {
  const value = raw?.trim() ?? '';
  if (
    !value ||
    value.includes('your_key_here') ||
    value.includes('your-anon-public-key')
  ) {
    return '';
  }
  return value;
}

export const supabaseUrl = rawUrl;

export const supabasePublicKey =
  cleanKey(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
  cleanKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export const isSupabaseConfigured: boolean =
  Boolean(supabaseUrl) &&
  Boolean(supabasePublicKey) &&
  !supabaseUrl.includes('your-project-id');

export const isLiveAuthEnabled: boolean =
  isSupabaseConfigured && process.env.NEXT_PUBLIC_USE_MOCK_DATA !== 'true';
