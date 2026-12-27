import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
const ADMIN_EMAIL = 'luannahpaula@gmail.com';
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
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

const SAFE_DOWNLOAD_MIMES: Record<string, string> = {
  pdf: 'application/pdf',
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  txt: 'text/plain; charset=utf-8',
  json: 'application/json; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  zip: 'application/zip',
};

function getFirebaseWebApiKey(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return parsed.apiKey || '';
  } catch {
    return '';
  }
}

async function verifyFirebaseIdToken(
  authHeader?: string,
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) return null;

  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: u.localId,
      email: (u.email || '').toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

function sanitizeStoredFileName(rawName: string): { safeName: string; ext: string } {
  const baseName = path.basename(rawName || 'arquivo');
  const dotIdx = baseName.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? baseName.slice(dotIdx + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const rawStem = dotIdx >= 0 ? baseName.slice(0, dotIdx) : baseName;
  const cleanStem =
    rawStem
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'arquivo';
  const ext = ALLOWED_UPLOAD_EXTENSIONS.has(rawExt) ? rawExt : '';
  const rand = crypto.randomBytes(6).toString('hex');
  return { safeName: `${Date.now()}_${rand}_${cleanStem}.${ext}`, ext };
}

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MODEL_NAME = 'gemini-helium';
const INLINE_DATA_MAX_BYTES = 8 * 1024 * 1024; // 8 MB binary -> use Gemini Files API above this

interface CriterionInput {
  id: string;
  category: string;
  title: string;
  description: string;
  pointsPerUnit: number;
  maxPoints: number;
  unitLabel: string;
  requirements: string;
}

interface EditalInput {
  title: string;
  institution: string;
  year: number;
  specialty: string;
  description: string;
  maxTotalScore: number;
  criteria: CriterionInput[];
}

type InputBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data?: string; uri?: string }
  | { type: 'document'; mime_type: string; data?: string; uri?: string };

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      if (status && status >= 400 && status < 500 && status !== 429) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 800 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError;
}

function normalizeMimeType(mimeType?: string, fileName?: string): string {
  const raw = (mimeType || '').trim().toLowerCase().split(';')[0];
  if (raw === 'application/pdf' || raw === 'application/x-pdf') {
    return 'application/pdf';
  }
  if (raw === 'image/jpg' || raw === 'image/pjpeg') {
    return 'image/jpeg';
  }
  if (raw === 'image/png' || raw === 'image/jpeg' || raw === 'image/webp') {
    return raw;
  }
  const lowerName = (fileName || '').toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return raw;
}

function stripDataUrlPrefix(fileData: string): string {
  const trimmed = fileData.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx >= 0) {
    return trimmed.slice(commaIdx + 1).trim();
  }
  return trimmed;
}

function buildInlineMultimodalBlock(base64Data: string, normalizedMime: string): InputBlock {
  if (normalizedMime === 'application/pdf') {
    return {
      type: 'document',
      mime_type: 'application/pdf',
      data: base64Data,
    };
  }
  if (normalizedMime.startsWith('image/')) {
    return {
      type: 'image',
      mime_type: normalizedMime,
      data: base64Data,
    };
  }
  throw new Error('Formato de arquivo não suportado. Envie PDF, PNG, JPG ou WEBP.');
}

