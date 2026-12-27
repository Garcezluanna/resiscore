import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FileUp,
  Loader2,
  Plus,
  Trash2,
  X,
  FileText,
  CheckCircle2,
} from 'lucide-react';
import {
  extractEditalFromDocument,
  isTextDocumentFile,
  readFileAsBase64,
} from '../services/apiService';
import type { SaveEditalInput } from '../services/firestoreService';
import { uploadToFirebaseStorage } from '../services/storageService';
import { FIELD_LIMITS, type Edital, type EditalStatus, type RubricCriterion } from '../types';
import { formatScore, generateSafeId } from '../utils/scoring';

interface EditalEditorModalProps {
  edital: Edital | null;
  onClose: () => void;
  onSave: (
    input: SaveEditalInput,
    existingId?: string,
    storageWarning?: string,
  ) => Promise<void>;
}

function formatSaveError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  let innerError = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed?.error) innerError = parsed.error;
  } catch {
    // not JSON
  }

  const lower = innerError.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Sem permissão para salvar no Firestore. Confirme que você entrou com a conta de coordenação (luannahpaula@gmail.com).';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('tempo limite')) {
    return 'Não foi possível conectar ao Cloud Firestore no momento. Verifique sua conexão e tente novamente.';
  }
  return innerError || 'Não foi possível salvar o edital.';
}

function createEmptyCriterion(index: number): RubricCriterion {
  return {
    id: generateSafeId(`crit_${index + 1}`),
    category: 'Produção Científica',
    title: '',
    description: '',
    pointsPerUnit: 0.5,
    maxPoints: 1.0,
    unitLabel: 'por certificado',
    requirements: '',
  };
}

