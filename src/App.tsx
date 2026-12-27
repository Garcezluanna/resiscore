import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  GraduationCap,
  LayoutTemplate,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInScreen } from './components/SignInScreen';
import { AdminEditaisView } from './components/AdminEditaisView';
import { EditalEditorModal } from './components/EditalEditorModal';
import { StudentDashboardView } from './components/StudentDashboardView';
import { AnalysisWorkspace } from './components/AnalysisWorkspace';
import { FilesRepositoryView } from './components/FilesRepositoryView';
import { AcademicEventsView } from './components/AcademicEventsView';
import { LandingPageEditorView } from './components/LandingPageEditorView';
import {
  addCertificateAndSyncScore,
  completeAnalysis,
  createAnalysis,
  createHostedFileRecord,
  deleteAnalysis,
  deleteCertificateAndSyncScore,
  deleteEdital,
  deleteHostedFileRecord,
  fetchAnalysisCertificates,
  fetchEditais,
  fetchHostedFiles,
  fetchUserAnalyses,
  reopenAnalysisAdmin,
  saveEdital,
  seedSampleEditais,
  toggleEditalStatus,
  toggleHostedFileVisibility,
  updateCertificateAndSyncScore,
  type CertificateInput,
  type CreateHostedFileInput,
  type SaveEditalInput,
} from './services/firestoreService';
import { deleteFromFirebaseStorage } from './services/storageService';
import type { Analysis, CertificateRecord, Edital, EditalStatus, HostedFile } from './types';

type ActiveSection =
  | 'admin_editais'
  | 'landing_editor'
  | 'student_hub'
  | 'analysis_workspace'
  | 'files_repository'
  | 'academic_events';

