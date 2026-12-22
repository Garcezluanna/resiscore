import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FilePlus2,
  Loader2,
  PlayCircle,
  Search,
  Trash2,
} from 'lucide-react';
import type { Edital, EditalStatus } from '../types';
import { formatScore } from '../utils/scoring';

interface AdminEditaisViewProps {
  editais: Edital[];
  loading: boolean;
  onNewEdital: () => void;
  onEditEdital: (edital: Edital) => void;
  onToggleStatus: (editalId: string, nextStatus: EditalStatus) => Promise<void>;
  onDeleteEdital: (editalId: string) => Promise<void>;
  onSeedSamples: () => Promise<void>;
  onTestAsStudent: (edital: Edital) => void;
}

export function AdminEditaisView({
  editais,
  loading,
  onNewEdital,
  onEditEdital,
  onToggleStatus,
  onDeleteEdital,
  onSeedSamples,
  onTestAsStudent,
}: AdminEditaisViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EditalStatus>('all');
  const [seeding, setSeeding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Edital | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return editais.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.institution.toLowerCase().includes(q) ||
        item.specialty.toLowerCase().includes(q) ||
        String(item.year).includes(q)
      );
    });
  }, [editais, search, statusFilter]);

  const publishedCount = editais.filter((e) => e.status === 'published').length;
  const draftCount = editais.length - publishedCount;

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSamples();
    } finally {
      setSeeding(false);
    }
  };

  const handleToggle = async (edital: Edital) => {
    setBusyId(edital.id);
    try {
      await onToggleStatus(edital.id, edital.status === 'published' ? 'draft' : 'published');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await onDeleteEdital(confirmDelete.id);
      setConfirmDelete(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Header Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Gestão de Editais e Baremas
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Cadastre editais oficiais de residência, revise os critérios de pontuação e publique para os alunos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookOpen className="w-4 h-4" />}
              Carregar modelos (ENARE, USP, PSU-MG)
            </button>
            <button
              type="button"
              onClick={onNewEdital}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              Novo Edital
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-5">
          <div>
            <p className="text-xs text-slate-500">Total de editais cadastrados</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
              {editais.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Publicados para alunos</p>
            <p className="font-mono-tabular text-2xl font-semibold text-teal-800 mt-1">
              {publishedCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Em rascunho</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-700 mt-1">
              {draftCount}
            </p>
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por instituição, edital, área ou ano..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(
            [
              { key: 'all', label: 'Todos' },
              { key: 'published', label: 'Publicados' },
              { key: 'draft', label: 'Rascunhos' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Data Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FilePlus2 className="w-9 h-9 text-slate-400 mx-auto mb-3" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              {editais.length === 0
                ? 'Nenhum edital cadastrado ainda'
                : 'Nenhum edital encontrado para este filtro'}
            </h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {editais.length === 0
                ? 'Envie um PDF de edital para extrair o barema automaticamente ou carregue os modelos de residência brasileiros para começar.'
                : 'Ajuste sua busca ou altere o filtro de visibilidade.'}
            </p>
            {editais.length === 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onNewEdital}
                  className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Cadastrar primeiro edital
                </button>
                <button
                  type="button"
                  onClick={handleSeed}
                  disabled={seeding}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {seeding ? 'Carregando...' : 'Carregar modelos de exemplo'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Edital e Instituição</th>
                  <th className="py-3 px-4">Área</th>
                  <th className="py-3 px-4 text-right">Critérios</th>
                  <th className="py-3 px-4 text-right">Nota Máx.</th>
                  <th className="py-3 px-4">Situação</th>
                  <th className="py-3 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((edital) => {
                  const isBusy = busyId === edital.id;
                  return (
                    <tr key={edital.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="font-medium text-slate-900">{edital.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {edital.institution} · {edital.year}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 text-xs">{edital.specialty}</td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular text-slate-700">
                        {edital.criteriaCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular font-medium text-slate-900">
                        {formatScore(edital.maxTotalScore)}
                      </td>
                      <td className="py-3.5 px-4">
                        {edital.status === 'published' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Publicado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
                            <Clock className="w-3.5 h-3.5" />
                            Rascunho
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onTestAsStudent(edital)}
                            title="Simular envio de certificados neste edital"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            Simular
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditEdital(edital)}
                            title="Editar critérios"
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggle(edital)}
                            title={edital.status === 'published' ? 'Mover para rascunho' : 'Publicar para alunos'}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {edital.status === 'published' ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDelete(edital)}
                            title="Excluir edital"
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer disabled:opacity-50"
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
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <h3 className="font-display text-base font-bold text-slate-900">
              Excluir edital?
            </h3>
            <p className="text-sm text-slate-600 mt-2">
              O edital <strong>{confirmDelete.title}</strong> será removido permanentemente do
              catálogo. Esta ação não pode ser desfeita.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {busyId === confirmDelete.id ? 'Excluindo...' : 'Excluir edital'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