async function prepareMultimodalBlock(
  rawBase64: string,
  mimeType?: string,
  fileName?: string,
  forceFilesApi = false,
): Promise<{ block: InputBlock; cleanup: () => Promise<void> }> {
  const normalizedMime = normalizeMimeType(mimeType, fileName);
  if (normalizedMime !== 'application/pdf' && !normalizedMime.startsWith('image/')) {
    throw new Error('Formato de arquivo não suportado. Envie PDF, PNG, JPG, WEBP ou cole o texto do edital.');
  }

  const cleanBase64 = stripDataUrlPrefix(rawBase64);
  if (!cleanBase64) {
    throw new Error('O arquivo enviado está vazio ou não pôde ser lido.');
  }

  const estimatedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (!forceFilesApi && estimatedBytes <= INLINE_DATA_MAX_BYTES) {
    return {
      block: buildInlineMultimodalBlock(cleanBase64, normalizedMime),
      cleanup: async () => {},
    };
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  const blob = new Blob([buffer], { type: normalizedMime });
  let uploaded = await ai.files.upload({
    file: blob,
    config: {
      mimeType: normalizedMime,
      displayName: (fileName || 'documento').slice(0, 120),
    },
  });

  // Wait briefly if file is still processing
  const uploadedName = uploaded.name;
  let polls = 0;
  while (uploaded.state === 'PROCESSING' && uploadedName && polls < 12) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    uploaded = await ai.files.get({ name: uploadedName });
    polls += 1;
  }

  if (uploaded.state === 'FAILED' || !uploaded.uri) {
    if (uploadedName) {
      ai.files.delete({ name: uploadedName }).catch(() => {});
    }
    throw new Error('O arquivo não pôde ser processado pelo servidor de análise. Tente enviar um PDF menor ou apenas as páginas da tabela de pontuação.');
  }

  const block: InputBlock =
    normalizedMime === 'application/pdf'
      ? { type: 'document', mime_type: 'application/pdf', uri: uploaded.uri }
      : { type: 'image', mime_type: normalizedMime, uri: uploaded.uri };

  return {
    block,
    cleanup: async () => {
      if (uploadedName) {
        await ai.files.delete({ name: uploadedName }).catch(() => {});
      }
    },
  };
}

function extractInteractionText(interaction: unknown): string {
  const obj = interaction as {
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };

  if (typeof obj?.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }

  if (Array.isArray(obj?.steps)) {
    const parts: string[] = [];
    for (const step of obj.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === 'text' && typeof item.text === 'string') {
            parts.push(item.text);
          }
        }
      }
    }
    const joined = parts.join('\n').trim();
    if (joined) return joined;
  }

  return '';
}

function parseJsonSafely<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const candidates: string[] = [trimmed];

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch?.[1]) {
    candidates.push(fenceMatch[1].trim());
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  let lastErr: unknown;
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Resposta JSON inválida da IA.');
}

function toSafeNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/\s+/g, '').replace(',', '.');
    const match = cleaned.match(/-?\d+(\.\d+)?/);
    if (match) {
      const parsed = Number(match[0]);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function toSafeString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen) || fallback;
}

