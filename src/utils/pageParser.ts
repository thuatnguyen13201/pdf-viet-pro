import type {
  ExtractSubMode,
  PageRange,
  RangeSubMode,
  ResolvedGroup,
  SplitMode,
} from '../types/pdf';

export interface RangeColorTheme {
  border: string;
  bg: string;
  badgeBg: string;
  badgeText: string;
  dot: string;
  ring: string;
}

export const RANGE_COLOR_THEMES: RangeColorTheme[] = [
  {
    border: 'border-rose-300/90',
    bg: 'bg-rose-50/45',
    badgeBg: 'bg-rose-100',
    badgeText: 'text-rose-700',
    dot: 'bg-[#E5322D]',
    ring: 'ring-rose-200',
  },
  {
    border: 'border-indigo-300/90',
    bg: 'bg-indigo-50/45',
    badgeBg: 'bg-indigo-100',
    badgeText: 'text-indigo-700',
    dot: 'bg-indigo-600',
    ring: 'ring-indigo-200',
  },
  {
    border: 'border-emerald-300/90',
    bg: 'bg-emerald-50/45',
    badgeBg: 'bg-emerald-100',
    badgeText: 'text-emerald-700',
    dot: 'bg-emerald-600',
    ring: 'ring-emerald-200',
  },
  {
    border: 'border-amber-300/90',
    bg: 'bg-amber-50/45',
    badgeBg: 'bg-amber-100',
    badgeText: 'text-amber-800',
    dot: 'bg-amber-500',
    ring: 'ring-amber-200',
  },
  {
    border: 'border-violet-300/90',
    bg: 'bg-violet-50/45',
    badgeBg: 'bg-violet-100',
    badgeText: 'text-violet-700',
    dot: 'bg-violet-600',
    ring: 'ring-violet-200',
  },
  {
    border: 'border-cyan-300/90',
    bg: 'bg-cyan-50/45',
    badgeBg: 'bg-cyan-100',
    badgeText: 'text-cyan-700',
    dot: 'bg-cyan-600',
    ring: 'ring-cyan-200',
  },
];

export function getRangeTheme(index: number): RangeColorTheme {
  return RANGE_COLOR_THEMES[index % RANGE_COLOR_THEMES.length];
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatPageListSummary(pages: number[]): string {
  if (pages.length === 0) return '';
  if (pages.length === 1) return `Trang ${pages[0]}`;
  return `Trang ${formatPagesToInput(pages)}`;
}

/**
 * Converts sorted/arbitrary page numbers into compact notation, e.g. [1, 3, 4, 5, 6] -> "1, 3-5, 6".
 */
export function formatPagesToInput(pages: number[]): string {
  const uniqueSorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  if (uniqueSorted.length === 0) return '';

  const segments: string[] = [];
  let start = uniqueSorted[0];
  let prev = uniqueSorted[0];

  for (let i = 1; i < uniqueSorted.length; i++) {
    const curr = uniqueSorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      segments.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = curr;
      prev = curr;
    }
  }
  segments.push(start === prev ? `${start}` : `${start}-${prev}`);
  return segments.join(', ');
}

/**
 * Parses flexible extract syntax like "1, 3-5, 6" and validates against totalPages.
 */
export function parseExtractInput(
  input: string,
  totalPages: number
): { pages: number[]; error: string | null } {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      pages: [],
      error: 'Vui lòng nhập hoặc chọn ít nhất 1 trang cần trích xuất.',
    };
  }

  const tokens = trimmed
    .split(/[,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  if (tokens.length === 0) {
    return {
      pages: [],
      error: 'Vui lòng nhập hoặc chọn ít nhất 1 trang cần trích xuất.',
    };
  }

  const pageSet = new Set<number>();

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const page = Number(token);
      if (page < 1) {
        return { pages: [], error: 'Số trang phải lớn hơn hoặc bằng 1.' };
      }
      if (page > totalPages) {
        return {
          pages: [],
          error: `Số trang ${page} vượt quá tổng số trang (${totalPages}).`,
        };
      }
      pageSet.add(page);
      continue;
    }

    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1) {
        return { pages: [], error: 'Số trang phải lớn hơn hoặc bằng 1.' };
      }
      if (start > totalPages || end > totalPages) {
        return {
          pages: [],
          error: `Khoảng ${start}-${end} vượt quá tổng số trang (${totalPages}).`,
        };
      }
      if (start > end) {
        return {
          pages: [],
          error: `Khoảng trang ${start}-${end} không hợp lệ (trang bắt đầu lớn hơn trang kết thúc).`,
        };
      }
      for (let p = start; p <= end; p++) {
        pageSet.add(p);
      }
      continue;
    }

    return {
      pages: [],
      error: `Cú pháp "${token}" không hợp lệ. Ví dụ đúng: 1, 3-5, 6`,
    };
  }

  const pages = Array.from(pageSet).sort((a, b) => a - b);
  return { pages, error: null };
}

