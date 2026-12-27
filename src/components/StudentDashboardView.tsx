import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  FolderOpen,
  Loader2,
  Lock,
  Search,
  Trash2,
} from 'lucide-react';
import type { Analysis, Edital } from '../types';
import { formatScore } from '../utils/scoring';

interface StudentDashboardViewProps {
  editais: Edital[];
  analyses: Analysis[];
  loading: boolean;
  onStartAnalysis: (edital: Edital) => Promise<void>;
  onOpenAnalysis: (analysis: Analysis) => void;
  onDeleteAnalysis: (analysis: Analysis) => Promise<void>;
}

export function StudentDashboardView({
  editais,
  analyses,
  loading,
  onStartAnalysis,
  onOpenAnalysis,
  onDeleteAnalysis,
}: StudentDashboardViewProps) {
  const [search, setSearch] = useState('');
  const [previewEditalId, setPreviewEditalId] = useState<string | null>(null);
  const [startingEditalId, setStartingEditalId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Analysis | null>(null);
  const [deleting, setDeleting] = useState(false);

  const publishedEditais = useMemo(
    () => editais.filter((e) => e.status === 'published'),
    [editais],
  );

  const filteredEditais = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return publishedEditais;
    return publishedEditais.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.institution.toLowerCase().includes(q) ||
        e.specialty.toLowerCase().includes(q) ||
        String(e.year).includes(q),
    );
  }, [publishedEditais, search]);

  const analysisByEditalId = useMemo(() => {
    const map = new Map<string, Analysis>();
    for (const a of analyses) {
      if (!map.has(a.editalId)) {
        map.set(a.editalId, a);
      }
    }
    return map;
  }, [analyses]);

  const handleStart = async (edital: Edital) => {
    const existing = analysisByEditalId.get(edital.id);
    if (existing) {
      onOpenAnalysis(existing);
      return;
    }
    setStartingEditalId(edital.id);
    try {
      await onStartAnalysis(edital);
    } finally {
      setStartingEditalId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDeleteAnalysis(confirmDelete);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Section 1: My Saved Analyses */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Análise Curricular do Aluno
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Selecione um edital de residência e envie seus certificados para calcular sua pontuação.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : analyses.length > 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-700">
                Minhas Análises Salvas ({analyses.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">Edital</th>
                    <th className="py-3 px-4 text-right">Certificados</th>
                    <th className="py-3 px-4 text-right">Pontuação</th>
                    <th className="py-3 px-4">Situação</th>
                    <th className="py-3 px-5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {analyses.map((analysis) => {
                    const pct =
                      analysis.editalMaxScore > 0
                        ? Math.min(100, Math.round((analysis.totalScore / analysis.editalMaxScore) * 100))
                        : 0;
                    return (
                      <tr key={analysis.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-5">
                          <p className="font-medium text-slate-900">{analysis.editalTitle}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {analysis.editalInstitution}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-xs text-slate-700">
                          {analysis.certificatesCount} enviados ({analysis.validCount} válidos)
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular">
                          <span className="font-semibold text-teal-800">
                            {formatScore(analysis.totalScore)}
                          </span>
                          <span className="text-slate-400">
                            {' '}
                            / {formatScore(analysis.editalMaxScore)}
                          </span>
                          <span className="block text-[11px] text-slate-500">{pct}% do teto</span>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {analysis.status === 'completed' ? (
                            <span className="inline-flex items-center gap-1 text-slate-700 font-medium whitespace-nowrap">
                              <Lock className="w-3.5 h-3.5" />
                              Finalizada
                            </span>
                          ) : (
                            <span className="text-teal-800 font-medium whitespace-nowrap">
                              Em andamento
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenAnalysis(analysis)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              Abrir análise
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(analysis)}
                              title="Excluir análise"
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center gap-4">
            <FolderOpen className="w-6 h-6 text-slate-400 shrink-0" />
            <div>
              <p className="text-sm font-medium text-slate-900">
                Você ainda não iniciou nenhuma análise curricular.
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Escolha um dos editais publicados abaixo para enviar seus certificados e verificar sua nota.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Published Editais Catalog */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Editais Disponíveis ({publishedEditais.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Consulte os critérios oficiais de cada banca ou inicie o envio dos seus certificados.
            </p>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar edital ou instituição..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2].map((i) => (
              <div key={i} className="h-44 bg-white border border-slate-200 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filteredEditais.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <FileCheck2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900">
              {publishedEditais.length === 0
                ? 'Nenhum edital publicado no momento'
                : 'Nenhum edital encontrado para esta busca'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {publishedEditais.length === 0
                ? 'A coordenação ainda não publicou editais de residência. Assim que publicados, eles aparecerão aqui.'
                : 'Tente buscar por outro nome de instituição ou especialidade.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {filteredEditais.map((edital) => {
              const existingAnalysis = analysisByEditalId.get(edital.id);
              const isPreviewOpen = previewEditalId === edital.id;
              const isStarting = startingEditalId === edital.id;

              return (
                <article
                  key={edital.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 text-xs text-slate-500 mb-1.5">
                      <span>
                        {edital.institution} · {edital.year}
                      </span>
                      <span className="font-mono-tabular font-medium text-slate-700">
                        Máx. {formatScore(edital.maxTotalScore)} pts
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-slate-900">
                      {edital.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {edital.specialty} · {edital.criteriaCount} critérios de pontuação
                    </p>

                    {edital.description && (
                      <p className="text-sm text-slate-600 mt-3 line-clamp-2 leading-relaxed">
                        {edital.description}
                      </p>
                    )}

                    {isPreviewOpen && (
                      <div className="mt-4 pt-4 border-t border-slate-200 space-y-2">
                        <p className="text-xs font-semibold text-slate-700">
                          Critérios de pontuação
                        </p>
                        <ul className="space-y-1.5 text-xs text-slate-600">
                          {edital.criteria.map((c) => (
                            <li
                              key={c.id}
                              className="flex items-baseline justify-between gap-3"
                            >
                              <span className="truncate">
                                {c.title}{' '}
                                <span className="text-slate-400">({c.unitLabel})</span>
                              </span>
                              <span className="font-mono-tabular text-slate-800 shrink-0">
                                {formatScore(c.pointsPerUnit)} / teto {formatScore(c.maxPoints)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewEditalId(isPreviewOpen ? null : edital.id)
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                      >
                        {isPreviewOpen ? (
                          <>
                            Ocultar critérios <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            Ver critérios ({edital.criteriaCount}) <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                      {edital.fileUrl && (
                        <a
                          href={edital.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-teal-800 hover:underline whitespace-nowrap"
                        >
                          Baixar edital original
                        </a>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isStarting}
                      onClick={() => void handleStart(edital)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isStarting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Iniciando...
                        </>
                      ) : existingAnalysis ? (
                        <>
                          Continuar análise ({formatScore(existingAnalysis.totalScore)} pts)
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Enviar certificados
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Delete Analysis Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <h3 className="font-display text-base font-bold text-slate-900">
              Excluir análise curricular?
            </h3>
            <p className="text-sm text-slate-600 mt-2">
              Todos os certificados registrados na análise de{' '}
              <strong>{confirmDelete.editalTitle}</strong> serão removidos permanentemente.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Excluindo...' : 'Excluir análise'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