function sanitizeExtractedEdital(raw: Record<string, unknown>, fallbackName?: string) {
  const currentYear = new Date().getFullYear();
  const rawYear = Math.round(toSafeNumber(raw.year, currentYear));
  const year = rawYear >= 2000 && rawYear <= 2040 ? rawYear : currentYear;

  const rawCriteria = Array.isArray(raw.criteria) ? raw.criteria : [];
  const criteria = rawCriteria
    .slice(0, 50)
    .map((entry, idx) => {
      const item = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const title = toSafeString(item.title, 180);
      if (!title) return null;
      const pointsPerUnit = Math.max(0, Math.min(1000, toSafeNumber(item.pointsPerUnit, 0)));
      const rawMax = toSafeNumber(item.maxPoints, pointsPerUnit > 0 ? pointsPerUnit : 1);
      const maxPoints = Math.max(0.1, Math.min(1000, rawMax > 0 ? rawMax : Math.max(pointsPerUnit, 1)));
      return {
        category: toSafeString(item.category, 80, 'Geral'),
        title,
        description: toSafeString(item.description, 500, ''),
        pointsPerUnit,
        maxPoints,
        unitLabel: toSafeString(item.unitLabel, 80, 'por certificado'),
        requirements: toSafeString(item.requirements, 500, ''),
        _idx: idx,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .map(({ _idx: _ignored, ...rest }) => rest);

  const sumCaps = criteria.reduce((acc, c) => acc + c.maxPoints, 0);
  const rawMaxScore = toSafeNumber(raw.maxTotalScore, sumCaps > 0 ? sumCaps : 10);
  const maxTotalScore =
    rawMaxScore >= 0.1 && rawMaxScore <= 1000
      ? Math.round(rawMaxScore * 100) / 100
      : sumCaps >= 0.1 && sumCaps <= 1000
        ? Math.round(sumCaps * 100) / 100
        : 10;

  const defaultTitle = fallbackName
    ? fallbackName.replace(/\.[^.]+$/, '').slice(0, 180)
    : 'Edital de Residência';

  return {
    title: toSafeString(raw.title, 180, defaultTitle),
    institution: toSafeString(raw.institution, 140, 'Instituição não informada'),
    year,
    specialty: toSafeString(raw.specialty, 120, 'Acesso Direto'),
    description: toSafeString(raw.description, 1500, ''),
    maxTotalScore,
    criteria,
  };
}

function sanitizeAnalyzedCertificate(raw: Record<string, unknown>) {
  const eligibilityRaw = typeof raw.eligibility === 'string' ? raw.eligibility.trim() : '';
  const eligibility =
    eligibilityRaw === 'valid' || eligibilityRaw === 'needs_review' || eligibilityRaw === 'ineligible'
      ? eligibilityRaw
      : 'needs_review';

  return {
    documentTitle: toSafeString(raw.documentTitle, 220, 'Certificado anexado'),
    institution: toSafeString(raw.institution, 160, ''),
    issueDate: toSafeString(raw.issueDate, 40, ''),
    workloadHours: Math.max(0, Math.min(10000, toSafeNumber(raw.workloadHours, 0))),
    matchedCriterionId: toSafeString(raw.matchedCriterionId, 80, ''),
    eligibility,
    quantityCounted: Math.max(0, Math.min(100, toSafeNumber(raw.quantityCounted, 1))),
    rawPoints: Math.max(0, Math.min(1000, toSafeNumber(raw.rawPoints, 0))),
    reasoning: toSafeString(raw.reasoning, 1500, 'Análise concluída com base nos dados visíveis do documento.'),
  };
}

function formatApiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status || 500;
  const lower = rawMessage.toLowerCase();

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Chave da API Gemini inválida ou sem permissão. Verifique a configuração em Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Limite de requisições da API atingido no momento. Aguarde alguns instantes e tente novamente.',
    };
  }
  if (status === 413 || lower.includes('payload size') || lower.includes('too large') || lower.includes('entity.too.large')) {
    return {
      status: 413,
      message: 'O arquivo enviado é grande demais para leitura direta. Envie apenas as páginas da tabela de pontuação ou cole o texto dos critérios.',
    };
  }
  if (lower.includes('password') || lower.includes('encrypted')) {
    return {
      status: 400,
      message: 'Este PDF está protegido por senha ou criptografado. Salve uma cópia desbloqueada ou cole o texto da tabela de pontuação.',
    };
  }
  if (lower.includes('document has no pages') || lower.includes('invalid pdf') || lower.includes('unable to process input')) {
    return {
      status: 400,
      message: 'O arquivo PDF não pôde ser lido (pode estar corrompido ou em formato incompatível). Tente salvar novamente em PDF ou colar o texto da tabela de pontuação.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage || 'Erro interno ao processar documento.',
  };
}

const EDITAL_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Título oficial do edital (curto e objetivo).' },
    institution: { type: 'string', description: 'Instituição ou banca examinadora.' },
    year: { type: 'integer', description: 'Ano do processo seletivo (ex: 2026).' },
    specialty: { type: 'string', description: 'Área ou especialidade abrangida.' },
    description: { type: 'string', description: 'Resumo objetivo das regras gerais da análise curricular (máx. 400 caracteres).' },
    maxTotalScore: { type: 'number', description: 'Pontuação máxima total do currículo.' },
    criteria: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          pointsPerUnit: { type: 'number' },
          maxPoints: { type: 'number' },
          unitLabel: { type: 'string' },
          requirements: { type: 'string' },
        },
        required: [
          'category',
          'title',
          'description',
          'pointsPerUnit',
          'maxPoints',
          'unitLabel',
          'requirements',
        ],
      },
    },
  },
  required: [
    'title',
    'institution',
    'year',
    'specialty',
    'description',
    'maxTotalScore',
    'criteria',
  ],
};

