export type AppStage = 'upload' | 'workspace' | 'processing' | 'done';

export type SplitMode = 'range' | 'extract';
export type RangeSubMode = 'custom' | 'fixed';
export type ExtractSubMode = 'all' | 'select';

export interface PageRange {
  id: string;
  from: string;
  to: string;
}

export interface ResolvedGroup {
  id: string;
  label: string;
  pages: number[];
  colorIndex: number;
}

export interface SplitResultFile {
  id: string;
  name: string;
  pageCount: number;
  pageSummary: string;
  size: number;
  bytes: Uint8Array;
}

export interface PdfDocumentMeta {
  fileName: string;
  baseName: string;
  fileSize: number;
  totalPages: number;
  bytes: Uint8Array;
}
