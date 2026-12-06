import type { SavedSignature } from './pdfSigner';

const VAULT_STORAGE_PREFIX = 'pdfviet_signature_vault_v1_';
const PENDING_SIGNATURE_KEY = 'pdfviet_pending_signature_for_pdf_v1';

export function getSavedSignaturesFromVault(userId: string): SavedSignature[] {
  try {
    const raw = localStorage.getItem(`${VAULT_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSignatureToVault(
  userId: string,
  signature: SavedSignature
): SavedSignature[] {
  const current = getSavedSignaturesFromVault(userId);
  const filtered = current.filter((s) => s.id !== signature.id);
  const next = [signature, ...filtered].slice(0, 20);
  try {
    localStorage.setItem(`${VAULT_STORAGE_PREFIX}${userId}`, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function setPendingSignatureForPdf(signature: SavedSignature): void {
  try {
    sessionStorage.setItem(PENDING_SIGNATURE_KEY, JSON.stringify(signature));
  } catch {
    // ignore
  }
}

export function consumePendingSignatureForPdf(): SavedSignature | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SIGNATURE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_SIGNATURE_KEY);
    return JSON.parse(raw) as SavedSignature;
  } catch {
    return null;
  }
}