async function startServer() {
  await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
  const app = express();
  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/files/upload', async (req: Request, res: Response) => {
    try {
      const authUser = await verifyFirebaseIdToken(req.headers.authorization);
      if (!authUser || !authUser.emailVerified) {
        res.status(401).json({ error: 'Autenticação necessária para enviar arquivos.' });
        return;
      }

      const { fileData, fileName, contentType, folderPath } = req.body as {
        fileData?: string;
        fileName?: string;
        contentType?: string;
        folderPath?: string;
      };

      if (!fileData || !fileName || !folderPath) {
        res.status(400).json({ error: 'Dados incompletos para envio do arquivo.' });
        return;
      }

      const isAdminUser = authUser.email === ADMIN_EMAIL;
      const cleanFolder = String(folderPath).trim();
      const isUserCertFolder = cleanFolder.startsWith(`certificates/${authUser.uid}/`);
      const isAdminFolder =
        cleanFolder.startsWith('editais/') || cleanFolder.startsWith('repository/');

      if (isAdminFolder && !isAdminUser) {
        res.status(403).json({ error: 'Apenas a coordenação pode enviar arquivos para esta pasta.' });
        return;
      }
      if (!isAdminFolder && !isUserCertFolder && !isAdminUser) {
        res.status(403).json({ error: 'Pasta de destino não autorizada.' });
        return;
      }

      const { safeName, ext } = sanitizeStoredFileName(fileName);
      if (!ext) {
        res.status(400).json({ error: 'Formato de arquivo não permitido.' });
        return;
      }

      const cleanBase64 = stripDataUrlPrefix(fileData);
      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'O arquivo deve ter entre 1 byte e 25 MB.' });
        return;
      }

      const targetPath = path.resolve(UPLOADS_DIR, safeName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Nome de arquivo inválido.' });
        return;
      }

      await fs.promises.writeFile(targetPath, buffer);
      const safeMime = SAFE_DOWNLOAD_MIMES[ext] || contentType || 'application/octet-stream';

      res.json({
        data: {
          downloadUrl: `/api/files/${encodeURIComponent(safeName)}`,
          storagePath: `local/${safeName}`,
          fileName: path.basename(fileName).slice(0, 220),
          contentType: safeMime,
          extension: ext,
          sizeBytes: buffer.length,
        },
      });
    } catch (err) {
      console.error('[files/upload] error:', err);
      res.status(500).json({ error: 'Erro interno ao salvar o arquivo.' });
    }
  });

  app.get('/api/files/:storedName', async (req: Request, res: Response) => {
    try {
      const rawParam = Array.isArray(req.params.storedName)
        ? req.params.storedName[0]
        : req.params.storedName || '';
      const storedName = path.basename(rawParam);
      if (!storedName || !/^[a-zA-Z0-9._-]+$/.test(storedName)) {
        res.status(400).json({ error: 'Nome de arquivo inválido.' });
        return;
      }

      const targetPath = path.resolve(UPLOADS_DIR, storedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Caminho inválido.' });
        return;
      }

      try {
        await fs.promises.access(targetPath, fs.constants.R_OK);
      } catch {
        res.status(404).json({ error: 'Arquivo não encontrado.' });
        return;
      }

      const ext = storedName.split('.').pop()?.toLowerCase() || '';
      const safeMime = SAFE_DOWNLOAD_MIMES[ext] || 'application/octet-stream';
      const inlineAllowed = ext === 'pdf' || ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp';

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', safeMime);
      res.setHeader(
        'Content-Disposition',
        `${inlineAllowed ? 'inline' : 'attachment'}; filename="${storedName}"`,
      );
      res.sendFile(targetPath);
    } catch (err) {
      console.error('[files/get] error:', err);
      res.status(500).json({ error: 'Erro ao carregar arquivo.' });
    }
  });

  app.delete('/api/files/:storedName', async (req: Request, res: Response) => {
    try {
      const authUser = await verifyFirebaseIdToken(req.headers.authorization);
      if (!authUser || !authUser.emailVerified) {
        res.status(401).json({ error: 'Autenticação necessária.' });
        return;
      }
      const rawParam = Array.isArray(req.params.storedName)
        ? req.params.storedName[0]
        : req.params.storedName || '';
      const storedName = path.basename(rawParam);
      if (!storedName || !/^[a-zA-Z0-9._-]+$/.test(storedName)) {
        res.status(400).json({ error: 'Nome de arquivo inválido.' });
        return;
      }
      const targetPath = path.resolve(UPLOADS_DIR, storedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Caminho inválido.' });
        return;
      }
      await fs.promises.unlink(targetPath).catch(() => {});
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Erro ao remover arquivo.' });
    }
  });

  app.post('/api/analyze-edital', async (req: Request, res: Response) => {
    let cleanupFile: () => Promise<void> = async () => {};
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY não configurada no servidor. Configure a chave em Settings > Secrets.',
        });
        return;
      }

      const { fileData, mimeType, rawText, fileName } = req.body as {
        fileData?: string;
        mimeType?: string;
        rawText?: string;
        fileName?: string;
      };

      if (!fileData && (!rawText || !rawText.trim())) {
        res.status(400).json({ error: 'Envie um arquivo (PDF/imagem/TXT) ou cole o texto da tabela do edital.' });
        return;
      }

      const inputBlocks: InputBlock[] = [];

      if (fileData) {
        const prepared = await prepareMultimodalBlock(fileData, mimeType, fileName, false);
        inputBlocks.push(prepared.block);
        cleanupFile = prepared.cleanup;
      }

      const instructionPrompt = [
        'Extraia integralmente a tabela de análise curricular (barema/pontuação de currículo) deste edital de residência.',
        fileName ? `Nome do arquivo enviado: ${fileName}` : '',
        rawText ? `Texto complementar / colado do edital:\n${rawText.slice(0, 60000)}` : '',
        'Regras obrigatórias de extração:',
        '1. Localize a seção ou anexo de Análise Curricular / Avaliação de Currículo / Barema, mesmo que o edital completo tenha muitas páginas.',
        '2. Identifique: título oficial do edital (title), instituição/banca (institution), ano do processo seletivo (year, número inteiro), especialidade/área (specialty) e nota máxima total do currículo (maxTotalScore, número).',
        '3. Liste TODOS os critérios/itens pontuáveis do barema (máximo 50 itens). Se houver subitens com pontuação própria, liste cada subitem como um critério separado.',
        '4. Para cada critério informe: category (agrupamento temático curto), title (nome claro), description (breve, até 160 caracteres), pointsPerUnit (número decimal com ponto), maxPoints (número decimal com ponto), unitLabel (ex: "por artigo", "por semestre", "por certificado"), requirements (requisitos resumidos, até 180 caracteres).',
        '5. Preserve rigorosamente os valores numéricos exatos do edital na escala original (0 a 10 ou 0 a 100). Se um item só informar pontuação máxima/única, use esse valor em pointsPerUnit e maxPoints.',
        '6. Seja objetivo e conciso nas descrições para retornar o JSON completo sem truncamentos, em português do Brasil.',
      ]
        .filter(Boolean)
        .join('\n');

      inputBlocks.push({ type: 'text', text: instructionPrompt });

      const systemInstruction =
        'Você é um especialista em editais de residência médica e multiprofissional no Brasil. Extraia baremas de análise curricular com precisão matemática, concisão e fidelidade ao documento oficial. Responda exclusivamente em JSON válido.';

      let jsonText = '';
      try {
        const interaction = await withRetry(() =>
          ai.interactions.create({
            model: MODEL_NAME,
            system_instruction: systemInstruction,
            input: inputBlocks,
            generation_config: { thinking_level: 'minimal' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: EDITAL_RESPONSE_SCHEMA,
            },
          }),
        );
        jsonText = extractInteractionText(interaction);
      } catch (primaryErr) {
        console.error('[analyze-edital] primary extraction failed, attempting fallback:', primaryErr);

        const primaryMsg = primaryErr instanceof Error ? primaryErr.message.toLowerCase() : '';
        const shouldRetryWithFilesApi =
          Boolean(fileData) &&
          (primaryMsg.includes('payload') || primaryMsg.includes('too large') || primaryMsg.includes('size'));

        let fallbackBlocks = inputBlocks;
        if (shouldRetryWithFilesApi && fileData) {
          await cleanupFile();
          const prepared = await prepareMultimodalBlock(fileData, mimeType, fileName, true);
          cleanupFile = prepared.cleanup;
          fallbackBlocks = [prepared.block, { type: 'text', text: instructionPrompt }];
        }

        const fallbackPromptSuffix =
          '\n\nRetorne APENAS um objeto JSON válido com as chaves: title, institution, year, specialty, description, maxTotalScore e criteria (array de objetos com category, title, description, pointsPerUnit, maxPoints, unitLabel, requirements).';

        const fallbackBlocksWithSchemaHint: InputBlock[] = fallbackBlocks.map((b, idx) =>
          idx === fallbackBlocks.length - 1 && b.type === 'text'
            ? { type: 'text', text: b.text + fallbackPromptSuffix }
            : b,
        );

        const fallbackInteraction = await ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: systemInstruction,
          input: fallbackBlocksWithSchemaHint,
          generation_config: { thinking_level: 'minimal' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
          },
        });
        jsonText = extractInteractionText(fallbackInteraction);
      }

      if (!jsonText) {
        res.status(502).json({
          error: 'Não foi possível extrair os critérios deste documento. Tente enviar apenas as páginas da tabela de pontuação ou cole o texto dos critérios.',
        });
        return;
      }

      const parsedRaw = parseJsonSafely<Record<string, unknown>>(jsonText);
      const sanitized = sanitizeExtractedEdital(parsedRaw, fileName);
      res.json({ data: sanitized });
    } catch (err) {
      console.error('[analyze-edital] error:', err);
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      await cleanupFile();
    }
  });

  app.post('/api/analyze-certificate', async (req: Request, res: Response) => {
    let cleanupFile: () => Promise<void> = async () => {};
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY não configurada no servidor. Configure a chave em Settings > Secrets.',
        });
        return;
      }

      const { fileData, mimeType, fileName, edital } = req.body as {
        fileData?: string;
        mimeType?: string;
        fileName?: string;
        edital?: EditalInput;
      };

      if (!fileData || !edital || !Array.isArray(edital.criteria)) {
        res.status(400).json({ error: 'Dados incompletos para análise do certificado.' });
        return;
      }

      const prepared = await prepareMultimodalBlock(fileData, mimeType, fileName, false);
      cleanupFile = prepared.cleanup;

      const rubricSummary = edital.criteria
        .map(
          (c, idx) =>
            `[${idx + 1}] ID="${c.id}" | Categoria: ${c.category} | Critério: ${c.title} | Valor: ${c.pointsPerUnit} pts (${c.unitLabel}) | Teto: ${c.maxPoints} pts | Descrição: ${c.description} | Requisitos: ${c.requirements}`,
        )
        .join('\n');

      const prompt = [
        `Edital de Referência: ${edital.title} (${edital.institution} - ${edital.year})`,
        `Regras Gerais do Edital: ${edital.description || 'Seguir estritamente os critérios listados.'}`,
        `Pontuação Máxima Total do Currículo: ${edital.maxTotalScore}`,
        '',
        'CRITÉRIOS DO EDITAL (BAREMA):',
        rubricSummary,
        '',
        `Arquivo do candidato: ${fileName || 'certificado'}`,
        '',
        'Tarefa:',
        '1. Leia cuidadosamente o certificado/comprovante anexado (título, atividade, instituição emissora, período/data, carga horária, papel do candidato, assinaturas/autenticação).',
        '2. Enquadre o certificado no critério mais adequado da lista acima usando EXATAMENTE o ID fornecido em matchedCriterionId. Se não se enquadrar em nenhum critério do edital, retorne matchedCriterionId como string vazia "".',
        '3. Defina eligibility:',
        '   - "valid": documento comprova claramente os requisitos do critério escolhido.',
        '   - "needs_review": documento corresponde ao critério, mas há algum ponto que merece conferência do candidato (ex: carga horária não explicitada, assinatura/código de validação ausente, possível expiração de prazo).',
        '   - "ineligible": documento não atende aos critérios do edital ou não pontua.',
        '4. Calcule quantityCounted (ex: 1 para um evento/certificado, ou quantidade de semestres/meses comprovados quando o critério pontua por semestre/mês) e rawPoints (quantityCounted * pointsPerUnit, respeitando o teto maxPoints do critério; 0 se ineligible).',
        '5. Em reasoning, escreva uma justificativa técnica objetiva e útil em português (2 a 4 frases) explicando o enquadramento, dados verificados no documento e eventuais ressalvas.',
      ].join('\n');

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction:
            'Você é um avaliador rigoroso e imparcial de banca de residência médica/multiprofissional. Analise certificados comprovatórios exclusivamente com base nas evidências visíveis no documento e nas regras do edital fornecido.',
          input: [prepared.block, { type: 'text', text: prompt }],
          generation_config: { thinking_level: 'minimal' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                documentTitle: { type: 'string', description: 'Título ou atividade identificada no certificado.' },
                institution: { type: 'string', description: 'Instituição emissora identificada.' },
                issueDate: { type: 'string', description: 'Data ou período (ex: 2024-08 ou 2023/2024).' },
                workloadHours: { type: 'number', description: 'Carga horária em horas (0 se não constar).' },
                matchedCriterionId: {
                  type: 'string',
                  description: 'ID exato do critério correspondente, ou string vazia se nenhum.',
                },
                eligibility: {
                  type: 'string',
                  enum: ['valid', 'needs_review', 'ineligible'],
                },
                quantityCounted: { type: 'number', description: 'Unidades pontuáveis identificadas.' },
                rawPoints: { type: 'number', description: 'Pontos brutos calculados para este documento.' },
                reasoning: { type: 'string', description: 'Justificativa técnica objetiva em português.' },
              },
              required: [
                'documentTitle',
                'institution',
                'issueDate',
                'workloadHours',
                'matchedCriterionId',
                'eligibility',
                'quantityCounted',
                'rawPoints',
                'reasoning',
              ],
            },
          },
        }),
      );

      const jsonText = extractInteractionText(interaction);
      if (!jsonText) {
        res.status(502).json({ error: 'Não foi possível interpretar este certificado. Verifique a legibilidade do arquivo.' });
        return;
      }

      const parsedRaw = parseJsonSafely<Record<string, unknown>>(jsonText);
      res.json({ data: sanitizeAnalyzedCertificate(parsedRaw) });
    } catch (err) {
      console.error('[analyze-certificate] error:', err);
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      await cleanupFile();
    }
  });

  // Ensure JSON/body-parser errors (e.g., 413 Payload Too Large) return structured JSON instead of HTML
  app.use((err: unknown, _req: Request, res: Response, next: (err?: unknown) => void) => {
    if (!err) {
      next();
      return;
    }
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ResiScore server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
