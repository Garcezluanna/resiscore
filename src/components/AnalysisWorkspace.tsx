import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  FileCheck2,
  FileUp,
  Loader2,
  Lock,
  Plus,
  Printer,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { analyzeCertificateDocument, readFileAsBase64 } from '../services/apiService';
import type { CertificateInput } from '../services/firestoreService';
import { uploadToFirebaseStorage } from '../services/storageService';
import type {
  Analysis,
  CertificateEligibility,
  CertificateRecord,
  Edital,
} from '../types';
import { computeScoreBreakdown, exportBreakdownCsv, formatScore } from '../utils/scoring';
import { CertificateFormModal } from './CertificateFormModal';

interface AnalysisWorkspaceProps {
  analysis: Analysis;
  edital: Edital;
  certificates: CertificateRecord[];
  loadingCertificates: boolean;
  isAdmin: boolean;
  onBack: () => void;
  onAddCertificate: (input: CertificateInput) => Promise<void>;
  onUpdateCertificate: (certId: string, input: CertificateInput) => Promise<void>;
  onDeleteCertificate: (certId: string) => Promise<void>;
  onCompleteAnalysis: () => Promise<void>;
  onReopenAnalysis?: () => Promise<void>;
}

interface UploadQueueItem {
  id: string;
  fileName: string;
  status: 'pending' | 'analyzing' | 'done' | 'error';
  message?: string;
}

