import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';

interface PendingFileContextValue {
  pendingFiles: File[];
  setPendingFiles: (files: File[]) => void;
  consumePendingFiles: () => File[];
}

const PendingFileContext = createContext<PendingFileContextValue | null>(null);

export function PendingFileProvider({ children }: { children: ReactNode }) {
  const [pendingFiles, setPendingFilesState] = useState<File[]>([]);
  const filesRef = useRef<File[]>([]);

  const setPendingFiles = useCallback((files: File[]) => {
    filesRef.current = files;
    setPendingFilesState(files);
  }, []);

  const consumePendingFiles = useCallback(() => {
    const current = filesRef.current;
    if (current.length > 0) {
      filesRef.current = [];
      setPendingFilesState([]);
    }
    return current;
  }, []);

  return (
    <PendingFileContext.Provider
      value={{ pendingFiles, setPendingFiles, consumePendingFiles }}
    >
      {children}
    </PendingFileContext.Provider>
  );
}

export function usePendingFiles(): PendingFileContextValue {
  const ctx = useContext(PendingFileContext);
  if (!ctx) {
    throw new Error(
      'usePendingFiles phải được sử dụng bên trong PendingFileProvider'
    );
  }
  return ctx;
}
