import { deleteObject, ref } from 'firebase/storage';
import { auth, storage } from '../firebase';

export const MAX_STORAGE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export const SUPPORTED_EXTENSIONS = new Set([
  'pdf',
  'csv',
  'xlsx',
  'xls',
  'docx',
  'doc',
  'pptx',
  'ppt',
  'txt',
  'json',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'zip',
]);

export interface StorageUploadResult {
  downloadUrl: string;
  storagePath: string;
  fileName: string;
  contentType: string;
  extension: string;
  sizeBytes: number;
}

export function sanitizeStorageFileName(rawName: string): string {
  const parts = rawName.split('.');
  const ext = parts.length > 1 ? parts.pop()!.toLowerCase().replace(/[^a-z0-9]/g, '') : 'bin';
  const base = parts
    .join('.')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return `${base || 'arquivo'}.${ext || 'bin'}`;
}

export function extractExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx < 0) return 'bin';
  return fileName.slice(idx + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'bin';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatStorageError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'storage/unauthorized') {
    return 'Sem permissão para enviar este arquivo. Verifique se você está autenticado.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Limite de armazenamento atingido.';
  }
  if (code === 'storage/canceled') {
    return 'Upload cancelado.';
  }
  return err instanceof Error ? err.message : 'Falha ao enviar arquivo.';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (!base64) {
        reject(new Error('Não foi possível ler o arquivo selecionado.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(`Falha na leitura do arquivo "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export async function uploadToFirebaseStorage(
  file: File,
  folderPath: string,
  onProgress?: (percent: number) => void,
): Promise<StorageUploadResult> {
  if (file.size <= 0) {
    throw new Error('O arquivo selecionado está vazio.');
  }
  if (file.size > MAX_STORAGE_FILE_BYTES) {
    throw new Error('O arquivo excede o limite de 25 MB por envio.');
  }

  const extension = extractExtension(file.name);
  if (!SUPPORTED_EXTENSIONS.has(extension)) {
    throw new Error(
      `Formato ".${extension}" não suportado. Formatos aceitos: PDF, CSV, XLSX, XLS, DOCX, DOC, PPTX, TXT, JSON, PNG, JPG, WEBP e ZIP.`,
    );
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Faça login novamente para enviar arquivos.');
  }

  onProgress?.(15);
  const [idToken, fileData] = await Promise.all([
    currentUser.getIdToken(),
    fileToBase64(file),
  ]);
  onProgress?.(55);

  const response = await fetch('/api/files/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      fileData,
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      folderPath,
    }),
  });

  const rawBody = await response.text().catch(() => '');
  let parsed: { data?: StorageUploadResult; error?: string } = {};
  if (rawBody) {
    try {
      parsed = JSON.parse(rawBody) as { data?: StorageUploadResult; error?: string };
    } catch {
      parsed = {};
    }
  }

  if (!response.ok || !parsed.data) {
    throw new Error(parsed.error || `Falha ao salvar o arquivo (HTTP ${response.status}).`);
  }

  onProgress?.(100);
  return parsed.data;
}

export async function deleteFromFirebaseStorage(storagePath?: string): Promise<void> {
  if (!storagePath) return;

  if (storagePath.startsWith('local/')) {
    const storedName = storagePath.slice('local/'.length);
    const idToken = await auth.currentUser?.getIdToken().catch(() => '');
    await fetch(`/api/files/${encodeURIComponent(storedName)}`, {
      method: 'DELETE',
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
    }).catch(() => {});
    return;
  }

  try {
    await deleteObject(ref(storage, storagePath));
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'storage/object-not-found') {
      return;
    }
    throw new Error(formatStorageError(err));
  }
}
