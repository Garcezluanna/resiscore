import type { CertificateEligibility, Edital, RubricCriterion } from '../types';

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15MB
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export interface EncodedFile {
  base64: string;
  mimeType: string;
  fileName: string;
}

export async function readFileAsBase64(file: File): Promise<EncodedFile> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`O arquivo "${file.name}" ultrapassa o limite de 15 MB.`);
  }
  const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
  if (!ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())) {
    throw new Error(`Formato não suportado (${file.name}). Envie arquivos PDF, PNG, JPG ou WEBP.`);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (!base64) {
        reject(new Error('Não foi possível ler o conteúdo do arquivo.'));
        return;
      }
      resolve({
        base64,
        mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
        fileName: file.name,
      });
    };
    reader.onerror = () => reject(new Error(`Falha na leitura do arquivo "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export interface ExtractedEditalDraft {
  title: string;
  institution: string;
  year: number;
  specialty: string;
  description: string;
  maxTotalScore: number;
  criteria: Array<Omit<RubricCriterion, 'id'>>;
}

export async function extractEditalFromDocument(params: {
  fileData?: string;
  mimeType?: string;
  rawText?: string;
  fileName?: string;
}): Promise<ExtractedEditalDraft> {
  const response = await fetch('/api/analyze-edital', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || 'Falha ao extrair barema do edital.');
  }
  return payload.data as ExtractedEditalDraft;
}

export interface AnalyzedCertificateResult {
  documentTitle: string;
  institution: string;
  issueDate: string;
  workloadHours: number;
  matchedCriterionId: string;
  eligibility: CertificateEligibility;
  quantityCounted: number;
  rawPoints: number;
  reasoning: string;
}

export async function analyzeCertificateDocument(params: {
  fileData: string;
  mimeType: string;
  fileName: string;
  edital: Edital;
}): Promise<AnalyzedCertificateResult> {
  const response = await fetch('/api/analyze-certificate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileData: params.fileData,
      mimeType: params.mimeType,
      fileName: params.fileName,
      edital: {
        title: params.edital.title,
        institution: params.edital.institution,
        year: params.edital.year,
        specialty: params.edital.specialty,
        description: params.edital.description,
        maxTotalScore: params.edital.maxTotalScore,
        criteria: params.edital.criteria,
      },
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || 'Falha ao analisar certificado.');
  }
  return payload.data as AnalyzedCertificateResult;
}
