import type { CertificateEligibility, Edital, RubricCriterion } from '../types';

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20MB

export interface EncodedFile {
  base64: string;
  mimeType: string;
  fileName: string;
}

export function isTextDocumentFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return (
    name.endsWith('.txt') ||
    name.endsWith('.csv') ||
    type === 'text/plain' ||
    type === 'text/csv'
  );
}

function inferSupportedMimeType(file: File): string {
  const rawType = (file.type || '').trim().toLowerCase().split(';')[0];
  if (rawType === 'application/pdf' || rawType === 'application/x-pdf') {
    return 'application/pdf';
  }
  if (rawType === 'image/jpg' || rawType === 'image/pjpeg') {
    return 'image/jpeg';
  }
  if (rawType === 'image/png' || rawType === 'image/jpeg' || rawType === 'image/webp') {
    return rawType;
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return '';
}

export async function readFileAsBase64(file: File): Promise<EncodedFile> {
  if (file.size === 0) {
    throw new Error(`O arquivo "${file.name}" está vazio.`);
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(
      `O arquivo "${file.name}" ultrapassa o limite de 20 MB. Tente enviar apenas as páginas do anexo de pontuação do edital.`,
    );
  }

  const mimeType = inferSupportedMimeType(file);
  if (!mimeType) {
    throw new Error(
      `Formato não suportado (${file.name}). Envie PDF, PNG, JPG, WEBP, TXT ou cole o texto do edital.`,
    );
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
        mimeType,
        fileName: file.name,
      });
    };
    reader.onerror = () => reject(new Error(`Falha na leitura do arquivo "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

async function parseApiResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  const rawBody = await response.text().catch(() => '');
  let parsed: { data?: T; error?: string } = {};

  if (rawBody) {
    try {
      parsed = JSON.parse(rawBody) as { data?: T; error?: string };
    } catch {
      parsed = {};
    }
  }

  if (!response.ok) {
    if (parsed.error) {
      throw new Error(parsed.error);
    }
    if (response.status === 413) {
      throw new Error(
        'O arquivo enviado é grande demais para o servidor. Envie apenas as páginas da tabela de pontuação ou cole o texto dos critérios.',
      );
    }
    if (response.status === 502 || response.status === 504) {
      throw new Error(
        'A leitura demorou mais que o tempo limite do servidor. Tente enviar apenas as páginas da tabela de pontuação ou cole o texto dos critérios.',
      );
    }
    if (response.status === 429) {
      throw new Error('Limite temporário da API atingido. Aguarde alguns instantes e tente novamente.');
    }
    throw new Error(`${fallbackMessage} (HTTP ${response.status})`);
  }

  if (!parsed.data) {
    throw new Error(fallbackMessage);
  }
  return parsed.data;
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
  let response: Response;
  try {
    response = await fetch('/api/analyze-edital', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    throw new Error(
      'Não foi possível conectar ao servidor para extrair o edital. Verifique sua conexão e tente novamente.',
    );
  }

  return parseApiResponse<ExtractedEditalDraft>(response, 'Falha ao extrair critérios do edital.');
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
  let response: Response;
  try {
    response = await fetch('/api/analyze-certificate', {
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
  } catch {
    throw new Error(
      'Não foi possível conectar ao servidor para analisar o certificado. Verifique sua conexão e tente novamente.',
    );
  }

  return parseApiResponse<AnalyzedCertificateResult>(response, 'Falha ao analisar certificado.');
}
