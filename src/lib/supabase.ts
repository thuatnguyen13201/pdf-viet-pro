import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function stripQuotesAndTrim(value: string | undefined): string {
  if (!value) return '';
  let cleaned = value.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function normalizeSupabaseUrl(raw: string): {
  origin: string;
  error: string | null;
} {
  if (!raw) return { origin: '', error: null };

  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;

  try {
    const parsed = new URL(withProtocol);

    // Handle accidental Supabase Dashboard URL:
    // https://supabase.com/dashboard/project/<ref>/...
    if (parsed.hostname === 'supabase.com') {
      const match = parsed.pathname.match(/\/project\/([a-z0-9]+)/i);
      if (match?.[1]) {
        return {
          origin: `https://${match[1]}.supabase.co`,
          error: null,
        };
      }
      return {
        origin: '',
        error:
          'VITE_SUPABASE_URL đang là link Dashboard (supabase.com), vui lòng dùng Project URL dạng https://<project-ref>.supabase.co trong Project Settings → API.',
      };
    }

    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') {
      return {
        origin: '',
        error: 'VITE_SUPABASE_URL phải bắt đầu bằng https://',
      };
    }

    // Strip any accidental extra path like /auth/v1/callback or /rest/v1
    return {
      origin: parsed.origin,
      error: null,
    };
  } catch {
    return {
      origin: '',
      error:
        'VITE_SUPABASE_URL không đúng định dạng URL (ví dụ đúng: https://xyzcompany.supabase.co).',
    };
  }
}

const rawUrl = stripQuotesAndTrim(
  import.meta.env.VITE_SUPABASE_URL as string | undefined
);
const rawAnonKey = stripQuotesAndTrim(
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
);

export const ADMIN_ALIAS_EMAIL =
  stripQuotesAndTrim(import.meta.env.VITE_ADMIN_EMAIL as string | undefined) ||
  'admin@pdfvietpro.vn';

const normalizedUrl = normalizeSupabaseUrl(rawUrl);

let configError: string | null = normalizedUrl.error;
if (!configError && rawUrl && !rawAnonKey) {
  configError =
    'Thiếu biến môi trường VITE_SUPABASE_ANON_KEY (anon public key trong Supabase → Project Settings → API).';
} else if (!configError && !rawUrl && rawAnonKey) {
  configError =
    'Thiếu biến môi trường VITE_SUPABASE_URL (Project URL dạng https://<ref>.supabase.co).';
} else if (!configError && rawAnonKey.startsWith('http')) {
  configError =
    'Bạn đang dán nhầm URL vào biến VITE_SUPABASE_ANON_KEY. Hãy dán khóa anon public (chuỗi dài bắt đầu bằng eyJ... hoặc sb_publishable_...).';
}

export const supabaseConfigError: string | null = configError;

export const isSupabaseConfigured =
  !supabaseConfigError &&
  normalizedUrl.origin.length > 0 &&
  rawAnonKey.length > 20;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(normalizedUrl.origin, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