export function EditalEditorModal({ edital, onClose, onSave }: EditalEditorModalProps) {
  const [activeTab, setActiveTab] = useState<'import' | 'editor'>(edital ? 'editor' : 'import');

  // Form fields
  const [title, setTitle] = useState(edital?.title || '');
  const [institution, setInstitution] = useState(edital?.institution || '');
  const [year, setYear] = useState<number>(edital?.year || new Date().getFullYear());
  const [specialty, setSpecialty] = useState(edital?.specialty || 'Acesso Direto');
  const [maxTotalScore, setMaxTotalScore] = useState<number>(edital?.maxTotalScore || 10);
  const [description, setDescription] = useState(edital?.description || '');
  const [status, setStatus] = useState<EditalStatus>(edital?.status || 'published');
  const [criteria, setCriteria] = useState<RubricCriterion[]>(
    edital?.criteria?.length ? edital.criteria : [createEmptyCriterion(0)],
  );
  const [fileUrl, setFileUrl] = useState(edital?.fileUrl || '');
  const [storagePath, setStoragePath] = useState(edital?.storagePath || '');
  const [originalFileName, setOriginalFileName] = useState(edital?.originalFileName || '');
  const [hostOriginalFile, setHostOriginalFile] = useState(true);

  // AI Import state
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractMessage, setExtractMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);

  const showModalError = (message: string) => {
    setError(message);
    modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const sumOfCriteriaCaps = useMemo(
    () =>
      Math.round(
        criteria.reduce((acc, c) => acc + (Number(c.maxPoints) || 0), 0) * 100,
      ) / 100,
    [criteria],
  );

  const handleExtract = async () => {
    setError(null);
    setExtractMessage(null);

    if (!selectedFile && !rawText.trim()) {
      setError('Anexe o PDF/imagem do edital ou cole o texto da tabela de pontuação.');
      return;
    }

    setExtracting(true);
    try {
      let fileData: string | undefined;
      let mimeType: string | undefined;
      let fileName: string | undefined;
      let combinedRawText = rawText.trim();

      if (selectedFile) {
        if (isTextDocumentFile(selectedFile)) {
          const fileText = (await selectedFile.text()).trim();
          combinedRawText = [fileText, combinedRawText].filter(Boolean).join('\n\n');
          fileName = selectedFile.name;
        } else {
          const encoded = await readFileAsBase64(selectedFile);
          fileData = encoded.base64;
          mimeType = encoded.mimeType;
          fileName = encoded.fileName;
        }
      }

      const extracted = await extractEditalFromDocument({
        fileData,
        mimeType,
        fileName,
        rawText: combinedRawText || undefined,
      });

      setTitle((extracted.title || title).slice(0, FIELD_LIMITS.editalTitle));
      setInstitution((extracted.institution || institution).slice(0, FIELD_LIMITS.editalInstitution));
      setYear(
        extracted.year >= 2000 && extracted.year <= 2040
          ? extracted.year
          : new Date().getFullYear(),
      );
      setSpecialty((extracted.specialty || 'Acesso Direto').slice(0, FIELD_LIMITS.editalSpecialty));
      setDescription((extracted.description || '').slice(0, FIELD_LIMITS.editalDescription));
      setMaxTotalScore(
        extracted.maxTotalScore >= 0.1 && extracted.maxTotalScore <= 1000
          ? extracted.maxTotalScore
          : 10,
      );

      if (Array.isArray(extracted.criteria) && extracted.criteria.length > 0) {
        setCriteria(
          extracted.criteria.slice(0, FIELD_LIMITS.maxCriteria).map((item, idx) => ({
            id: generateSafeId(`crit_${idx + 1}`),
            category: (item.category || 'Geral').slice(0, 80),
            title: (item.title || `Critério ${idx + 1}`).slice(0, 180),
            description: (item.description || '').slice(0, 500),
            pointsPerUnit: Math.max(0, Number(item.pointsPerUnit) || 0),
            maxPoints: Math.max(0.1, Number(item.maxPoints) || 1),
            unitLabel: (item.unitLabel || 'por certificado').slice(0, 80),
            requirements: (item.requirements || '').slice(0, 500),
          })),
        );
        setExtractMessage(
          `${extracted.criteria.length} critérios extraídos com sucesso. Revise os valores abaixo antes de salvar.`,
        );
        setActiveTab('editor');
      } else {
        setError(
          'O arquivo foi lido, mas nenhuma tabela de pontuação curricular foi localizada nele. Tente anexar as páginas do anexo de análise curricular ou colar o texto dos critérios abaixo.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar edital.');
    } finally {
      setExtracting(false);
    }
  };

  const updateCriterion = (index: number, patch: Partial<RubricCriterion>) => {
    setCriteria((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const addCriterion = () => {
    if (criteria.length >= FIELD_LIMITS.maxCriteria) {
      setError(`Limite máximo de ${FIELD_LIMITS.maxCriteria} critérios por edital.`);
      return;
    }
    setCriteria((prev) => [...prev, createEmptyCriterion(prev.length)]);
  };

  const removeCriterion = (index: number) => {
    setCriteria((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 2) {
      showModalError('Informe o título do edital (mínimo 2 caracteres).');
      return;
    }
    if (institution.trim().length < 2) {
      showModalError('Informe a instituição ou banca organizadora.');
      return;
    }
    if (!Number.isFinite(year) || year < 2000 || year > 2040) {
      showModalError('Informe um ano válido entre 2000 e 2040.');
      return;
    }
    if (!Number.isFinite(maxTotalScore) || maxTotalScore < 0.1 || maxTotalScore > 1000) {
      showModalError('A pontuação máxima total deve estar entre 0,1 e 1000.');
      return;
    }

    const validCriteria = criteria
      .filter((c) => c.title.trim().length > 0)
      .map((c) => ({
        ...c,
        pointsPerUnit: Number.isFinite(Number(c.pointsPerUnit))
          ? Math.max(0, Math.min(1000, Number(c.pointsPerUnit)))
          : 0,
        maxPoints: Number.isFinite(Number(c.maxPoints))
          ? Math.max(0.1, Math.min(1000, Number(c.maxPoints)))
          : 1,
      }));

    if (validCriteria.length === 0) {
      showModalError('Cadastre pelo menos um critério de pontuação com título.');
      return;
    }

    setSaving(true);
    try {
      let nextFileUrl = fileUrl;
      let nextStoragePath = storagePath;
      let nextOriginalFileName = originalFileName;
      let storageWarning: string | undefined;

      if (selectedFile && hostOriginalFile) {
        try {
          const folderId = edital?.id || generateSafeId('edital');
          const uploaded = await uploadToFirebaseStorage(selectedFile, `editais/${folderId}`);
          nextFileUrl = uploaded.downloadUrl;
          nextStoragePath = uploaded.storagePath;
          nextOriginalFileName = uploaded.fileName;
          setFileUrl(nextFileUrl);
          setStoragePath(nextStoragePath);
          setOriginalFileName(nextOriginalFileName);
        } catch (storageErr) {
          console.warn('Falha ao hospedar arquivo original no Storage; salvando edital sem anexo:', storageErr);
          storageWarning =
            storageErr instanceof Error
              ? storageErr.message
              : 'Não foi possível hospedar o PDF no Firebase Storage.';
        }
      }

      await onSave(
        {
          title: title.trim(),
          institution: institution.trim(),
          year: Math.round(year),
          specialty: specialty.trim() || 'Acesso Direto',
          description: description.trim(),
          maxTotalScore: Math.round(maxTotalScore * 100) / 100,
          status,
          criteria: validCriteria,
          fileUrl: nextFileUrl,
          storagePath: nextStoragePath,
          originalFileName: nextOriginalFileName,
        },
        edital?.id,
        storageWarning,
      );
      onClose();
    } catch (err) {
      showModalError(formatSaveError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edital-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="edital-modal-title"
              className="font-display text-lg font-bold text-slate-900 truncate"
            >
              {edital ? `Editar Edital — ${edital.title}` : 'Cadastrar Novo Edital'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Importe o documento oficial para extrair os critérios ou configure a pontuação manualmente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
            aria-label="Fechar janela"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Tab Switch */}
        <div className="px-6 pt-4 pb-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'import'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Importar PDF / Texto do Edital
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'editor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Critérios Estruturados ({criteria.length})
            </button>
          </div>

          <div className="text-xs text-slate-600 font-mono-tabular">
            Soma dos tetos: <strong className="text-slate-900">{formatScore(sumOfCriteriaCaps)}</strong>{' '}
            / Máximo do edital: <strong className="text-teal-800">{formatScore(maxTotalScore)}</strong>
          </div>
        </div>

        {/* Body */}
        <div ref={modalBodyRef} className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {extractMessage && (
            <div className="mb-5 p-3.5 bg-teal-50 border border-teal-200 rounded-lg flex items-start gap-2.5 text-sm text-teal-900">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-teal-700" />
              <span>{extractMessage}</span>
            </div>
          )}

          {activeTab === 'import' ? (
            <div className="space-y-6 max-w-3xl">
              <div>
                <label className="block text-sm font-medium text-slate-900 mb-2">
                  Arquivo do edital (PDF ou imagem da tabela de pontuação)
                </label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border border-dashed border-slate-300 hover:border-teal-600 bg-slate-50 hover:bg-teal-50/30 rounded-xl p-6 text-center transition-colors cursor-pointer"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp,text/plain,text/csv,.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setSelectedFile(file);
                      setError(null);
                    }}
                    className="hidden"
                  />
                  <FileUp className="w-7 h-7 text-slate-500 mx-auto mb-2.5" />
                  {selectedFile ? (
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-slate-900 flex items-center justify-center gap-2">
                        <FileText className="w-4 h-4 text-teal-700" />
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {(selectedFile.size / 1024 / 1024).toFixed(2)} MB · Clique para substituir
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        Clique para selecionar o PDF, imagem ou TXT do edital
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        PDF, PNG, JPG, WEBP ou TXT até 20 MB. O documento também pode ser hospedado no Firebase Storage.
                      </p>
                    </div>
                  )}
                </div>
                {selectedFile && (
                  <label className="mt-3 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hostOriginalFile}
                      onChange={(e) => setHostOriginalFile(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    Hospedar arquivo original no Firebase Storage (disponível para download pelos alunos)
                  </label>
                )}
              </div>

              <div>
                <label
                  htmlFor="edital-raw-text"
                  className="block text-sm font-medium text-slate-900 mb-2"
                >
                  Ou cole o texto da tabela de pontuação / regras de currículo
                </label>
                <textarea
                  id="edital-raw-text"
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Cole aqui a tabela de pontuação curricular do edital (ex: Monitoria 0,5 ponto por semestre até 1,5 pontos; Iniciação Científica 1,0 ponto...)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleExtract}
                  disabled={extracting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {extracting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {extracting ? 'Extraindo critérios do edital...' : 'Extrair critérios automaticamente'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('editor')}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Preencher manualmente
                </button>
              </div>
            </div>
          ) : (
            <form id="edital-editor-form" noValidate onSubmit={handleSubmit} className="space-y-8">
              {/* General Info Grid */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Título do Edital *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.editalTitle}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex: ENARE — Análise Curricular (Acesso Direto)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Instituição / Banca *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.editalInstitution}
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="Ex: EBSERH / FGV"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Ano *
                  </label>
                  <input
                    type="number"
                    required
                    min={2000}
                    max={2040}
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
                  />
                </div>

                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Área / Especialidade *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.editalSpecialty}
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Ex: Residência Médica — Acesso Direto"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nota Máxima Total *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    max="1000"
                    required
                    value={Number.isFinite(maxTotalScore) ? maxTotalScore : ''}
                    onChange={(e) => setMaxTotalScore(e.target.value === '' ? 0 : Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Visibilidade para Alunos
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as EditalStatus)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
                  >
                    <option value="published">Publicado (disponível para alunos)</option>
                    <option value="draft">Rascunho (visível apenas para coordenação)</option>
                  </select>
                </div>

                <div className="md:col-span-12">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Regras Gerais do Edital (validade temporal, formatação, observações da banca)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.editalDescription}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex: Consideram-se apenas atividades realizadas durante a graduação ou nos últimos 5 anos com assinatura institucional."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-700"
                  />
                </div>
              </div>

              {/* Criteria List */}
              <div className="border-t border-slate-200 pt-6">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Critérios de Pontuação
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Defina cada item pontuável, valor por unidade, teto máximo e exigências comprobatórias.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCriterion}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar critério
                  </button>
                </div>

                <div className="space-y-4">
                  {criteria.map((item, idx) => (
                    <div
                      key={item.id}
                      className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono-tabular text-xs font-semibold text-slate-500">
                          Item {String(idx + 1).padStart(2, '0')}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeCriterion(idx)}
                          disabled={criteria.length <= 1}
                          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700 disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remover
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-3">
                          <label className="block text-xs text-slate-600 mb-1">Categoria</label>
                          <input
                            type="text"
                            maxLength={80}
                            value={item.category}
                            onChange={(e) => updateCriterion(idx, { category: e.target.value })}
                            placeholder="Ex: Produção Científica"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                          />
                        </div>
                        <div className="md:col-span-5">
                          <label className="block text-xs text-slate-600 mb-1">Título do Critério *</label>
                          <input
                            type="text"
                            required
                            maxLength={180}
                            value={item.title}
                            onChange={(e) => updateCriterion(idx, { title: e.target.value })}
                            placeholder="Ex: Artigo publicado em periódico indexado"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs text-slate-600 mb-1">Pts / unidade</label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max="1000"
                            value={Number.isFinite(item.pointsPerUnit) ? item.pointsPerUnit : ''}
                            onChange={(e) =>
                              updateCriterion(idx, {
                                pointsPerUnit: e.target.value === '' ? 0 : Number(e.target.value),
                              })
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-mono-tabular text-slate-900"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs text-slate-600 mb-1">Teto máximo</label>
                          <input
                            type="number"
                            step="any"
                            min="0.1"
                            max="1000"
                            value={Number.isFinite(item.maxPoints) ? item.maxPoints : ''}
                            onChange={(e) =>
                              updateCriterion(idx, {
                                maxPoints: e.target.value === '' ? 0 : Number(e.target.value),
                              })
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-mono-tabular text-slate-900"
                          />
                        </div>

                        <div className="md:col-span-4">
                          <label className="block text-xs text-slate-600 mb-1">Unidade de contagem</label>
                          <input
                            type="text"
                            maxLength={80}
                            value={item.unitLabel}
                            onChange={(e) => updateCriterion(idx, { unitLabel: e.target.value })}
                            placeholder="Ex: por semestre, por artigo"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-xs text-slate-600 mb-1">Descrição</label>
                          <input
                            type="text"
                            maxLength={500}
                            value={item.description}
                            onChange={(e) => updateCriterion(idx, { description: e.target.value })}
                            placeholder="Detalhamento da atividade pontuável"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-xs text-slate-600 mb-1">Requisitos de comprovação</label>
                          <input
                            type="text"
                            maxLength={500}
                            value={item.requirements}
                            onChange={(e) => updateCriterion(idx, { requirements: e.target.value })}
                            placeholder="Ex: Assinatura institucional, carga mínima 40h"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Modal Footer */}
        <div className="border-t border-slate-200 bg-slate-50">
          {error && activeTab === 'editor' && (
            <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 flex items-start gap-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="px-6 py-4 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Cancelar
            </button>

            {activeTab === 'editor' && (
              <button
                type="submit"
                form="edital-editor-form"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {saving ? 'Salvando...' : edital ? 'Salvar alterações' : 'Salvar edital'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
