import React, { useMemo, useState } from 'react';
import { Loader2, X, AlertCircle } from 'lucide-react';
import {
  FIELD_LIMITS,
  type CertificateEligibility,
  type CertificateRecord,
  type Edital,
} from '../types';
import type { CertificateInput } from '../services/firestoreService';
import { formatScore } from '../utils/scoring';

interface CertificateFormModalProps {
  edital: Edital;
  certificate: CertificateRecord | null;
  onClose: () => void;
  onSave: (input: CertificateInput, existingCertId?: string) => Promise<void>;
}

export function CertificateFormModal({
  edital,
  certificate,
  onClose,
  onSave,
}: CertificateFormModalProps) {
  const [documentTitle, setDocumentTitle] = useState(certificate?.documentTitle || '');
  const [institution, setInstitution] = useState(certificate?.institution || '');
  const [issueDate, setIssueDate] = useState(certificate?.issueDate || '');
  const [workloadHours, setWorkloadHours] = useState<number>(certificate?.workloadHours || 0);
  const [matchedCriterionId, setMatchedCriterionId] = useState(
    certificate?.matchedCriterionId || edital.criteria[0]?.id || '',
  );
  const [eligibility, setEligibility] = useState<CertificateEligibility>(
    certificate?.eligibility || 'valid',
  );
  const [quantityCounted, setQuantityCounted] = useState<number>(
    certificate?.quantityCounted ?? 1,
  );
  const [reasoning, setReasoning] = useState(certificate?.reasoning || '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedCriterion = useMemo(
    () => edital.criteria.find((c) => c.id === matchedCriterionId) || null,
    [edital.criteria, matchedCriterionId],
  );

  const calculatedPoints = useMemo(() => {
    if (!selectedCriterion || eligibility !== 'valid') return 0;
    const raw = Math.max(0, quantityCounted) * selectedCriterion.pointsPerUnit;
    return Math.round(Math.min(raw, selectedCriterion.maxPoints) * 100) / 100;
  }, [selectedCriterion, eligibility, quantityCounted]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!documentTitle.trim()) {
      setError('Informe o título ou descrição da atividade do certificado.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          fileName: certificate?.fileName || 'Registro manual',
          documentTitle: documentTitle.trim(),
          institution: institution.trim(),
          issueDate: issueDate.trim(),
          workloadHours: Number(workloadHours) || 0,
          matchedCriterionId: selectedCriterion?.id || '',
          matchedCriterionTitle: selectedCriterion?.title || '',
          eligibility,
          quantityCounted: Math.max(0, Number(quantityCounted) || 0),
          rawPoints: calculatedPoints,
          reasoning:
            reasoning.trim() ||
            (selectedCriterion
              ? `Enquadrado manualmente em "${selectedCriterion.title}" (${quantityCounted} unidade(s)).`
              : 'Sem critério correspondente selecionado.'),
          source: 'manual',
        },
        certificate?.id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar certificado.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cert-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="cert-modal-title" className="font-display text-lg font-bold text-slate-900">
            {certificate ? 'Revisar / Editar Certificado' : 'Adicionar Certificado Manualmente'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Título do certificado / atividade *
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.certDocumentTitle}
              value={documentTitle}
              onChange={(e) => setDocumentTitle(e.target.value)}
              placeholder="Ex: Monitoria de Semiologia Médica — 2024.1"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Instituição emissora
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.certInstitution}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Ex: UFMG"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data / período
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.certIssueDate}
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                placeholder="Ex: 2024-06"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Carga horária (h)
              </label>
              <input
                type="number"
                min="0"
                max="10000"
                value={workloadHours}
                onChange={(e) => setWorkloadHours(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Critério do Edital correspondente
            </label>
            <select
              value={matchedCriterionId}
              onChange={(e) => setMatchedCriterionId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">Nenhum critério aplicável (0 pontos)</option>
              {edital.criteria.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.category}] {c.title} — {formatScore(c.pointsPerUnit)} pts ({c.unitLabel}, teto {formatScore(c.maxPoints)})
                </option>
              ))}
            </select>
            {selectedCriterion && selectedCriterion.requirements && (
              <p className="text-xs text-slate-500 mt-1.5">
                Requisito do edital: {selectedCriterion.requirements}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Situação de elegibilidade
              </label>
              <select
                value={eligibility}
                onChange={(e) => setEligibility(e.target.value as CertificateEligibility)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="valid">Válido (pontua)</option>
                <option value="needs_review">Revisar requisito (0 pts até validar)</option>
                <option value="ineligible">Não pontua</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unidades contadas
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={quantityCounted}
                onChange={(e) => setQuantityCounted(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular text-slate-900"
              />
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-xs text-slate-500">Pontuação calculada</p>
              <p className="font-mono-tabular text-base font-semibold text-teal-800">
                {formatScore(calculatedPoints)} pts
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Justificativa / observação
            </label>
            <textarea
              rows={3}
              maxLength={FIELD_LIMITS.certReasoning}
              value={reasoning}
              onChange={(e) => setReasoning(e.target.value)}
              placeholder="Observações sobre enquadramento, carga horária ou comprovação..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {saving ? 'Salvando...' : 'Salvar certificado'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
