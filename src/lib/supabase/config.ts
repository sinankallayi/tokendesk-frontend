const DEFAULT_PRODUCTION_SUPABASE_URL =
  'https://pjicykkiumubpppfmshk.supabase.co';
const DEFAULT_PRODUCTION_SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_VH8SvbrjKCbtwFf9uVPTrw_prMcwDTQ';

function cleanUrl(raw?: string): string {
  const value = raw?.trim() ?? '';
  if (!value || value.includes('your-project-id')) {
    return '';
  }
  return value.replace(/\/+$/, '');
}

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

export const supabaseUrl =
  cleanUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
  DEFAULT_PRODUCTION_SUPABASE_URL;

export const supabasePublicKey =
  cleanKey(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
  cleanKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
  DEFAULT_PRODUCTION_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured: boolean =
  Boolean(supabaseUrl) && Boolean(supabasePublicKey);

export const isLiveAuthEnabled: boolean =
  isSupabaseConfigured && process.env.NEXT_PUBLIC_USE_MOCK_DATA !== 'true';