export function AnalysisWorkspace({
  analysis,
  edital,
  certificates,
  loadingCertificates,
  isAdmin,
  onBack,
  onAddCertificate,
  onUpdateCertificate,
  onDeleteCertificate,
  onCompleteAnalysis,
  onReopenAnalysis,
}: AnalysisWorkspaceProps) {
  const [viewMode, setViewMode] = useState<'rubric' | 'certificates'>('rubric');
  const [certFilter, setCertFilter] = useState<'all' | CertificateEligibility | 'unmatched'>('all');
  const [expandedCriteria, setExpandedCriteria] = useState<Record<string, boolean>>({});
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [editingCert, setEditingCert] = useState<CertificateRecord | null>(null);
  const [showManualModal, setShowManualModal] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLocked = analysis.status === 'completed';
  const breakdown = useMemo(
    () => computeScoreBreakdown(edital, certificates),
    [edital, certificates],
  );

  const filteredCertificates = useMemo(() => {
    if (certFilter === 'all') return certificates;
    if (certFilter === 'unmatched') {
      const validIds = new Set(edital.criteria.map((c) => c.id));
      return certificates.filter((c) => !c.matchedCriterionId || !validIds.has(c.matchedCriterionId));
    }
    return certificates.filter((c) => c.eligibility === certFilter);
  }, [certificates, certFilter, edital.criteria]);

  const toggleCriterion = (id: string) => {
    setExpandedCriteria((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const processFiles = async (fileList: FileList | File[]) => {
    if (isLocked) return;
    setWorkspaceError(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const initialQueue: UploadQueueItem[] = files.map((file, idx) => ({
      id: `${Date.now()}_${idx}`,
      fileName: file.name,
      status: 'pending',
    }));
    setQueue(initialQueue);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const itemId = initialQueue[i].id;

      setQueue((prev) =>
        prev.map((q) => (q.id === itemId ? { ...q, status: 'analyzing' } : q)),
      );

      try {
        const encoded = await readFileAsBase64(file);
        const [result, uploadedFile] = await Promise.all([
          analyzeCertificateDocument({
            fileData: encoded.base64,
            mimeType: encoded.mimeType,
            fileName: encoded.fileName,
            edital,
          }),
          uploadToFirebaseStorage(
            file,
            `certificates/${analysis.userId}/${analysis.id}`,
          ).catch(() => null),
        ]);

        const matchedCriterion = edital.criteria.find(
          (c) => c.id === result.matchedCriterionId,
        );
        const safeRawPoints =
          result.eligibility === 'valid' && matchedCriterion
            ? Math.min(
                Math.max(0, Number(result.rawPoints) || 0),
                matchedCriterion.maxPoints,
              )
            : 0;

        await onAddCertificate({
          fileName: encoded.fileName,
          fileUrl: uploadedFile?.downloadUrl || '',
          storagePath: uploadedFile?.storagePath || '',
          documentTitle: result.documentTitle || encoded.fileName,
          institution: result.institution || '',
          issueDate: result.issueDate || '',
          workloadHours: Number(result.workloadHours) || 0,
          matchedCriterionId: matchedCriterion?.id || '',
          matchedCriterionTitle: matchedCriterion?.title || '',
          eligibility: result.eligibility,
          quantityCounted: Number(result.quantityCounted) || 1,
          rawPoints: safeRawPoints,
          reasoning: result.reasoning || '',
          source: 'ai',
        });

        if (matchedCriterion) {
          setExpandedCriteria((prev) => ({ ...prev, [matchedCriterion.id]: true }));
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.id === itemId
              ? {
                  ...q,
                  status: 'done',
                  message: matchedCriterion
                    ? `${matchedCriterion.title} (+${formatScore(safeRawPoints)} pts)`
                    : 'Sem critério aplicável',
                }
              : q,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha na análise do arquivo.';
        setQueue((prev) =>
          prev.map((q) => (q.id === itemId ? { ...q, status: 'error', message: msg } : q)),
        );
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      void processFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const handleSaveModal = async (input: CertificateInput, existingCertId?: string) => {
    if (existingCertId) {
      await onUpdateCertificate(existingCertId, input);
    } else {
      await onAddCertificate(input);
    }
  };

  const handleLock = async () => {
    setBusyAction(true);
    try {
      await onCompleteAnalysis();
      setConfirmComplete(false);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Erro ao finalizar análise.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleReopen = async () => {
    if (!onReopenAnalysis) return;
    setBusyAction(true);
    try {
      await onReopenAnalysis();
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Erro ao reabrir análise.');
    } finally {
      setBusyAction(false);
    }
  };

  const remainingGlobalScore = Math.max(0, breakdown.maxTotalScore - breakdown.totalScore);

  return (
    <div className="space-y-6">
      {/* Top Contextual Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar para análises
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportBreakdownCsv(edital, breakdown)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir relatório
          </button>
          {!isLocked ? (
            <button
              type="button"
              onClick={() => setConfirmComplete(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Finalizar análise
            </button>
          ) : isAdmin && onReopenAnalysis ? (
            <button
              type="button"
              disabled={busyAction}
              onClick={handleReopen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              Reabrir análise
            </button>
          ) : null}
        </div>
      </div>

      {workspaceError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-sm text-red-800 no-print">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{workspaceError}</span>
        </div>
      )}

      {/* Primary Score Summary Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 print-break-avoid">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 pb-6 border-b border-slate-200">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
              <span>{edital.institution}</span>
              <span aria-hidden="true">·</span>
              <span>{edital.year}</span>
              <span aria-hidden="true">·</span>
              <span>{edital.specialty}</span>
              <span aria-hidden="true">·</span>
              <span className={isLocked ? 'text-slate-700 font-medium' : 'text-teal-800 font-medium'}>
                {isLocked ? 'Análise finalizada' : 'Em andamento'}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              {edital.title}
            </h1>
            {edital.description && (
              <p className="text-sm text-slate-600 mt-2 max-w-3xl leading-relaxed">
                {edital.description}
              </p>
            )}
          </div>

          <div className="lg:text-right shrink-0">
            <p className="text-xs text-slate-500">Pontuação total calculada</p>
            <div className="flex items-baseline lg:justify-end gap-1.5 mt-1">
              <span className="font-mono-tabular text-4xl font-semibold text-teal-800">
                {formatScore(breakdown.totalScore)}
              </span>
              <span className="font-mono-tabular text-base text-slate-500">
                / {formatScore(breakdown.maxTotalScore)}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-mono-tabular mt-1">
              {breakdown.completionPercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% da nota máxima
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="py-5 border-b border-slate-200">
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-700 rounded-full transition-all duration-300"
              style={{ width: `${breakdown.completionPercent}%` }}
            />
          </div>
        </div>

        {/* 4-Column Unboxed Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-5">
          <div>
            <p className="text-xs text-slate-500">Certificados válidos</p>
            <p className="font-mono-tabular text-xl font-semibold text-emerald-700 mt-1">
              {breakdown.validCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Pendentes de revisão</p>
            <p className="font-mono-tabular text-xl font-semibold text-amber-700 mt-1">
              {breakdown.reviewCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Não pontuam</p>
            <p className="font-mono-tabular text-xl font-semibold text-slate-600 mt-1">
              {breakdown.ineligibleCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Margem ainda disponível</p>
            <p className="font-mono-tabular text-xl font-semibold text-slate-900 mt-1">
              +{formatScore(remainingGlobalScore)} pts
            </p>
          </div>
        </div>
      </section>

      {/* Certificate Upload Deck (hidden when locked or printing) */}
      {!isLocked && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Enviar Certificados para Análise
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Anexe um ou vários comprovantes (PDF, PNG, JPG). Cada documento é confrontado com os{' '}
                {edital.criteria.length} critérios deste edital.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingCert(null);
                setShowManualModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Registrar manualmente
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border border-dashed rounded-xl p-7 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-teal-600 bg-teal-50/60'
                : 'border-slate-300 bg-slate-50 hover:border-teal-600 hover:bg-teal-50/20'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <FileUp className="w-7 h-7 text-teal-700 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-900">
              Arraste seus certificados aqui ou clique para selecionar arquivos
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Suporta múltiplos envios simultâneos · PDF, PNG, JPG ou WEBP (máx. 15 MB por arquivo)
            </p>
          </div>

          {/* Live Processing Queue */}
          {queue.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-700">
                  Fila de análise ({queue.filter((q) => q.status === 'done').length}/{queue.length})
                </p>
                {queue.every((q) => q.status === 'done' || q.status === 'error') && (
                  <button
                    type="button"
                    onClick={() => setQueue([])}
                    className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Limpar fila
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {queue.map((item) => (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-4 text-xs"
                  >
                    <span className="font-medium text-slate-800 truncate">{item.fileName}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.status === 'pending' && (
                        <span className="text-slate-500">Aguardando...</span>
                      )}
                      {item.status === 'analyzing' && (
                        <span className="inline-flex items-center gap-1.5 text-teal-800 font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Analisando certificado...
                        </span>
                      )}
                      {item.status === 'done' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {item.message}
                        </span>
                      )}
                      {item.status === 'error' && (
                        <span className="inline-flex items-center gap-1.5 text-red-700">
                          <XCircle className="w-3.5 h-3.5" />
                          {item.message}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* View Mode Switch + Content */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setViewMode('rubric')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'rubric'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Matriz por Critério ({edital.criteria.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('certificates')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'certificates'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos os Certificados ({certificates.length})
            </button>
          </div>

          {viewMode === 'certificates' && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
              {(
                [
                  { key: 'all', label: 'Todos' },
                  { key: 'valid', label: 'Válidos' },
                  { key: 'needs_review', label: 'Revisar' },
                  { key: 'ineligible', label: 'Não pontuam' },
                  { key: 'unmatched', label: 'Sem critério' },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setCertFilter(f.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    certFilter === f.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {loadingCertificates ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : viewMode === 'rubric' ? (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">Critério do Barema</th>
                    <th className="py-3 px-4">Regra</th>
                    <th className="py-3 px-4 text-right">Certificados</th>
                    <th className="py-3 px-4 text-right">Obtido / Teto</th>
                    <th className="py-3 px-5 text-right">Margem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {breakdown.byCriterion.map((row) => {
                    const isOpen = expandedCriteria[row.criterion.id] ?? row.certificates.length > 0;
                    return (
                      <React.Fragment key={row.criterion.id}>
                        <tr
                          onClick={() => toggleCriterion(row.criterion.id)}
                          className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-start gap-2.5">
                              <span className="mt-0.5 text-slate-400 shrink-0 no-print">
                                {isOpen ? (
                                  <ChevronDown className="w-4 h-4" />
                                ) : (
                                  <ChevronRight className="w-4 h-4" />
                                )}
                              </span>
                              <div>
                                <p className="text-xs text-slate-500">{row.criterion.category}</p>
                                <p className="font-medium text-slate-900 mt-0.5">
                                  {row.criterion.title}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">
                            <span className="font-mono-tabular font-medium text-slate-800">
                              {formatScore(row.criterion.pointsPerUnit)} pts
                            </span>{' '}
                            · {row.criterion.unitLabel}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-700">
                            {row.certificates.length}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-tabular">
                            <span
                              className={
                                row.cappedPoints > 0
                                  ? 'font-semibold text-teal-800'
                                  : 'text-slate-500'
                              }
                            >
                              {formatScore(row.cappedPoints)}
                            </span>
                            <span className="text-slate-400">
                              {' '}
                              / {formatScore(row.criterion.maxPoints)}
                            </span>
                            {row.rawTotal > row.criterion.maxPoints && (
                              <span className="block text-[11px] text-amber-700">
                                Limitado ao teto (bruto {formatScore(row.rawTotal)})
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono-tabular text-xs">
                            {row.isCapped ? (
                              <span className="text-emerald-700 font-medium">Teto atingido</span>
                            ) : (
                              <span className="text-slate-600">
                                +{formatScore(row.remainingPotential)} pts
                              </span>
                            )}
                          </td>
                        </tr>

                        {isOpen && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={5} className="px-5 py-4">
                              <div className="pl-6 space-y-3">
                                <div className="text-xs text-slate-600 space-y-1">
                                  {row.criterion.description && <p>{row.criterion.description}</p>}
                                  {row.criterion.requirements && (
                                    <p className="text-slate-500">
                                      <strong className="text-slate-700">Requisitos:</strong>{' '}
                                      {row.criterion.requirements}
                                    </p>
                                  )}
                                </div>

                                {row.certificates.length === 0 ? (
                                  <p className="text-xs text-slate-500 italic">
                                    Nenhum certificado vinculado a este critério ainda.
                                  </p>
                                ) : (
                                  <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg overflow-hidden">
                                    {row.certificates.map((cert) => (
                                      <CertificateItemRow
                                        key={cert.id}
                                        cert={cert}
                                        isLocked={isLocked}
                                        onEdit={() => {
                                          setEditingCert(cert);
                                          setShowManualModal(true);
                                        }}
                                        onDelete={() => void onDeleteCertificate(cert.id)}
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {breakdown.unmatchedCertificates.length > 0 && (
              <div className="border-t border-slate-200 p-5 bg-amber-50/40">
                <h3 className="text-xs font-semibold text-amber-900 mb-3">
                  Certificados sem critério correspondente ({breakdown.unmatchedCertificates.length})
                </h3>
                <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg overflow-hidden">
                  {breakdown.unmatchedCertificates.map((cert) => (
                    <CertificateItemRow
                      key={cert.id}
                      cert={cert}
                      isLocked={isLocked}
                      onEdit={() => {
                        setEditingCert(cert);
                        setShowManualModal(true);
                      }}
                      onDelete={() => void onDeleteCertificate(cert.id)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredCertificates.length === 0 ? (
              <div className="p-10 text-center">
                <FileCheck2 className="w-8 h-8 text-slate-400 mx-auto mb-2.5" />
                <p className="text-sm font-medium text-slate-900">
                  {certificates.length === 0
                    ? 'Nenhum certificado enviado ainda'
                    : 'Nenhum certificado corresponde a este filtro'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Envie PDFs ou fotos dos seus comprovantes acima para iniciar a contagem de pontos.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredCertificates.map((cert) => (
                  <CertificateItemRow
                    key={cert.id}
                    cert={cert}
                    showCriterionLabel
                    isLocked={isLocked}
                    onEdit={() => {
                      setEditingCert(cert);
                      setShowManualModal(true);
                    }}
                    onDelete={() => void onDeleteCertificate(cert.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Manual / Edit Certificate Modal */}
      {showManualModal && (
        <CertificateFormModal
          edital={edital}
          certificate={editingCert}
          onClose={() => {
            setShowManualModal(false);
            setEditingCert(null);
          }}
          onSave={handleSaveModal}
        />
      )}

      {/* Finalize Confirmation Modal */}
      {confirmComplete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <h3 className="font-display text-base font-bold text-slate-900">
              Finalizar e consolidar análise?
            </h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Sua pontuação atual de{' '}
              <strong className="font-mono-tabular text-slate-900">
                {formatScore(breakdown.totalScore)} / {formatScore(breakdown.maxTotalScore)}
              </strong>{' '}
              será consolidada e travada para alterações. Você poderá continuar exportando o
              relatório em CSV ou PDF a qualquer momento.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmComplete(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleLock}
                className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {busyAction ? 'Finalizando...' : 'Confirmar finalização'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CertificateItemRow({
  cert,
  showCriterionLabel = false,
  isLocked,
  onEdit,
  onDelete,
}: {
  cert: CertificateRecord;
  showCriterionLabel?: boolean;
  isLocked: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-900">{cert.documentTitle}</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          {cert.eligibility === 'valid' && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Válido
            </span>
          )}
          {cert.eligibility === 'needs_review' && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 whitespace-nowrap">
              <AlertTriangle className="w-3.5 h-3.5" />
              Revisar requisito
            </span>
          )}
          {cert.eligibility === 'ineligible' && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 whitespace-nowrap">
              <XCircle className="w-3.5 h-3.5" />
              Não pontua
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
          {cert.fileUrl ? (
            <a
              href={cert.fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-teal-800 hover:underline font-medium"
            >
              {cert.fileName}
            </a>
          ) : (
            <span>{cert.fileName}</span>
          )}
          {cert.institution && (
            <>
              <span aria-hidden="true">·</span>
              <span>{cert.institution}</span>
            </>
          )}
          {cert.issueDate && (
            <>
              <span aria-hidden="true">·</span>
              <span>{cert.issueDate}</span>
            </>
          )}
          {cert.workloadHours > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{cert.workloadHours}h</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{cert.source === 'ai' ? 'Análise automática' : 'Ajuste manual'}</span>
        </div>

        {showCriterionLabel && (
          <p className="text-xs text-teal-800 font-medium">
            Critério: {cert.matchedCriterionTitle || 'Não enquadrado no barema'}
          </p>
        )}

        {cert.reasoning && (
          <p className="text-xs text-slate-600 leading-relaxed pt-0.5">{cert.reasoning}</p>
        )}
      </div>

      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
        <span
          className={`font-mono-tabular text-sm font-semibold ${
            cert.eligibility === 'valid' ? 'text-teal-800' : 'text-slate-400'
          }`}
        >
          {cert.eligibility === 'valid' ? `+${formatScore(cert.rawPoints)} pts` : '0,00 pts'}
        </span>

        {!isLocked && (
          <div className="flex items-center gap-1 no-print">
            <button
              type="button"
              onClick={onEdit}
              title="Revisar ou alterar critério"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="Remover certificado"
              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