function PlatformShell() {
  const {
    user,
    isAdmin,
    intendedRole,
    authReady,
    profileWarning,
    signInWithGoogle,
    signOutUser,
    clearIntendedRole,
  } = useAuth();

  const [section, setSection] = useState<ActiveSection>('student_hub');
  const [sectionInitialized, setSectionInitialized] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [editais, setEditais] = useState<Edital[]>([]);
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [hostedFiles, setHostedFiles] = useState<HostedFile[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataWarning, setDataWarning] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Admin modal state
  const [editalModalOpen, setEditalModalOpen] = useState(false);
  const [editingEdital, setEditingEdital] = useState<Edital | null>(null);

  // Active analysis workspace state
  const [activeAnalysisId, setActiveAnalysisId] = useState<string | null>(null);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [loadingCerts, setLoadingCerts] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 3600);
  };

  useEffect(() => {
    if (authReady && user && !sectionInitialized) {
      if (intendedRole === 'student') {
        setSection('student_hub');
      } else {
        setSection(isAdmin ? 'admin_editais' : 'student_hub');
      }
      setSectionInitialized(true);
    }
    if (!user) {
      setSectionInitialized(false);
      setActiveAnalysisId(null);
      setEditais([]);
      setAnalyses([]);
      setHostedFiles([]);
      setCertificates([]);
      setDataWarning(null);
    }
  }, [authReady, user, isAdmin, intendedRole, sectionInitialized]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    setLoadingData(true);
    setDataWarning(null);
    try {
      const [editaisRes, analysesRes, filesRes] = await Promise.allSettled([
        fetchEditais(isAdmin),
        fetchUserAnalyses(user.uid),
        fetchHostedFiles(isAdmin),
      ]);

      if (editaisRes.status === 'fulfilled') {
        setEditais(editaisRes.value);
      }
      if (analysesRes.status === 'fulfilled') {
        setAnalyses(analysesRes.value);
      }
      if (filesRes.status === 'fulfilled') {
        setHostedFiles(filesRes.value);
      }

      const rejectedReasons = [editaisRes, analysesRes, filesRes]
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason || '')));

      if (rejectedReasons.length > 0) {
        const isTimeout = rejectedReasons.some((m) => m.toLowerCase().includes('tempo limite'));
        setDataWarning(
          isTimeout
            ? 'O Cloud Firestore demorou para responder. Recarregue a página ou tente novamente em instantes.'
            : 'Algumas coleções retornaram erro de permissão. Confirme que você entrou com sua conta Google verificada.',
        );
      }
    } finally {
      setLoadingData(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    if (authReady && user) {
      void loadWorkspaceData();
    }
  }, [authReady, user, loadWorkspaceData]);

  const activeAnalysis = useMemo(
    () => analyses.find((a) => a.id === activeAnalysisId) || null,
    [analyses, activeAnalysisId],
  );

  const activeEdital = useMemo(() => {
    if (!activeAnalysis) return null;
    return editais.find((e) => e.id === activeAnalysis.editalId) || null;
  }, [activeAnalysis, editais]);

  const openAnalysisWorkspace = useCallback(
    async (analysis: Analysis) => {
      if (!user) return;
      setActiveAnalysisId(analysis.id);
      setSection('analysis_workspace');
      setLoadingCerts(true);
      try {
        const loaded = await fetchAnalysisCertificates(analysis.id, user.uid);
        setCertificates(loaded);
      } finally {
        setLoadingCerts(false);
      }
    },
    [user],
  );

  // Admin handlers
  const handleSaveEdital = async (
    input: SaveEditalInput,
    existingId?: string,
    storageWarning?: string,
  ) => {
    if (!user) {
      throw new Error('Sessão expirada. Entre novamente como Coordenador para salvar o edital.');
    }
    const saved = await saveEdital(input, user.uid, existingId);
    setEditais((prev) => {
      const exists = prev.some((e) => e.id === saved.id);
      return exists ? prev.map((e) => (e.id === saved.id ? saved : e)) : [saved, ...prev];
    });
    if (storageWarning) {
      showToast(
        `${existingId ? 'Edital atualizado' : 'Edital cadastrado'} com sucesso (sem hospedar o PDF no Storage).`,
      );
    } else {
      showToast(existingId ? 'Edital atualizado com sucesso.' : 'Edital cadastrado com sucesso.');
    }
  };

  const handleToggleEditalStatus = async (editalId: string, nextStatus: EditalStatus) => {
    await toggleEditalStatus(editalId, nextStatus);
    setEditais((prev) =>
      prev.map((e) => (e.id === editalId ? { ...e, status: nextStatus } : e)),
    );
    showToast(
      nextStatus === 'published'
        ? 'Edital publicado para os alunos.'
        : 'Edital movido para rascunho.',
    );
  };

  const handleDeleteEdital = async (editalId: string) => {
    const target = editais.find((e) => e.id === editalId);
    await deleteEdital(editalId);
    if (target?.storagePath) {
      void deleteFromFirebaseStorage(target.storagePath).catch(() => {});
    }
    setEditais((prev) => prev.filter((e) => e.id !== editalId));
    showToast('Edital excluído.');
  };

  const handleSeedSamples = async () => {
    if (!user) return;
    const created = await seedSampleEditais(user.uid);
    setEditais((prev) => [...created, ...prev]);
    showToast(`${created.length} editais de referência carregados.`);
  };

  // Hosted Files handlers
  const handleFileUploaded = async (input: CreateHostedFileInput) => {
    const saved = await createHostedFileRecord(input);
    setHostedFiles((prev) => [saved, ...prev]);
    showToast('Arquivo hospedado no Firebase Storage.');
  };

  const handleToggleFileVisibility = async (file: HostedFile) => {
    const nextVis = file.visibility === 'published' ? 'private' : 'published';
    await toggleHostedFileVisibility(file.id, nextVis);
    setHostedFiles((prev) =>
      prev.map((f) => (f.id === file.id ? { ...f, visibility: nextVis } : f)),
    );
    showToast(
      nextVis === 'published'
        ? 'Arquivo publicado para alunos.'
        : 'Arquivo restrito à coordenação.',
    );
  };

  const handleDeleteHostedFile = async (file: HostedFile) => {
    await deleteFromFirebaseStorage(file.storagePath).catch(() => {});
    await deleteHostedFileRecord(file.id);
    setHostedFiles((prev) => prev.filter((f) => f.id !== file.id));
    showToast('Arquivo removido do Firebase Storage.');
  };

  // Student handlers
  const handleStartAnalysis = async (edital: Edital) => {
    if (!user) return;
    const existing = analyses.find((a) => a.editalId === edital.id);
    if (existing) {
      await openAnalysisWorkspace(existing);
      return;
    }
    const created = await createAnalysis(user.uid, edital);
    setAnalyses((prev) => [created, ...prev]);
    setCertificates([]);
    setActiveAnalysisId(created.id);
    setSection('analysis_workspace');
  };

  const handleDeleteAnalysis = async (analysis: Analysis) => {
    if (!user) return;
    await deleteAnalysis(analysis.id, user.uid);
    setAnalyses((prev) => prev.filter((a) => a.id !== analysis.id));
    if (activeAnalysisId === analysis.id) {
      setActiveAnalysisId(null);
      setSection('student_hub');
    }
    showToast('Análise excluída.');
  };

  const refreshAnalysisSummaryInState = (updatedCerts: CertificateRecord[]) => {
    if (!activeAnalysis || !activeEdital) return;
    setCertificates(updatedCerts);
    const validCount = updatedCerts.filter((c) => c.eligibility === 'valid').length;
    const reviewCount = updatedCerts.filter((c) => c.eligibility === 'needs_review').length;
    let sumCapped = 0;
    for (const crit of activeEdital.criteria) {
      const raw = updatedCerts
        .filter((c) => c.matchedCriterionId === crit.id && c.eligibility === 'valid')
        .reduce((acc, c) => acc + c.rawPoints, 0);
      sumCapped += Math.min(raw, crit.maxPoints);
    }
    const totalScore = Math.round(Math.min(sumCapped, activeEdital.maxTotalScore) * 100) / 100;

    setAnalyses((prev) =>
      prev.map((a) =>
        a.id === activeAnalysis.id
          ? {
              ...a,
              totalScore,
              certificatesCount: updatedCerts.length,
              validCount,
              reviewCount,
            }
          : a,
      ),
    );
  };

  const handleAddCertificate = async (input: CertificateInput) => {
    if (!user || !activeAnalysis || !activeEdital) return;
    const { updatedCerts } = await addCertificateAndSyncScore(
      activeAnalysis.id,
      user.uid,
      activeEdital,
      certificates,
      input,
    );
    refreshAnalysisSummaryInState(updatedCerts);
  };

  const handleUpdateCertificate = async (certId: string, input: CertificateInput) => {
    if (!activeAnalysis || !activeEdital) return;
    const updatedCerts = await updateCertificateAndSyncScore(
      activeAnalysis.id,
      certId,
      activeEdital,
      certificates,
      input,
    );
    refreshAnalysisSummaryInState(updatedCerts);
    showToast('Certificado atualizado e pontuação recalculada.');
  };

  const handleDeleteCertificate = async (certId: string) => {
    if (!activeAnalysis || !activeEdital) return;
    const target = certificates.find((c) => c.id === certId);
    const updatedCerts = await deleteCertificateAndSyncScore(
      activeAnalysis.id,
      certId,
      activeEdital,
      certificates,
    );
    if (target?.storagePath) {
      void deleteFromFirebaseStorage(target.storagePath).catch(() => {});
    }
    refreshAnalysisSummaryInState(updatedCerts);
    showToast('Certificado removido.');
  };

  const handleCompleteAnalysis = async () => {
    if (!activeAnalysis) return;
    await completeAnalysis(activeAnalysis.id);
    setAnalyses((prev) =>
      prev.map((a) => (a.id === activeAnalysis.id ? { ...a, status: 'completed' } : a)),
    );
    showToast('Análise finalizada com sucesso.');
  };

  const handleReopenAnalysis = async () => {
    if (!activeAnalysis || !isAdmin) return;
    await reopenAnalysisAdmin(activeAnalysis.id);
    setAnalyses((prev) =>
      prev.map((a) => (a.id === activeAnalysis.id ? { ...a, status: 'in_progress' } : a)),
    );
    showToast('Análise reaberta para edição.');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-display text-lg font-bold text-slate-900">ResiScore</p>
          <p className="text-xs text-slate-500">Carregando sessão...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  const breadcrumbText =
    section === 'admin_editais'
      ? 'Coordenação / Editais'
      : section === 'landing_editor'
        ? 'Coordenação / Editar Página Inicial'
        : section === 'files_repository'
          ? 'Firebase Storage / Repositório de Arquivos'
          : section === 'academic_events'
            ? 'Calendário / Eventos Acadêmicos e Congressos'
            : section === 'analysis_workspace' && activeAnalysis
              ? `Análises / ${activeAnalysis.editalInstitution} — ${activeAnalysis.editalTitle}`
              : 'Portal do Aluno / Editais e Análises';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0 no-print">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ResiScore
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setActiveAnalysisId(null);
                  setSection('admin_editais');
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  section === 'admin_editais'
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                Editais (Coordenação)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveAnalysisId(null);
                  setSection('landing_editor');
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  section === 'landing_editor'
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <LayoutTemplate className="w-4 h-4 shrink-0" />
                Página Inicial
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setActiveAnalysisId(null);
              setSection('student_hub');
            }}
            className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              section === 'student_hub' || section === 'analysis_workspace'
                ? 'bg-teal-50 text-teal-900'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            {isAdmin ? 'Visão do Aluno' : 'Minhas Análises'}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveAnalysisId(null);
              setSection('academic_events');
            }}
            className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              section === 'academic_events'
                ? 'bg-teal-50 text-teal-900'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <CalendarDays className="w-4 h-4 shrink-0" />
            Eventos Acadêmicos
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveAnalysisId(null);
              setSection('files_repository');
            }}
            className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              section === 'files_repository'
                ? 'bg-teal-50 text-teal-900'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            Arquivos e Materiais
          </button>

          {analyses.length > 0 && (
            <div className="pt-5">
              <p className="px-3 text-xs font-medium text-slate-400 mb-2">
                Análises recentes
              </p>
              <div className="space-y-0.5">
                {analyses.slice(0, 6).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void openAnalysisWorkspace(item)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs rounded-lg transition-colors cursor-pointer ${
                      activeAnalysisId === item.id && section === 'analysis_workspace'
                        ? 'bg-slate-100 text-slate-900 font-medium'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="truncate text-left">{item.editalTitle}</span>
                    <span className="font-mono-tabular text-teal-800 shrink-0">
                      {item.totalScore.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </nav>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Usuário'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-teal-100 text-teal-900 font-semibold text-xs flex items-center justify-center shrink-0">
                {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {user.displayName || 'Usuário'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {isAdmin ? 'Coordenação' : 'Candidato'} · {user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Abrir menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <p className="text-sm font-medium text-slate-600 truncate">{breadcrumbText}</p>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            {isAdmin && section === 'admin_editais' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveAnalysisId(null);
                    setSection('landing_editor');
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  Editar Página Inicial
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEdital(null);
                    setEditalModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Novo Edital
                </button>
              </>
            )}
          </div>
        </header>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1 no-print">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSection('admin_editais');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 rounded-lg"
                >
                  Editais (Coordenação)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSection('landing_editor');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 rounded-lg"
                >
                  Página Inicial
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setSection('student_hub');
                setMobileMenuOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 rounded-lg"
            >
              {isAdmin ? 'Visão do Aluno' : 'Minhas Análises'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSection('academic_events');
                setMobileMenuOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 rounded-lg"
            >
              Eventos Acadêmicos
            </button>
            <button
              type="button"
              onClick={() => {
                setSection('files_repository');
                setMobileMenuOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 rounded-lg"
            >
              Arquivos e Materiais
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full text-left px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-lg"
            >
              Sair da conta
            </button>
          </div>
        )}

        {/* Toast feedback */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-lg shadow-lg flex items-center gap-2 no-print">
            <FileCheck2 className="w-4 h-4 text-teal-400 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-5">
          {intendedRole === 'coordinator' && !isAdmin && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-900 no-print">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
                <p>
                  A conta conectada (<strong>{user.email}</strong>) está cadastrada como{' '}
                  <strong>Aluno</strong>. Para entrar como Coordenador, acesse com a conta{' '}
                  <strong>luannahpaula@gmail.com</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await signOutUser();
                    await signInWithGoogle('coordinator');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Trocar conta Google
                </button>
                <button
                  type="button"
                  onClick={clearIntendedRole}
                  className="px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}

          {(profileWarning || dataWarning) && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start justify-between gap-3 text-xs text-amber-900 no-print">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
                <span>{dataWarning || profileWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => setDataWarning(null)}
                className="font-medium underline shrink-0 cursor-pointer"
              >
                Ocultar
              </button>
            </div>
          )}

          {section === 'admin_editais' && isAdmin && (
            <AdminEditaisView
              editais={editais}
              loading={loadingData}
              onNewEdital={() => {
                setEditingEdital(null);
                setEditalModalOpen(true);
              }}
              onEditEdital={(edital) => {
                setEditingEdital(edital);
                setEditalModalOpen(true);
              }}
              onToggleStatus={handleToggleEditalStatus}
              onDeleteEdital={handleDeleteEdital}
              onSeedSamples={handleSeedSamples}
              onTestAsStudent={(edital) => void handleStartAnalysis(edital)}
            />
          )}

          {section === 'landing_editor' && isAdmin && (
            <LandingPageEditorView userId={user.uid} onSaved={(msg) => showToast(msg)} />
          )}

          {section === 'student_hub' && (
            <StudentDashboardView
              editais={editais}
              analyses={analyses}
              loading={loadingData}
              onStartAnalysis={handleStartAnalysis}
              onOpenAnalysis={(analysis) => void openAnalysisWorkspace(analysis)}
              onDeleteAnalysis={handleDeleteAnalysis}
            />
          )}

          {section === 'academic_events' && <AcademicEventsView isAdmin={isAdmin} />}

          {section === 'files_repository' && (
            <FilesRepositoryView
              files={hostedFiles}
              loading={loadingData}
              isAdmin={isAdmin}
              userId={user.uid}
              userName={user.displayName || user.email || 'Coordenação'}
              onFileUploaded={handleFileUploaded}
              onToggleVisibility={handleToggleFileVisibility}
              onDeleteFile={handleDeleteHostedFile}
            />
          )}

          {section === 'analysis_workspace' && activeAnalysis && activeEdital && (
            <AnalysisWorkspace
              analysis={activeAnalysis}
              edital={activeEdital}
              certificates={certificates}
              loadingCertificates={loadingCerts}
              isAdmin={isAdmin}
              onBack={() => {
                setActiveAnalysisId(null);
                setSection('student_hub');
              }}
              onAddCertificate={handleAddCertificate}
              onUpdateCertificate={handleUpdateCertificate}
              onDeleteCertificate={handleDeleteCertificate}
              onCompleteAnalysis={handleCompleteAnalysis}
              onReopenAnalysis={isAdmin ? handleReopenAnalysis : undefined}
            />
          )}

          {section === 'analysis_workspace' && (!activeAnalysis || !activeEdital) && (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">
                O edital vinculado a esta análise não está mais disponível.
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveAnalysisId(null);
                  setSection('student_hub');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                Voltar aos editais
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Edital Editor Modal */}
      {editalModalOpen && isAdmin && (
        <EditalEditorModal
          edital={editingEdital}
          onClose={() => {
            setEditalModalOpen(false);
            setEditingEdital(null);
          }}
          onSave={handleSaveEdital}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PlatformShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