export interface CustomRangeValidation {
  perRangeErrors: Record<string, string>;
  globalError: string | null;
  isValid: boolean;
  resolvedNumeric: Array<{ id: string; from: number; to: number }>;
}

export function validateCustomRanges(
  ranges: PageRange[],
  totalPages: number
): CustomRangeValidation {
  const perRangeErrors: Record<string, string> = {};
  const resolvedNumeric: Array<{ id: string; from: number; to: number }> = [];

  if (ranges.length === 0) {
    return {
      perRangeErrors,
      globalError: 'Vui lòng thêm ít nhất 1 khoảng trang để cắt.',
      isValid: false,
      resolvedNumeric,
    };
  }

  for (const r of ranges) {
    const fromStr = r.from.trim();
    const toStr = r.to.trim();

    if (!fromStr || !toStr) {
      perRangeErrors[r.id] = 'Vui lòng nhập đầy đủ trang bắt đầu và kết thúc.';
      continue;
    }
    if (!/^\d+$/.test(fromStr) || !/^\d+$/.test(toStr)) {
      perRangeErrors[r.id] = 'Số trang phải là số nguyên dương.';
      continue;
    }

    const from = Number(fromStr);
    const to = Number(toStr);

    if (from < 1 || to < 1) {
      perRangeErrors[r.id] = 'Số trang phải lớn hơn hoặc bằng 1.';
      continue;
    }
    if (from > totalPages || to > totalPages) {
      perRangeErrors[r.id] = `Số trang không được vượt quá ${totalPages}.`;
      continue;
    }
    if (from > to) {
      perRangeErrors[r.id] =
        'Trang bắt đầu không được lớn hơn trang kết thúc.';
      continue;
    }

    resolvedNumeric.push({ id: r.id, from, to });
  }

  const hasErrors = Object.keys(perRangeErrors).length > 0;
  return {
    perRangeErrors,
    globalError: hasErrors
      ? 'Một số khoảng trang chưa hợp lệ. Vui lòng kiểm tra lại.'
      : null,
    isValid: !hasErrors && resolvedNumeric.length > 0,
    resolvedNumeric,
  };
}

export function validateFixedStep(
  stepInput: string,
  totalPages: number
): { step: number; error: string | null } {
  const trimmed = stepInput.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return { step: 0, error: 'Vui lòng nhập số trang mỗi tệp hợp lệ.' };
  }
  const step = Number(trimmed);
  if (step < 1) {
    return { step: 0, error: 'Số trang mỗi tệp phải lớn hơn hoặc bằng 1.' };
  }
  if (step > totalPages) {
    return {
      step: 0,
      error: `Số trang mỗi tệp (${step}) không được lớn hơn tổng số trang (${totalPages}).`,
    };
  }
  return { step, error: null };
}

export interface ComputeGroupsParams {
  totalPages: number;
  splitMode: SplitMode;
  rangeSubMode: RangeSubMode;
  customRanges: PageRange[];
  fixedStepInput: string;
  mergeRanges: boolean;
  extractSubMode: ExtractSubMode;
  extractInput: string;
  mergeExtracted: boolean;
}

export interface ComputedOutputPlan {
  visualGroups: ResolvedGroup[];
  outputGroups: ResolvedGroup[];
  isValid: boolean;
  errorMessage: string | null;
  perRangeErrors: Record<string, string>;
}

