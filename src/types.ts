import type { Timestamp } from 'firebase/firestore';

export type EditalStatus = 'draft' | 'published';
export type AnalysisStatus = 'in_progress' | 'completed';
export type CertificateEligibility = 'valid' | 'needs_review' | 'ineligible';
export type CertificateSource = 'ai' | 'manual';
export type HostedFileCategory = 'edital' | 'planilha' | 'modelo' | 'guia' | 'outro';
export type HostedFileVisibility = 'published' | 'private';

export interface RubricCriterion {
  id: string;
  category: string;
  title: string;
  description: string;
  pointsPerUnit: number;
  maxPoints: number;
  unitLabel: string;
  requirements: string;
}

export interface Edital {
  id: string;
  title: string;
  institution: string;
  year: number;
  specialty: string;
  description: string;
  maxTotalScore: number;
  status: EditalStatus;
  criteriaCount: number;
  criteria: RubricCriterion[];
  fileUrl?: string;
  storagePath?: string;
  originalFileName?: string;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Analysis {
  id: string;
  userId: string;
  editalId: string;
  editalTitle: string;
  editalInstitution: string;
  editalMaxScore: number;
  totalScore: number;
  certificatesCount: number;
  validCount: number;
  reviewCount: number;
  status: AnalysisStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CertificateRecord {
  id: string;
  userId: string;
  analysisId: string;
  fileName: string;
  fileUrl?: string;
  storagePath?: string;
  documentTitle: string;
  institution: string;
  issueDate: string;
  workloadHours: number;
  matchedCriterionId: string;
  matchedCriterionTitle: string;
  eligibility: CertificateEligibility;
  quantityCounted: number;
  rawPoints: number;
  reasoning: string;
  source: CertificateSource;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface HostedFile {
  id: string;
  title: string;
  description: string;
  category: HostedFileCategory;
  visibility: HostedFileVisibility;
  fileName: string;
  contentType: string;
  extension: string;
  sizeBytes: number;
  downloadUrl: string;
  storagePath: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  institution: string;
  specialty: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CriterionScoreSummary {
  criterion: RubricCriterion;
  certificates: CertificateRecord[];
  rawTotal: number;
  cappedPoints: number;
  remainingPotential: number;
  isCapped: boolean;
}

export interface ScoreBreakdown {
  totalScore: number;
  rawTotalScore: number;
  maxTotalScore: number;
  completionPercent: number;
  certificatesCount: number;
  validCount: number;
  reviewCount: number;
  ineligibleCount: number;
  unmatchedCertificates: CertificateRecord[];
  byCriterion: CriterionScoreSummary[];
}

// Synchronized verbatim with firebase-blueprint.json maxLength boundaries
export const FIELD_LIMITS = {
  editalTitle: 180,
  editalInstitution: 140,
  editalSpecialty: 120,
  editalDescription: 1500,
  maxCriteria: 50,
  certFileName: 200,
  certDocumentTitle: 220,
  certInstitution: 160,
  certIssueDate: 40,
  certCriterionId: 80,
  certCriterionTitle: 200,
  certReasoning: 1500,
  fileTitle: 180,
  fileDescription: 800,
  fileName: 220,
  fileContentType: 140,
  fileExtension: 20,
  fileUrl: 1200,
  storagePath: 400,
  userDisplayName: 120,
  userEmail: 180,
  userPhotoURL: 500,
  userInstitution: 140,
  userSpecialty: 120,
} as const;

export interface LandingPageConfig {
  brandName: string;
  eyebrow: string;
  headline: string;
  subheadline: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  heroHelperText: string;
  heroImageUrl: string;
  highlight1: string;
  highlight2: string;
  highlight3: string;
  sectionTitle: string;
  sectionSubtitle: string;
  step1Title: string;
  step1Description: string;
  step2Title: string;
  step2Description: string;
  step3Title: string;
  step3Description: string;
  footerLeftText: string;
  footerRightText: string;
}

export const DEFAULT_LANDING_PAGE_CONFIG: LandingPageConfig = {
  brandName: 'ResiScore',
  eyebrow: 'Avaliação curricular para residência médica e multiprofissional',
  headline: 'Pontuação exata de currículos a partir dos editais oficiais.',
  subheadline:
    'Cadastre os editais de residência com seus critérios de pontuação e permita que seus alunos enviem certificados em PDF ou imagem para verificar enquadramento, requisitos e nota final com respeito automático aos tetos de cada critério.',
  primaryCtaLabel: 'Entrar como Coordenador',
  secondaryCtaLabel: 'Entrar como Aluno',
  heroHelperText:
    'O painel de coordenação é liberado automaticamente ao entrar com a conta Google autorizada.',
  heroImageUrl: '/src/assets/images/resiscore_academic_hero_1797966818590.jpg',
  highlight1: 'Leitura de PDF e imagem',
  highlight2: 'Cálculo automático de tetos',
  highlight3: 'Exportação em CSV e impressão',
  sectionTitle: 'Do edital oficial à nota final em três etapas objetivas',
  sectionSubtitle: 'Sem planilhas manuais propensas a erro de teto ou critérios esquecidos.',
  step1Title: 'Cadastro e extração do edital',
  step1Description:
    'A coordenação envia o PDF do edital ou preenche os critérios. Cada critério registra pontuação por unidade, limite máximo e exigências de validação.',
  step2Title: 'Envio de certificados pelo aluno',
  step2Description:
    'O candidato seleciona o edital desejado e anexa seus certificados em PDF ou foto. O sistema lê carga horária, datas e instituição para enquadrar o documento.',
  step3Title: 'Matriz de pontuação e margem',
  step3Description:
    'Visualize imediatamente a nota calculada, quais itens atingiram o teto, onde ainda há pontos disponíveis e quais documentos exigem revisão.',
  footerLeftText: 'Dados salvos com segurança por conta Google individual',
  footerRightText: 'ResiScore · Plataforma de Análise Curricular para Residência',
};
