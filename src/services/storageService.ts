import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { storage } from '../firebase';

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
    return 'Sem permissão no Firebase Storage. Publique o arquivo storage.rules no Console do projeto resiscore-a0717.';
  }
  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
    return 'Firebase Storage ainda não está ativado no projeto resiscore-a0717. Ative em Firebase Console → Storage.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Limite de armazenamento do Firebase Storage atingido.';
  }
  if (code === 'storage/canceled') {
    return 'Upload cancelado.';
  }
  return err instanceof Error
    ? err.message
    : 'Falha ao enviar arquivo para o Firebase Storage.';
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

  const safeName = `${Date.now()}_${sanitizeStorageFileName(file.name)}`;
  const storagePath = `${folderPath}/${safeName}`;
  const contentType = file.type || 'application/octet-stream';
  const storageRef = ref(storage, storagePath);

  return new Promise<StorageUploadResult>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType,
      customMetadata: {
        originalName: file.name.slice(0, 180),
      },
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (onProgress && snapshot.totalBytes > 0) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress(pct);
        }
      },
      (error) => {
        reject(new Error(formatStorageError(error)));
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(task.snapshot.ref);
          resolve({
            downloadUrl,
            storagePath,
            fileName: file.name,
            contentType,
            extension,
            sizeBytes: file.size,
          });
        } catch (err) {
          reject(new Error(formatStorageError(err)));
        }
      },
    );
  });
}

export async function deleteFromFirebaseStorage(storagePath?: string): Promise<void> {
  if (!storagePath) return;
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
