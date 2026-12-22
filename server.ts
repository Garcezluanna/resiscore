import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MODEL_NAME = 'gemini-helium';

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

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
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
        await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError;
}

function buildMultimodalBlock(fileData: string, mimeType: string) {
  const normalizedMime = mimeType.toLowerCase();
  if (normalizedMime === 'application/pdf') {
    return {
      type: 'document' as const,
      mime_type: 'application/pdf',
      data: fileData,
    };
  }
  if (normalizedMime.startsWith('image/')) {
    return {
      type: 'image' as const,
      mime_type: normalizedMime,
      data: fileData,
    };
  }
  throw new Error('Formato de arquivo não suportado. Envie PDF, PNG, JPG ou WEBP.');
}

function formatApiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status || 500;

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
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage || 'Erro interno ao processar documento.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-edital', async (req: Request, res: Response) => {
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
        res.status(400).json({ error: 'Envie um arquivo (PDF/imagem) ou cole o texto da tabela do edital.' });
        return;
      }

      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
      > = [];

      if (fileData && mimeType) {
        inputBlocks.push(buildMultimodalBlock(fileData, mimeType));
      }

      const instructionPrompt = [
        'Extraia integralmente a tabela de análise curricular (barema/pontuação de currículo) deste edital de residência.',
        fileName ? `Nome do arquivo enviado: ${fileName}` : '',
        rawText ? `Texto complementar / colado do edital:\n${rawText.slice(0, 40000)}` : '',
        'Regras de extração:',
        '1. Identifique o título oficial do edital, a instituição/banca organizadora, o ano do processo seletivo, a especialidade/área (ex: "Acesso Direto", "Clínica Médica", "Multiprofissional") e a nota máxima total do currículo (ex: 10 ou 100).',
        '2. Liste TODOS os critérios/itens pontuáveis do barema (máximo 50 itens).',
        '3. Para cada critério, informe: categoria (agrupamento temático), título claro, descrição objetiva, pontos por unidade (pointsPerUnit), pontuação máxima do item (maxPoints), rótulo da unidade (unitLabel, ex: "por artigo", "por semestre", "por certificado", "por curso >= 40h") e requisitos de comprovação/validade (requirements).',
        '4. Preserve rigorosamente os valores numéricos exatos do edital. Se o edital usar escala de 0 a 100 ou 0 a 10, mantenha a escala original em todos os itens.',
        '5. Responda estritamente no formato JSON especificado em português do Brasil.',
      ]
        .filter(Boolean)
        .join('\n');

      inputBlocks.push({ type: 'text', text: instructionPrompt });

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction:
            'Você é um especialista em editais de residência médica e multiprofissional no Brasil. Extraia baremas de análise curricular com precisão matemática e fidelidade ao documento oficial.',
          input: inputBlocks,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'Título oficial do edital.' },
                institution: { type: 'string', description: 'Instituição ou banca examinadora.' },
                year: { type: 'integer', description: 'Ano do processo seletivo.' },
                specialty: { type: 'string', description: 'Área ou especialidade abrangida.' },
                description: { type: 'string', description: 'Resumo das regras gerais da análise curricular.' },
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
            },
          },
        }),
      );

      const jsonText = interaction.output_text?.trim();
      if (!jsonText) {
        res.status(502).json({ error: 'Não foi possível extrair os critérios deste documento. Tente um PDF mais legível ou cole o texto.' });
        return;
      }

      const parsed = JSON.parse(jsonText);
      res.json({ data: parsed });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/analyze-certificate', async (req: Request, res: Response) => {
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

      if (!fileData || !mimeType || !edital || !Array.isArray(edital.criteria)) {
        res.status(400).json({ error: 'Dados incompletos para análise do certificado.' });
        return;
      }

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
          input: [
            buildMultimodalBlock(fileData, mimeType),
            { type: 'text', text: prompt },
          ],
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

      const jsonText = interaction.output_text?.trim();
      if (!jsonText) {
        res.status(502).json({ error: 'Não foi possível interpretar este certificado. Verifique a legibilidade do arquivo.' });
        return;
      }

      const parsed = JSON.parse(jsonText);
      res.json({ data: parsed });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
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
