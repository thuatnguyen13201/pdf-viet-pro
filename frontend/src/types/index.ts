export interface ApiEnvelope<T> {
  success: boolean;
  message?: string | null;
  data?: T | null;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  is_verified: boolean;
  is_active: boolean;
  roles: string[];
  created_at: string;
}

export interface AuthTokenData {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: UserProfile;
}

export interface GuestSessionData {
  guest_session_id: string;
  daily_usage_count: number;
  daily_limit: number;
  remaining_quota: number;
  expires_at: string;
  session_token?: string | null;
}

export interface ToolItem {
  tool_number: number;
  slug: string;
  name: string;
  description: string;
  category_slug: string;
  category_name: string;
  status: "active" | "planned" | "maintenance";
  is_popular: boolean;
  is_guest_allowed: boolean;
  href: string;
}

export interface ToolCategory {
  slug: string;
  name: string;
  description: string;
  tool_count: number;
  tools: ToolItem[];
}

export interface ToolCatalog {
  total_tools: number;
  active_tools: number;
  categories: ToolCategory[];
}

export interface CitationItem {
  page_number: number;
  quote_excerpt: string;
  relevance_score: number;
}

export interface GeminiPdfAnalysis {
  answer_markdown: string;
  has_sufficient_info: boolean;
  detected_language: string;
  citations: CitationItem[];
}

export type AiTaskType = "summary" | "qa" | "translate_en_vi" | "translate_vi_en";

export interface PdfAnalyzeResult {
  conversation_id: string;
  message_id: string;
  filename: string;
  page_count: number;
  task_type: AiTaskType;
  model_used: string;
  interaction_id?: string | null;
  analysis: GeminiPdfAnalysis;
  total_tokens: number;
  created_at: string;
}

export interface PdfTriageResult {
  filename: string;
  page_count: number;
  is_scanned_pdf: boolean;
  is_scanned_confidence: number;
  has_dense_tables: boolean;
  has_dense_tables_confidence: number;
  contains_sensitive_info: boolean;
  contains_sensitive_info_confidence: number;
  recommended_tools: string[];
  model_used: string;
}

export interface PdfProcessResult {
  job_id: string;
  tool_slug: string;
  tool_name: string;
  status: string;
  input_filename: string;
  output_file_id: string;
  output_filename: string;
  output_mime_type: string;
  input_size_bytes: number;
  output_size_bytes: number;
  size_reduction_percent: number;
  size_reduced: boolean;
  input_page_count?: number | null;
  output_page_count?: number | null;
  download_url: string;
  message: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface HistoryItem {
  id: string;
  job_id?: string | null;
  tool_slug: string;
  action_summary: string;
  status: string;
  output_file_id?: string | null;
  output_filename?: string | null;
  download_url?: string | null;
  created_at: string;
}