export function computeOutputPlan(params: ComputeGroupsParams): ComputedOutputPlan {
  const {
    totalPages,
    splitMode,
    rangeSubMode,
    customRanges,
    fixedStepInput,
    mergeRanges,
    extractSubMode,
    extractInput,
    mergeExtracted,
  } = params;

  if (splitMode === 'range') {
    if (rangeSubMode === 'custom') {
      const validation = validateCustomRanges(customRanges, totalPages);
      if (!validation.isValid) {
        return {
          visualGroups: validation.resolvedNumeric.map((item, idx) => {
            const pages: number[] = [];
            for (let p = item.from; p <= item.to; p++) pages.push(p);
            return {
              id: item.id,
              label: `Tệp xuất ${idx + 1}`,
              pages,
              colorIndex: idx,
            };
          }),
          outputGroups: [],
          isValid: false,
          errorMessage: validation.globalError,
          perRangeErrors: validation.perRangeErrors,
        };
      }

      const rawGroups: ResolvedGroup[] = validation.resolvedNumeric.map(
        (item, idx) => {
          const pages: number[] = [];
          for (let p = item.from; p <= item.to; p++) pages.push(p);
          return {
            id: item.id,
            label: `Tệp xuất ${idx + 1}`,
            pages,
            colorIndex: idx,
          };
        }
      );

      if (mergeRanges) {
        const mergedPages = rawGroups.flatMap((g) => g.pages);
        return {
          visualGroups: rawGroups,
          outputGroups: [
            {
              id: 'merged-ranges',
              label: 'Tệp gộp chung',
              pages: mergedPages,
              colorIndex: 0,
            },
          ],
          isValid: mergedPages.length > 0,
          errorMessage: null,
          perRangeErrors: {},
        };
      }

      return {
        visualGroups: rawGroups,
        outputGroups: rawGroups,
        isValid: true,
        errorMessage: null,
        perRangeErrors: {},
      };
    }

    // Fixed interval mode
    const fixedValidation = validateFixedStep(fixedStepInput, totalPages);
    if (fixedValidation.error) {
      return {
        visualGroups: [],
        outputGroups: [],
        isValid: false,
        errorMessage: fixedValidation.error,
        perRangeErrors: {},
      };
    }

    const step = fixedValidation.step;
    const rawGroups: ResolvedGroup[] = [];
    let groupIdx = 0;
    for (let start = 1; start <= totalPages; start += step) {
      const end = Math.min(start + step - 1, totalPages);
      const pages: number[] = [];
      for (let p = start; p <= end; p++) pages.push(p);
      rawGroups.push({
        id: `fixed-${groupIdx}`,
        label: `Tệp xuất ${groupIdx + 1}`,
        pages,
        colorIndex: groupIdx,
      });
      groupIdx++;
    }

    if (mergeRanges) {
      const mergedPages = rawGroups.flatMap((g) => g.pages);
      return {
        visualGroups: rawGroups,
        outputGroups: [
          {
            id: 'merged-fixed',
            label: 'Tệp gộp chung',
            pages: mergedPages,
            colorIndex: 0,
          },
        ],
        isValid: true,
        errorMessage: null,
        perRangeErrors: {},
      };
    }

    return {
      visualGroups: rawGroups,
      outputGroups: rawGroups,
      isValid: true,
      errorMessage: null,
      perRangeErrors: {},
    };
  }

  // Extract mode
  if (extractSubMode === 'all') {
    const allPages = Array.from({ length: totalPages }, (_, i) => i + 1);
    if (mergeExtracted) {
      return {
        visualGroups: [],
        outputGroups: [
          {
            id: 'extract-all-merged',
            label: 'Tất cả trang (gộp chung)',
            pages: allPages,
            colorIndex: 0,
          },
        ],
        isValid: allPages.length > 0,
        errorMessage: null,
        perRangeErrors: {},
      };
    }

    const groups: ResolvedGroup[] = allPages.map((p, idx) => ({
      id: `extract-page-${p}`,
      label: `Trang ${p}`,
      pages: [p],
      colorIndex: idx,
    }));

    return {
      visualGroups: [],
      outputGroups: groups,
      isValid: groups.length > 0,
      errorMessage: null,
      perRangeErrors: {},
    };
  }

  // Extract selected pages
  const parsed = parseExtractInput(extractInput, totalPages);
  if (parsed.error || parsed.pages.length === 0) {
    return {
      visualGroups: [],
      outputGroups: [],
      isValid: false,
      errorMessage:
        parsed.error ?? 'Vui lòng chọn ít nhất 1 trang cần trích xuất.',
      perRangeErrors: {},
    };
  }

  if (mergeExtracted) {
    return {
      visualGroups: [],
      outputGroups: [
        {
          id: 'extract-select-merged',
          label: 'Các trang đã chọn (gộp chung)',
          pages: parsed.pages,
          colorIndex: 0,
        },
      ],
      isValid: true,
      errorMessage: null,
      perRangeErrors: {},
    };
  }

  return {
    visualGroups: [],
    outputGroups: parsed.pages.map((p, idx) => ({
      id: `extract-page-${p}`,
      label: `Trang ${p}`,
      pages: [p],
      colorIndex: idx,
    })),
    isValid: true,
    errorMessage: null,
    perRangeErrors: {},
  };
}
