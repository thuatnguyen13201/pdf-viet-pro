import {
  Combine,
  Scissors,
  LayoutGrid,
  Minimize2,
  FileText,
  FileType2,
  FileSpreadsheet,
  FileCode2,
  FileCheck2,
  Presentation,
  Image,
  FilePlus2,
  Hash,
  Lock,
  PenTool,
  Unlock,
  Stamp,
  Sparkles,
  Feather,
} from 'lucide-react';
import type { ToolIconName } from '../data/tools';

interface ToolIconProps {
  name: ToolIconName;
  className?: string;
}

export function ToolIcon({ name, className = 'h-5 w-5' }: ToolIconProps) {
  switch (name) {
    case 'merge':
      return <Combine className={className} />;
    case 'split':
      return <Scissors className={className} />;
    case 'organize':
      return <LayoutGrid className={className} />;
    case 'compress':
      return <Minimize2 className={className} />;
    case 'word':
      return <FileText className={className} />;
    case 'word-to-pdf':
      return <FileType2 className={className} />;
    case 'pptx':
      return <Presentation className={className} />;
    case 'excel':
      return <FileSpreadsheet className={className} />;
    case 'html':
      return <FileCode2 className={className} />;
    case 'pdfa':
      return <FileCheck2 className={className} />;
    case 'image':
      return <Image className={className} />;
    case 'to-pdf':
      return <FilePlus2 className={className} />;
    case 'lock':
      return <Lock className={className} />;
    case 'unlock':
      return <Unlock className={className} />;
    case 'watermark':
      return <Stamp className={className} />;
    case 'page-numbers':
      return <Hash className={className} />;
    case 'sign':
      return <PenTool className={className} />;
    case 'sharpen':
      return <Sparkles className={className} />;
    case 'remove-bg':
      return <Scissors className={className} />;
    case 'signature-bold':
      return <Feather className={className} />;
  }
}
