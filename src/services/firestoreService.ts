import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  DEFAULT_LANDING_PAGE_CONFIG,
  FIELD_LIMITS,
  type Analysis,
  type CertificateEligibility,
  type CertificateRecord,
  type CertificateSource,
  type Edital,
  type EditalStatus,
  type HostedFile,
  type HostedFileCategory,
  type HostedFileVisibility,
  type LandingPageConfig,
  type RubricCriterion,
  type UserProfile,
} from '../types';
import {
  clampNumber,
  clampString,
  computeScoreBreakdown,
  generateSafeId,
  SAMPLE_EDITAIS,
  sanitizeCriteria,
} from '../utils/scoring';

function timestampToMs(ts: Timestamp | null | undefined): number {
  if (!ts) return 0;
  return typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
}

const FIRESTORE_TIMEOUT_MS = 10000;

function withFirestoreTimeout<T>(promise: Promise<T>, ms = FIRESTORE_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          'Tempo limite ao conectar ao Cloud Firestore (resiscore-a0717). Verifique se o banco Firestore Database (default) foi criado e se a conexão está estável.',
        ),
      );
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function checkAdminStatus(user: User): Promise<boolean> {
  if (user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const newProfile = {
      uid: user.uid,
      displayName:
        clampString(
          user.displayName || user.email?.split('@')[0] || 'Candidato',
          FIELD_LIMITS.userDisplayName,
        ) || 'Candidato',
      email: clampString(user.email || 'usuario@resiscore.app', FIELD_LIMITS.userEmail),
      photoURL: clampString(user.photoURL || '', FIELD_LIMITS.userPhotoURL),
      institution: '',
      specialty: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    const createdSnap = await getDoc(ref);
    return (
      (createdSnap.data() as UserProfile) ||
      ({
        ...newProfile,
        createdAt: null,
        updatedAt: null,
      } as UserProfile)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchEditais(isAdmin: boolean): Promise<Edital[]> {
  const path = 'editais';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('status', '==', 'published'), limit(50));

    const snap = await withFirestoreTimeout(getDocs(q), 8000);
    const items: Edital[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Edital, 'id'>),
    }));
    items.sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface SaveEditalInput {
  title: string;
  institution: string;
  year: number;
  specialty: string;
  description: string;
  maxTotalScore: number;
  status: EditalStatus;
  criteria: Partial<RubricCriterion>[];
  fileUrl?: string;
  storagePath?: string;
  originalFileName?: string;
}

export async function saveEdital(
  input: SaveEditalInput,
  uid: string,
  existingId?: string,
): Promise<Edital> {
  const id = existingId || generateSafeId('edital');
  const path = `editais/${id}`;
  const ref = doc(db, 'editais', id);
  const criteria = sanitizeCriteria(input.criteria);

  const sanitizedFields = {
    title: clampString(input.title, FIELD_LIMITS.editalTitle) || 'Edital sem título',
    institution: clampString(input.institution, FIELD_LIMITS.editalInstitution) || 'Instituição',
    year: Math.round(clampNumber(input.year, 2000, 2040, new Date().getFullYear())),
    specialty: clampString(input.specialty, FIELD_LIMITS.editalSpecialty) || 'Acesso Direto',
    description: clampString(input.description, FIELD_LIMITS.editalDescription),
    maxTotalScore: clampNumber(input.maxTotalScore, 0.1, 1000, 10),
    status: input.status,
    criteriaCount: criteria.length,
    criteria,
    fileUrl: clampString(input.fileUrl || '', FIELD_LIMITS.fileUrl),
    storagePath: clampString(input.storagePath || '', FIELD_LIMITS.storagePath),
    originalFileName: clampString(input.originalFileName || '', FIELD_LIMITS.fileName),
  };

  const fallbackEdital: Edital = {
    id,
    ...sanitizedFields,
    createdBy: uid,
    createdAt: null,
    updatedAt: null,
  };

  try {
    if (existingId) {
      await withFirestoreTimeout(
        updateDoc(ref, {
          ...sanitizedFields,
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      await withFirestoreTimeout(
        setDoc(ref, {
          ...sanitizedFields,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }

    return fallbackEdital;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleEditalStatus(editalId: string, status: EditalStatus): Promise<void> {
  const path = `editais/${editalId}`;
  try {
    await updateDoc(doc(db, 'editais', editalId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEdital(editalId: string): Promise<void> {
  const path = `editais/${editalId}`;
  try {
    await deleteDoc(doc(db, 'editais', editalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleEditais(uid: string): Promise<Edital[]> {
  const created: Edital[] = [];
  for (const template of SAMPLE_EDITAIS) {
    const edital = await saveEdital(
      {
        title: template.title,
        institution: template.institution,
        year: template.year,
        specialty: template.specialty,
        description: template.description,
        maxTotalScore: template.maxTotalScore,
        status: 'published',
        criteria: template.criteria,
        fileUrl: '',
        storagePath: '',
        originalFileName: '',
      },
      uid,
    );
    created.push(edital);
  }
  return created;
}

// --- Hosted Files Repository (Firebase Storage + Firestore metadata) ---
export async function fetchHostedFiles(isAdmin: boolean): Promise<HostedFile[]> {
  const path = 'files';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('visibility', '==', 'published'), limit(100));

    const snap = await withFirestoreTimeout(getDocs(q), 8000);
    const items: HostedFile[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<HostedFile, 'id'>),
    }));
    items.sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CreateHostedFileInput {
  id?: string;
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
}

export async function createHostedFileRecord(input: CreateHostedFileInput): Promise<HostedFile> {
  const id = input.id || generateSafeId('file');
  const path = `files/${id}`;
  const ref = doc(db, 'files', id);

  const payload = {
    title: clampString(input.title, FIELD_LIMITS.fileTitle) || 'Arquivo',
    description: clampString(input.description, FIELD_LIMITS.fileDescription),
    category: input.category,
    visibility: input.visibility,
    fileName: clampString(input.fileName, FIELD_LIMITS.fileName) || 'arquivo',
    contentType: clampString(input.contentType, FIELD_LIMITS.fileContentType) || 'application/octet-stream',
    extension: clampString(input.extension, FIELD_LIMITS.fileExtension) || 'bin',
    sizeBytes: Math.max(1, Math.min(26214400, Math.round(input.sizeBytes))),
    downloadUrl: clampString(input.downloadUrl, FIELD_LIMITS.fileUrl),
    storagePath: clampString(input.storagePath, FIELD_LIMITS.storagePath),
    uploadedBy: input.uploadedBy,
    uploadedByName: clampString(input.uploadedByName, FIELD_LIMITS.userDisplayName) || 'Coordenação',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await withFirestoreTimeout(setDoc(ref, payload));
    return {
      id,
      title: payload.title,
      description: payload.description,
      category: payload.category,
      visibility: payload.visibility,
      fileName: payload.fileName,
      contentType: payload.contentType,
      extension: payload.extension,
      sizeBytes: payload.sizeBytes,
      downloadUrl: payload.downloadUrl,
      storagePath: payload.storagePath,
      uploadedBy: payload.uploadedBy,
      uploadedByName: payload.uploadedByName,
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleHostedFileVisibility(
  fileId: string,
  visibility: HostedFileVisibility,
): Promise<void> {
  const path = `files/${fileId}`;
  try {
    await updateDoc(doc(db, 'files', fileId), {
      visibility,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHostedFileRecord(fileId: string): Promise<void> {
  const path = `files/${fileId}`;
  try {
    await deleteDoc(doc(db, 'files', fileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Student Analyses & Certificates ---
export async function fetchUserAnalyses(uid: string): Promise<Analysis[]> {
  const path = 'analyses';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await withFirestoreTimeout(getDocs(q), 8000);
    const items: Analysis[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Analysis, 'id'>),
    }));
    items.sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAnalysis(uid: string, edital: Edital): Promise<Analysis> {
  const id = generateSafeId('analise');
  const path = `analyses/${id}`;
  const ref = doc(db, 'analyses', id);

  const payload = {
    userId: uid,
    editalId: edital.id,
    editalTitle: clampString(edital.title, FIELD_LIMITS.editalTitle),
    editalInstitution: clampString(edital.institution, FIELD_LIMITS.editalInstitution),
    editalMaxScore: clampNumber(edital.maxTotalScore, 0.1, 1000, 10),
    totalScore: 0,
    certificatesCount: 0,
    validCount: 0,
    reviewCount: 0,
    status: 'in_progress' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await withFirestoreTimeout(setDoc(ref, payload));
    return {
      id,
      userId: payload.userId,
      editalId: payload.editalId,
      editalTitle: payload.editalTitle,
      editalInstitution: payload.editalInstitution,
      editalMaxScore: payload.editalMaxScore,
      totalScore: 0,
      certificatesCount: 0,
      validCount: 0,
      reviewCount: 0,
      status: 'in_progress',
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function completeAnalysis(analysisId: string): Promise<void> {
  const path = `analyses/${analysisId}`;
  try {
    await updateDoc(doc(db, 'analyses', analysisId), {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenAnalysisAdmin(analysisId: string): Promise<void> {
  const path = `analyses/${analysisId}`;
  try {
    await updateDoc(doc(db, 'analyses', analysisId), {
      status: 'in_progress',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAnalysis(analysisId: string, uid: string): Promise<void> {
  const certsPath = `analyses/${analysisId}/certificates`;
  try {
    const certsSnap = await getDocs(
      query(collection(db, certsPath), where('userId', '==', uid), limit(200)),
    );
    const batch = writeBatch(db);
    certsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'analyses', analysisId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `analyses/${analysisId}`);
  }
}

export async function fetchAnalysisCertificates(
  analysisId: string,
  uid: string,
): Promise<CertificateRecord[]> {
  const path = `analyses/${analysisId}/certificates`;
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items: CertificateRecord[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CertificateRecord, 'id'>),
    }));
    items.sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CertificateInput {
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
}

export async function addCertificateAndSyncScore(
  analysisId: string,
  uid: string,
  edital: Edital,
  existingCerts: CertificateRecord[],
  input: CertificateInput,
): Promise<{ certificate: CertificateRecord; updatedCerts: CertificateRecord[] }> {
  const certId = generateSafeId('cert');
  const certPath = `analyses/${analysisId}/certificates/${certId}`;
  const certRef = doc(db, 'analyses', analysisId, 'certificates', certId);
  const analysisRef = doc(db, 'analyses', analysisId);

  const sanitized = {
    userId: uid,
    analysisId,
    fileName: clampString(input.fileName, FIELD_LIMITS.certFileName) || 'certificado',
    fileUrl: clampString(input.fileUrl || '', FIELD_LIMITS.fileUrl),
    storagePath: clampString(input.storagePath || '', FIELD_LIMITS.storagePath),
    documentTitle: clampString(input.documentTitle, FIELD_LIMITS.certDocumentTitle) || 'Certificado',
    institution: clampString(input.institution, FIELD_LIMITS.certInstitution),
    issueDate: clampString(input.issueDate, FIELD_LIMITS.certIssueDate),
    workloadHours: clampNumber(input.workloadHours, 0, 10000, 0),
    matchedCriterionId: clampString(input.matchedCriterionId, FIELD_LIMITS.certCriterionId),
    matchedCriterionTitle: clampString(input.matchedCriterionTitle, FIELD_LIMITS.certCriterionTitle),
    eligibility: input.eligibility,
    quantityCounted: clampNumber(input.quantityCounted, 0, 100, 1),
    rawPoints: input.eligibility === 'valid' ? clampNumber(input.rawPoints, 0, 1000, 0) : 0,
    reasoning: clampString(input.reasoning, FIELD_LIMITS.certReasoning),
    source: input.source,
  };

  const optimisticCert: CertificateRecord = {
    id: certId,
    ...sanitized,
    createdAt: null,
    updatedAt: null,
  };

  const nextCerts = [optimisticCert, ...existingCerts];
  const breakdown = computeScoreBreakdown(edital, nextCerts);

  try {
    const batch = writeBatch(db);
    batch.set(certRef, {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(analysisRef, {
      totalScore: breakdown.totalScore,
      certificatesCount: breakdown.certificatesCount,
      validCount: breakdown.validCount,
      reviewCount: breakdown.reviewCount,
      updatedAt: serverTimestamp(),
    });
    await withFirestoreTimeout(batch.commit());

    return {
      certificate: optimisticCert,
      updatedCerts: [optimisticCert, ...existingCerts],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, certPath);
  }
}

export async function updateCertificateAndSyncScore(
  analysisId: string,
  certId: string,
  edital: Edital,
  existingCerts: CertificateRecord[],
  updates: Omit<CertificateInput, 'fileName' | 'fileUrl' | 'storagePath'>,
): Promise<CertificateRecord[]> {
  const certPath = `analyses/${analysisId}/certificates/${certId}`;
  const certRef = doc(db, 'analyses', analysisId, 'certificates', certId);
  const analysisRef = doc(db, 'analyses', analysisId);

  const sanitizedUpdates = {
    documentTitle: clampString(updates.documentTitle, FIELD_LIMITS.certDocumentTitle) || 'Certificado',
    institution: clampString(updates.institution, FIELD_LIMITS.certInstitution),
    issueDate: clampString(updates.issueDate, FIELD_LIMITS.certIssueDate),
    workloadHours: clampNumber(updates.workloadHours, 0, 10000, 0),
    matchedCriterionId: clampString(updates.matchedCriterionId, FIELD_LIMITS.certCriterionId),
    matchedCriterionTitle: clampString(updates.matchedCriterionTitle, FIELD_LIMITS.certCriterionTitle),
    eligibility: updates.eligibility,
    quantityCounted: clampNumber(updates.quantityCounted, 0, 100, 1),
    rawPoints: updates.eligibility === 'valid' ? clampNumber(updates.rawPoints, 0, 1000, 0) : 0,
    reasoning: clampString(updates.reasoning, FIELD_LIMITS.certReasoning),
    source: updates.source,
  };

  const nextCerts = existingCerts.map((c) =>
    c.id === certId ? { ...c, ...sanitizedUpdates } : c,
  );
  const breakdown = computeScoreBreakdown(edital, nextCerts);

  try {
    const batch = writeBatch(db);
    batch.update(certRef, {
      ...sanitizedUpdates,
      updatedAt: serverTimestamp(),
    });
    batch.update(analysisRef, {
      totalScore: breakdown.totalScore,
      certificatesCount: breakdown.certificatesCount,
      validCount: breakdown.validCount,
      reviewCount: breakdown.reviewCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return nextCerts;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, certPath);
  }
}

export async function deleteCertificateAndSyncScore(
  analysisId: string,
  certId: string,
  edital: Edital,
  existingCerts: CertificateRecord[],
): Promise<CertificateRecord[]> {
  const certPath = `analyses/${analysisId}/certificates/${certId}`;
  const certRef = doc(db, 'analyses', analysisId, 'certificates', certId);
  const analysisRef = doc(db, 'analyses', analysisId);

  const nextCerts = existingCerts.filter((c) => c.id !== certId);
  const breakdown = computeScoreBreakdown(edital, nextCerts);

  try {
    const batch = writeBatch(db);
    batch.delete(certRef);
    batch.update(analysisRef, {
      totalScore: breakdown.totalScore,
      certificatesCount: breakdown.certificatesCount,
      validCount: breakdown.validCount,
      reviewCount: breakdown.reviewCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return nextCerts;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, certPath);
  }
}

// --- Public Landing Page Settings ---
const LANDING_CACHE_KEY = 'resiscore_landing_page_v1';

export function getCachedLandingPageConfig(): LandingPageConfig {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(LANDING_CACHE_KEY) : null;
    if (!raw) return DEFAULT_LANDING_PAGE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LandingPageConfig>;
    return { ...DEFAULT_LANDING_PAGE_CONFIG, ...parsed };
  } catch {
    return DEFAULT_LANDING_PAGE_CONFIG;
  }
}

function cacheLandingPageConfig(config: LandingPageConfig): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANDING_CACHE_KEY, JSON.stringify(config));
    }
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchLandingPageConfig(): Promise<LandingPageConfig> {
  try {
    const snap = await withFirestoreTimeout(
      getDoc(doc(db, 'site_settings', 'landing_page')),
      5000,
    );
    if (!snap.exists()) {
      return getCachedLandingPageConfig();
    }
    const data = snap.data() as Partial<LandingPageConfig>;
    const merged: LandingPageConfig = {
      ...DEFAULT_LANDING_PAGE_CONFIG,
      ...data,
    };
    cacheLandingPageConfig(merged);
    return merged;
  } catch {
    return getCachedLandingPageConfig();
  }
}

export async function saveLandingPageConfig(
  input: LandingPageConfig,
  uid: string,
): Promise<LandingPageConfig> {
  const path = 'site_settings/landing_page';
  const sanitized: LandingPageConfig = {
    brandName: clampString(input.brandName, 60) || DEFAULT_LANDING_PAGE_CONFIG.brandName,
    eyebrow: clampString(input.eyebrow, 140),
    headline: clampString(input.headline, 180) || DEFAULT_LANDING_PAGE_CONFIG.headline,
    subheadline: clampString(input.subheadline, 500),
    primaryCtaLabel:
      clampString(input.primaryCtaLabel, 60) || DEFAULT_LANDING_PAGE_CONFIG.primaryCtaLabel,
    secondaryCtaLabel:
      clampString(input.secondaryCtaLabel, 60) || DEFAULT_LANDING_PAGE_CONFIG.secondaryCtaLabel,
    heroHelperText: clampString(input.heroHelperText, 220),
    heroImageUrl: clampString(input.heroImageUrl, 1200),
    highlight1: clampString(input.highlight1, 80),
    highlight2: clampString(input.highlight2, 80),
    highlight3: clampString(input.highlight3, 80),
    sectionTitle: clampString(input.sectionTitle, 160),
    sectionSubtitle: clampString(input.sectionSubtitle, 260),
    step1Title: clampString(input.step1Title, 100),
    step1Description: clampString(input.step1Description, 360),
    step2Title: clampString(input.step2Title, 100),
    step2Description: clampString(input.step2Description, 360),
    step3Title: clampString(input.step3Title, 100),
    step3Description: clampString(input.step3Description, 360),
    footerLeftText: clampString(input.footerLeftText, 140),
    footerRightText: clampString(input.footerRightText, 140),
  };

  try {
    await withFirestoreTimeout(
      setDoc(doc(db, 'site_settings', 'landing_page'), {
        ...sanitized,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      }),
    );
    cacheLandingPageConfig(sanitized);
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
