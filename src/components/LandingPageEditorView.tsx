import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  Loader2,
  PencilLine,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { SignInScreen } from './SignInScreen';
import {
  fetchLandingPageConfig,
  getCachedLandingPageConfig,
  saveLandingPageConfig,
} from '../services/firestoreService';
import { uploadToFirebaseStorage } from '../services/storageService';
import { DEFAULT_LANDING_PAGE_CONFIG, type LandingPageConfig } from '../types';

interface LandingPageEditorViewProps {
  userId: string;
  onSaved: (message: string) => void;
}

type EditorTab = 'content' | 'preview';

export function LandingPageEditorView({ userId, onSaved }: LandingPageEditorViewProps) {
  const [draft, setDraft] = useState<LandingPageConfig>(() => getCachedLandingPageConfig());
  const [savedSnapshot, setSavedSnapshot] = useState<LandingPageConfig>(() =>
    getCachedLandingPageConfig(),
  );
  const [activeTab, setActiveTab] = useState<EditorTab>('content');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [previewImgError, setPreviewImgError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchLandingPageConfig()
      .then((loaded) => {
        if (!active) return;
        setDraft(loaded);
        setSavedSnapshot(loaded);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setPreviewImgError(false);
  }, [draft.heroImageUrl]);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(savedSnapshot),
    [draft, savedSnapshot],
  );

  const updateField = <K extends keyof LandingPageConfig>(
    key: K,
    value: LandingPageConfig[K],
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleResetDefault = () => {
    setDraft({ ...DEFAULT_LANDING_PAGE_CONFIG });
    setErrorMessage(null);
    setSuccessMessage(
      'Conteúdo padrão restaurado no rascunho. Clique em "Salvar e publicar" para aplicar.',
    );
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('Selecione uma imagem válida nos formatos PNG, JPG ou WEBP.');
      return;
    }

    setUploadingImage(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const uploaded = await uploadToFirebaseStorage(file, 'editais/landing');
      setDraft((prev) => ({ ...prev, heroImageUrl: uploaded.downloadUrl }));
      setSuccessMessage(
        'Nova imagem de capa enviada. Clique em "Salvar e publicar" para atualizar a página inicial.',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Não foi possível enviar a imagem de capa.',
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async () => {
    if (!draft.brandName.trim() || !draft.headline.trim()) {
      setErrorMessage('Preencha ao menos o nome da plataforma e o título principal.');
      return;
    }

    setSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const saved = await saveLandingPageConfig(draft, userId);
      setDraft(saved);
      setSavedSnapshot(saved);
      setSuccessMessage('Página inicial atualizada e publicada para todos os visitantes.');
      onSaved('Página inicial atualizada com sucesso.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar a página inicial. Tente novamente.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Editar Página Inicial
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Personalize textos, botões de acesso, etapas explicativas e imagem de capa exibidos
            antes do login.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('content')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeTab === 'content'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PencilLine className="w-3.5 h-3.5" />
              Conteúdo
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeTab === 'preview'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Prévia ao vivo
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetDefault}
            disabled={saving || uploadingImage}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar padrão
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || uploadingImage}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            {saving ? 'Publicando...' : 'Salvar e publicar'}
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {errorMessage && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl flex items-start gap-2.5 text-xs text-teal-900">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-teal-700" />
          <span>{successMessage}</span>
        </div>
      )}

      {!errorMessage && !successMessage && hasUnsavedChanges && (
        <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3 text-xs text-amber-900">
          <span>Existem alterações ainda não publicadas na página inicial.</span>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || uploadingImage}
            className="font-semibold underline whitespace-nowrap cursor-pointer"
          >
            Publicar agora
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
          Carregando configurações da página inicial...
        </div>
      ) : activeTab === 'preview' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-4">
            <span className="text-xs font-medium text-slate-600">
              Pré-visualização da página pública (os botões de login ficam desativados na prévia)
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('content')}
              className="text-xs font-semibold text-teal-800 hover:underline cursor-pointer"
            >
              Voltar à edição
            </button>
          </div>
          <div className="max-h-[75vh] overflow-y-auto">
            <SignInScreen previewConfig={draft} previewMode />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Section 1: Hero & Branding */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Cabeçalho e Destaque Principal
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Textos exibidos no topo da página e nos botões de entrada.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nome da plataforma (marca)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.brandName}
                  onChange={(e) => updateField('brandName', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Linha de apoio acima do título
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={draft.eyebrow}
                  onChange={(e) => updateField('eyebrow', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Título principal (manchete)
              </label>
              <input
                type="text"
                maxLength={180}
                value={draft.headline}
                onChange={(e) => updateField('headline', e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Descrição principal
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={draft.subheadline}
                onChange={(e) => updateField('subheadline', e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Texto do botão principal (Coordenação)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.primaryCtaLabel}
                  onChange={(e) => updateField('primaryCtaLabel', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Texto do botão secundário (Aluno)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.secondaryCtaLabel}
                  onChange={(e) => updateField('secondaryCtaLabel', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nota auxiliar abaixo dos botões
              </label>
              <input
                type="text"
                maxLength={220}
                value={draft.heroHelperText}
                onChange={(e) => updateField('heroHelperText', e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Destaque rápido 1
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.highlight1}
                  onChange={(e) => updateField('highlight1', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Destaque rápido 2
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.highlight2}
                  onChange={(e) => updateField('highlight2', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Destaque rápido 3
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.highlight3}
                  onChange={(e) => updateField('highlight3', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Cover Image */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Imagem de Capa
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Envie uma nova foto (PNG, JPG ou WEBP) ou informe o endereço de uma imagem.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-5">
                <div className="aspect-[16/10] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center">
                  {draft.heroImageUrl.trim() && !previewImgError ? (
                    <img
                      src={draft.heroImageUrl.trim()}
                      alt="Prévia da imagem de capa"
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4 text-slate-400">
                      <ImageIcon className="w-8 h-8 mx-auto mb-1.5" />
                      <p className="text-xs">Sem imagem carregada</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="md:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleImageUpload(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingImage || saving}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {uploadingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {uploadingImage ? 'Enviando imagem...' : 'Enviar nova imagem'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateField('heroImageUrl', DEFAULT_LANDING_PAGE_CONFIG.heroImageUrl)
                    }
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
                  >
                    Usar imagem padrão
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Endereço da imagem (URL ou caminho interno)
                  </label>
                  <input
                    type="text"
                    maxLength={1200}
                    value={draft.heroImageUrl}
                    onChange={(e) => updateField('heroImageUrl', e.target.value)}
                    placeholder="https://... ou /api/files/..."
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: How it works (3 steps) */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Seção "Como funciona" (3 Etapas)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Apresentação objetiva do fluxo da plataforma na metade inferior da página inicial.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Título da seção
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={draft.sectionTitle}
                  onChange={(e) => updateField('sectionTitle', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Subtítulo da seção
                </label>
                <input
                  type="text"
                  maxLength={260}
                  value={draft.sectionSubtitle}
                  onChange={(e) => updateField('sectionSubtitle', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <span className="font-mono-tabular text-xs font-semibold text-teal-800">
                  01. Etapa 1
                </span>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Título</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draft.step1Title}
                    onChange={(e) => updateField('step1Title', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Descrição</label>
                  <textarea
                    rows={4}
                    maxLength={360}
                    value={draft.step1Description}
                    onChange={(e) => updateField('step1Description', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <span className="font-mono-tabular text-xs font-semibold text-teal-800">
                  02. Etapa 2
                </span>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Título</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draft.step2Title}
                    onChange={(e) => updateField('step2Title', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Descrição</label>
                  <textarea
                    rows={4}
                    maxLength={360}
                    value={draft.step2Description}
                    onChange={(e) => updateField('step2Description', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <span className="font-mono-tabular text-xs font-semibold text-teal-800">
                  03. Etapa 3
                </span>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Título</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draft.step3Title}
                    onChange={(e) => updateField('step3Title', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Descrição</label>
                  <textarea
                    rows={4}
                    maxLength={360}
                    value={draft.step3Description}
                    onChange={(e) => updateField('step3Description', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: Footer */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">Rodapé</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Informações institucionais exibidas na faixa final da página inicial.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Texto à esquerda (segurança / institucional)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={draft.footerLeftText}
                  onChange={(e) => updateField('footerLeftText', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Texto à direita (assinatura)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={draft.footerRightText}
                  onChange={(e) => updateField('footerRightText', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
