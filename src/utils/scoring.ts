import {
  FIELD_LIMITS,
  type CertificateRecord,
  type CriterionScoreSummary,
  type Edital,
  type RubricCriterion,
  type ScoreBreakdown,
} from '../types';

export function clampString(value: unknown, maxLen: number): string {
  const str = typeof value === 'string' ? value.trim() : '';
  return str.slice(0, maxLen);
}

export function clampNumber(value: unknown, min: number, max: number, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num * 100) / 100));
}

export function generateSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

export function formatScore(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function computeScoreBreakdown(
  edital: Pick<Edital, 'maxTotalScore' | 'criteria'>,
  certificates: CertificateRecord[],
): ScoreBreakdown {
  const byCriterion: CriterionScoreSummary[] = [];
  const criterionMap = new Map<string, RubricCriterion>();

  for (const criterion of edital.criteria) {
    criterionMap.set(criterion.id, criterion);
  }

  let validCount = 0;
  let reviewCount = 0;
  let ineligibleCount = 0;

  for (const cert of certificates) {
    if (cert.eligibility === 'valid') validCount++;
    else if (cert.eligibility === 'needs_review') reviewCount++;
    else ineligibleCount++;
  }

  let rawTotalScore = 0;
  let sumOfCappedCriteria = 0;

  for (const criterion of edital.criteria) {
    const linked = certificates.filter((c) => c.matchedCriterionId === criterion.id);
    const scoringCerts = linked.filter((c) => c.eligibility === 'valid');
    const rawTotal = round2(
      scoringCerts.reduce((acc, c) => acc + Math.max(0, Number(c.rawPoints) || 0), 0),
    );
    const cappedPoints = round2(Math.min(rawTotal, criterion.maxPoints));
    const remainingPotential = round2(Math.max(0, criterion.maxPoints - cappedPoints));

    rawTotalScore = round2(rawTotalScore + rawTotal);
    sumOfCappedCriteria = round2(sumOfCappedCriteria + cappedPoints);

    byCriterion.push({
      criterion,
      certificates: linked,
      rawTotal,
      cappedPoints,
      remainingPotential,
      isCapped: rawTotal >= criterion.maxPoints && criterion.maxPoints > 0,
    });
  }

  const unmatchedCertificates = certificates.filter(
    (c) => !c.matchedCriterionId || !criterionMap.has(c.matchedCriterionId),
  );

  const totalScore = round2(Math.min(sumOfCappedCriteria, edital.maxTotalScore));
  const completionPercent =
    edital.maxTotalScore > 0 ? Math.min(100, round2((totalScore / edital.maxTotalScore) * 100)) : 0;

  return {
    totalScore,
    rawTotalScore,
    maxTotalScore: edital.maxTotalScore,
    completionPercent,
    certificatesCount: certificates.length,
    validCount,
    reviewCount,
    ineligibleCount,
    unmatchedCertificates,
    byCriterion,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sanitizeCriteria(items: Partial<RubricCriterion>[]): RubricCriterion[] {
  return items.slice(0, FIELD_LIMITS.maxCriteria).map((item, idx) => ({
    id: clampString(item.id || generateSafeId(`crit_${idx + 1}`), 60).replace(/[^a-zA-Z0-9_-]/g, '') || `crit_${idx + 1}`,
    category: clampString(item.category || 'Geral', 80) || 'Geral',
    title: clampString(item.title || `Critério ${idx + 1}`, 180) || `Critério ${idx + 1}`,
    description: clampString(item.description || '', 500),
    pointsPerUnit: clampNumber(item.pointsPerUnit, 0, 1000, 0.5),
    maxPoints: clampNumber(item.maxPoints, 0.1, 1000, 1),
    unitLabel: clampString(item.unitLabel || 'por certificado', 80) || 'por certificado',
    requirements: clampString(item.requirements || '', 500),
  }));
}

export function exportBreakdownCsv(edital: Edital, breakdown: ScoreBreakdown): void {
  const headers = [
    'Categoria',
    'Critério',
    'Regra',
    'Teto do Critério',
    'Pontos Obtidos',
    'Margem Restante',
    'Certificados Vinculados',
  ];

  const rows = breakdown.byCriterion.map((row) => [
    row.criterion.category,
    row.criterion.title,
    `${formatScore(row.criterion.pointsPerUnit)} pts (${row.criterion.unitLabel})`,
    formatScore(row.criterion.maxPoints),
    formatScore(row.cappedPoints),
    formatScore(row.remainingPotential),
    String(row.certificates.length),
  ]);

  rows.push([
    'TOTAL',
    edital.title,
    `Nota máxima do edital: ${formatScore(edital.maxTotalScore)}`,
    formatScore(edital.maxTotalScore),
    formatScore(breakdown.totalScore),
    formatScore(Math.max(0, edital.maxTotalScore - breakdown.totalScore)),
    String(breakdown.certificatesCount),
  ]);

  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const csvContent =
    '\uFEFF' + [headers.map(escapeCsv).join(';'), ...rows.map((r) => r.map(escapeCsv).join(';'))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `resiscore_${edital.institution.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${edital.year}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface SampleEditalTemplate {
  title: string;
  institution: string;
  year: number;
  specialty: string;
  description: string;
  maxTotalScore: number;
  criteria: RubricCriterion[];
}

export const SAMPLE_EDITAIS: SampleEditalTemplate[] = [
  {
    title: 'ENARE — Análise Curricular (Acesso Direto)',
    institution: 'EBSERH / FGV',
    year: 2026,
    specialty: 'Residência Médica — Acesso Direto',
    description:
      'Barema oficial de análise curricular na escala de 0 a 100 pontos (equivalente a 10% da nota final). Documentos comprobatórios devem conter assinatura ou código de validação institucional e período realizado.',
    maxTotalScore: 100,
    criteria: [
      {
        id: 'enare_hist',
        category: 'Desempenho Acadêmico',
        title: 'Coeficiente de Rendimento (Histórico Escolar)',
        description: 'Média global ou coeficiente de rendimento acumulado igual ou superior a 7,0 na graduação.',
        pointsPerUnit: 50,
        maxPoints: 50,
        unitLabel: 'faixa máxima (CR >= 9,0)',
        requirements: 'Histórico escolar oficial emitido pela IES com média geral/CR explícito.',
      },
      {
        id: 'enare_ic',
        category: 'Pesquisa e Produção Científica',
        title: 'Iniciação Científica (PIBIC / PIBITI / Voluntária)',
        description: 'Participação em programa institucional de iniciação científica com duração mínima de 12 meses.',
        pointsPerUnit: 5,
        maxPoints: 10,
        unitLabel: 'por projeto (mín. 12 meses)',
        requirements: 'Certificado emitido pela Pró-Reitoria de Pesquisa ou CNPq/FAP.',
      },
      {
        id: 'enare_artigo',
        category: 'Pesquisa e Produção Científica',
        title: 'Artigo Completo Publicado em Periódico Indexado',
        description: 'Autoria ou coautoria em artigo científico publicado em revista com ISSN (PubMed, SciELO, LILACS ou Qualis).',
        pointsPerUnit: 5,
        maxPoints: 10,
        unitLabel: 'por artigo publicado',
        requirements: 'Cópia da primeira página com DOI/ISSN ou carta de aceite definitivo.',
      },
      {
        id: 'enare_mon',
        category: 'Ensino e Monitoria',
        title: 'Monitoria Acadêmica Oficial',
        description: 'Exercício de monitoria em disciplina da graduação vinculada à instituição de ensino.',
        pointsPerUnit: 3,
        maxPoints: 9,
        unitLabel: 'por semestre letivo',
        requirements: 'Declaração ou certificado da coordenação de curso/pró-reitoria indicando semestre e carga horária.',
      },
      {
        id: 'enare_ext',
        category: 'Extensão e Ligas',
        title: 'Projetos de Extensão e Ligas Acadêmicas',
        description: 'Participação comprovada em projetos de extensão universitária ou ligas acadêmicas credenciadas.',
        pointsPerUnit: 2.5,
        maxPoints: 7.5,
        unitLabel: 'por projeto ou ano de liga',
        requirements: 'Certificado institucional com carga horária mínima de 30h e assinatura da coordenação.',
      },
      {
        id: 'enare_cong',
        category: 'Eventos Científicos',
        title: 'Apresentação de Trabalho em Congresso',
        description: 'Apresentação oral ou pôster de trabalho científico em congresso regional, nacional ou internacional.',
        pointsPerUnit: 2,
        maxPoints: 6,
        unitLabel: 'por trabalho apresentado',
        requirements: 'Certificado nominal especificando o título do trabalho e condição de autor/apresentador.',
      },
      {
        id: 'enare_idioma',
        category: 'Idiomas',
        title: 'Proficiência em Língua Estrangeira',
        description: 'Comprovação de proficiência em inglês, espanhol, francês ou alemão (nível intermediário/avançado).',
        pointsPerUnit: 7.5,
        maxPoints: 7.5,
        unitLabel: 'por certificação válida',
        requirements: 'TOEFL, IELTS, Cambridge, DELE ou certificado de conclusão de escola de idiomas credenciada.',
      },
    ],
  },
  {
    title: 'USP-SP — Análise Curricular (FMUSP)',
    institution: 'Hospital das Clínicas FMUSP',
    year: 2026,
    specialty: 'Acesso Direto — Todas as Especialidades',
    description:
      'Avaliação curricular na escala de 0,00 a 10,00 pontos. Considera atividades realizadas durante a graduação em Medicina com comprovação documental autêntica.',
    maxTotalScore: 10,
    criteria: [
      {
        id: 'usp_hist',
        category: 'Formação Acadêmica',
        title: 'Aproveitamento Escolar na Graduação',
        description: 'Avaliação do histórico escolar, ausência de reprovações e média ponderada.',
        pointsPerUnit: 2.5,
        maxPoints: 2.5,
        unitLabel: 'avaliação integral do histórico',
        requirements: 'Histórico escolar completo atualizado emitido pela secretaria acadêmica.',
      },
      {
        id: 'usp_pesq',
        category: 'Produção Científica',
        title: 'Publicação em Periódico Científico Indexado',
        description: 'Artigo original, revisão sistemática ou relato de caso em periódico indexado (PubMed/Medline/SciELO).',
        pointsPerUnit: 1.0,
        maxPoints: 2.0,
        unitLabel: 'por artigo publicado',
        requirements: 'Comprovante de publicação com DOI e lista de autores.',
      },
      {
        id: 'usp_ic',
        category: 'Produção Científica',
        title: 'Iniciação Científica com Bolsa ou Relatório Final',
        description: 'Projeto de pesquisa com agência de fomento (FAPESP, CNPq, PIBIC) ou programa institucional.',
        pointsPerUnit: 1.0,
        maxPoints: 1.5,
        unitLabel: 'por projeto concluído',
        requirements: 'Termo de outorga ou declaração de conclusão com relatório final aprovado.',
      },
      {
        id: 'usp_estagio',
        category: 'Vivência Clínica',
        title: 'Estágio Extracurricular Supervisionado',
        description: 'Estágios optativos em serviços hospitalares universitários ou intercâmbio acadêmico internacional.',
        pointsPerUnit: 0.75,
        maxPoints: 1.5,
        unitLabel: 'por estágio >= 60h',
        requirements: 'Certificado oficial da instituição receptora com carga horária e período.',
      },
      {
        id: 'usp_mon',
        category: 'Atividades Didáticas',
        title: 'Monitoria Oficial e Organização de Eventos',
        description: 'Monitoria formal em disciplina médica ou diretoria de liga acadêmica / centro acadêmico.',
        pointsPerUnit: 0.5,
        maxPoints: 1.5,
        unitLabel: 'por semestre ou gestão',
        requirements: 'Declaração assinada pelo docente responsável ou diretoria acadêmica.',
      },
      {
        id: 'usp_cursos',
        category: 'Aperfeiçoamento',
        title: 'Cursos de Suporte de Vida (ACLS, ATLS, PALS) e Congressos',
        description: 'Certificações práticas de urgência/emergência ou participação ativa em congressos da especialidade.',
        pointsPerUnit: 0.5,
        maxPoints: 1.0,
        unitLabel: 'por certificação/congresso',
        requirements: 'Certificado dentro do prazo de validade ou dos últimos 5 anos.',
      },
    ],
  },
  {
    title: 'PSU-MG — Processo Seletivo Unificado de Residência',
    institution: 'AREMG',
    year: 2026,
    specialty: 'Acesso Direto — Minas Gerais',
    description:
      'Currículo padronizado AREMG na escala de 0,00 a 10,00 pontos. Todos os comprovantes devem apresentar identificação da instituição, data, assinatura ou validação eletrônica.',
    maxTotalScore: 10,
    criteria: [
      {
        id: 'psumg_cr',
        category: 'Histórico Escolar',
        title: 'Rendimento Acadêmico Global',
        description: 'Média global das disciplinas cursadas na graduação (escala proporcional acima de 70%).',
        pointsPerUnit: 2.0,
        maxPoints: 2.0,
        unitLabel: 'comprovação integral',
        requirements: 'Histórico escolar oficial contendo média geral ou tabela de notas.',
      },
      {
        id: 'psumg_mon',
        category: 'Monitoria e Tutoria',
        title: 'Monitoria de Graduação com Seleção Oficial',
        description: 'Atividade de monitoria remunerada ou voluntária vinculada a edital da faculdade.',
        pointsPerUnit: 0.5,
        maxPoints: 1.5,
        unitLabel: 'por semestre',
        requirements: 'Certificado com carga horária mínima de 40h por semestre.',
      },
      {
        id: 'psumg_ext',
        category: 'Extensão Universitária',
        title: 'Projeto de Extensão ou Liga Acadêmica',
        description: 'Participação contínua em ações de extensão registradas na Pró-Reitoria de Extensão.',
        pointsPerUnit: 0.5,
        maxPoints: 1.5,
        unitLabel: 'por semestre / projeto',
        requirements: 'Certificado emitido pela Pró-Reitoria ou coordenação acadêmica.',
      },
      {
        id: 'psumg_pub',
        category: 'Produção Científica',
        title: 'Publicação Científica ou Capítulo de Livro',
        description: 'Artigo em revista indexada ou capítulo de livro técnico-científico com ISBN.',
        pointsPerUnit: 1.0,
        maxPoints: 2.0,
        unitLabel: 'por publicação',
        requirements: 'Comprovante editorial com ISSN/ISBN e identificação dos autores.',
      },
      {
        id: 'psumg_ev',
        category: 'Eventos e Cursos',
        title: 'Apresentação em Congressos e Cursos Complementares',
        description: 'Apresentação de trabalho científico ou conclusão de curso de atualização (>= 20h).',
        pointsPerUnit: 0.5,
        maxPoints: 2.0,
        unitLabel: 'por certificado',
        requirements: 'Certificado nominal dos últimos 5 anos com carga horária explícita.',
      },
      {
        id: 'psumg_idiom',
        category: 'Língua Estrangeira',
        title: 'Certificado de Proficiência em Inglês ou Outro Idioma',
        description: 'Exame de proficiência reconhecido internacionalmente ou conclusão de curso avançado.',
        pointsPerUnit: 1.0,
        maxPoints: 1.0,
        unitLabel: 'por certificação',
        requirements: 'Certificado oficial de exame ou instituição de idiomas.',
      },
    ],
  },
];
