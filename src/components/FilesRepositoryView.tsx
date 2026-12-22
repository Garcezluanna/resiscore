import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderOpen,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import {
  formatBytes,
  uploadToFirebaseStorage,
} from '../services/storageService';
import type {
  HostedFile,
  HostedFileCategory,
  HostedFileVisibility,
} from '../types';
import { generateSafeId } from '../utils/scoring';

interface FilesRepositoryViewProps {
  files: HostedFile[];
  loading: boolean;
  isAdmin: boolean;
  userId: string;
  userName: string;
  onFileUploaded: (params: {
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
  }) => Promise<void>;
  onToggleVisibility: (file: HostedFile) => Promise<void>;
  onDeleteFile: (file: HostedFile) => Promise<void>;
}

const CATEGORY_LABELS: Record<HostedFileCategory, string> = {
  edital: 'Edital Oficial',
  planilha: 'Planilha (CSV / XLSX)',
  modelo: 'Modelo de Documento',
  guia: 'Guia / Manual',
  outro: 'Outro Arquivo',
};

function getFileIcon(ext: string) {
  const lower = ext.toLowerCase();
  if (['csv', 'xlsx', 'xls'].includes(lower)) {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />;
  }
  if (['png', 'jpg', 'jpeg', 'webp'].includes(lower)) {
    return <FileImage className="w-4 h-4 text-sky-700 shrink-0" />;
  }
  if (lower === 'zip') {
    return <FileArchive className="w-4 h-4 text-amber-700 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-teal-800 shrink-0" />;
}

export function FilesRepositoryView({
  files,
  loading,
  isAdmin,
  userId,
  userName,
  onFileUploaded,
  onToggleVisibility,
  onDeleteFile,
}: FilesRepositoryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | HostedFileCategory>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<HostedFile | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Admin upload form state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<HostedFileCategory>('planilha');
  const [visibility, setVisibility] = useState<HostedFileVisibility>('published');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.fileName.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.extension.toLowerCase().includes(q)
      );
    });
  }, [files, search, categoryFilter]);

  const totalBytes = useMemo(
    () => files.reduce((acc, f) => acc + (f.sizeBytes || 0), 0),
    [files],
  );

  const handleSelectFile = (file: File | null) => {
    setUploadError(null);
    setSelectedFile(file);
    if (file && !title.trim()) {
      const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
      setTitle(cleanTitle);
    }
    if (file) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (['csv', 'xlsx', 'xls'].includes(ext)) setCategory('planilha');
      else if (ext === 'pdf') setCategory('edital');
      else if (['docx', 'doc', 'pptx', 'ppt'].includes(ext)) setCategory('modelo');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (!selectedFile) {
      setUploadError('Selecione um arquivo para hospedar no Firebase Storage.');
      return;
    }

    const fileId = generateSafeId('file');
    setUploading(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadToFirebaseStorage(
        selectedFile,
        `repository/${fileId}`,
        (pct) => setUploadProgress(pct),
      );

      await onFileUploaded({
        id: fileId,
        title: title.trim() || selectedFile.name,
        description: description.trim(),
        category,
        visibility,
        fileName: uploaded.fileName,
        contentType: uploaded.contentType,
        extension: uploaded.extension,
        sizeBytes: uploaded.sizeBytes,
        downloadUrl: uploaded.downloadUrl,
        storagePath: uploaded.storagePath,
        uploadedBy: userId,
        uploadedByName: userName || 'Coordenação',
      });

      setSelectedFile(null);
      setTitle('');
      setDescription('');
      setUploadProgress(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Erro ao hospedar arquivo no Firebase Storage.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleCopyUrl = async (file: HostedFile) => {
    try {
      await navigator.clipboard.writeText(file.downloadUrl);
      setCopiedId(file.id);
      setTimeout(() => {
        setCopiedId((cur) => (cur === file.id ? null : cur));
      }, 2000);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await onDeleteFile(confirmDelete);
      setConfirmDelete(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Repositório de Arquivos
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Hospedagem multi-formato no Firebase Storage (PDF, CSV, XLSX, DOCX, PPTX, imagens e ZIP)
              no projeto <span className="font-mono-tabular text-slate-800">resiscore-a0717</span>.
            </p>
          </div>
          <div className="text-xs text-slate-500 font-mono-tabular shrink-0">
            {files.length} arquivos · {formatBytes(totalBytes)} hospedados
          </div>
        </div>

        {/* Admin Upload Form */}
        {isAdmin && (
          <form onSubmit={handleUploadSubmit} className="pt-5 space-y-4">
            {uploadError && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0] || null;
                handleSelectFile(dropped);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-teal-600 bg-teal-50/50'
                  : 'border-slate-300 bg-slate-50 hover:border-teal-600 hover:bg-teal-50/20'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.csv,.xlsx,.xls,.docx,.doc,.pptx,.ppt,.txt,.json,.png,.jpg,.jpeg,.webp,.zip"
                onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <FileUp className="w-6 h-6 text-teal-700 mx-auto mb-2" />
              {selectedFile ? (
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-slate-900">{selectedFile.name}</p>
                  <p className="text-xs text-slate-500 font-mono-tabular">
                    {formatBytes(selectedFile.size)} · Clique para trocar arquivo
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    Arraste um arquivo aqui ou clique para selecionar
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    PDF, CSV, XLSX, XLS, DOCX, PPTX, TXT, JSON, PNG, JPG, WEBP ou ZIP (até 25 MB)
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Título do arquivo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Planilha de Eventos Acadêmicos 2026"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Categoria
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as HostedFileCategory)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {(Object.keys(CATEGORY_LABELS) as HostedFileCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Visibilidade
                </label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as HostedFileVisibility)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="published">Publicado (visível para alunos)</option>
                  <option value="private">Privado (apenas coordenação)</option>
                </select>
              </div>

              <div className="md:col-span-9">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observação / descrição (opcional)
                </label>
                <input
                  type="text"
                  maxLength={800}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Cronograma atualizado de congressos e simpósios aceitos no edital."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="md:col-span-3 flex items-end">
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {uploadProgress}%
                    </>
                  ) : (
                    'Hospedar arquivo'
                  )}
                </button>
              </div>
            </div>

            {uploading && (
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-700 transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </form>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por título, nome ou formato (pdf, csv, xlsx)..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(
            [
              { key: 'all', label: 'Todos' },
              { key: 'edital', label: 'Editais' },
              { key: 'planilha', label: 'Planilhas' },
              { key: 'modelo', label: 'Modelos' },
              { key: 'guia', label: 'Guias' },
              { key: 'outro', label: 'Outros' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategoryFilter(tab.key)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                categoryFilter === tab.key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Files Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FolderOpen className="w-9 h-9 text-slate-400 mx-auto mb-3" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              {files.length === 0
                ? 'Nenhum arquivo hospedado ainda'
                : 'Nenhum arquivo encontrado para este filtro'}
            </h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {isAdmin
                ? 'Use o formulário acima para enviar editais em PDF, planilhas CSV/XLSX, documentos DOCX ou imagens para o Firebase Storage.'
                : 'Assim que a coordenação publicar materiais e editais, eles aparecerão aqui para consulta e download.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Arquivo</th>
                  <th className="py-3 px-4">Categoria</th>
                  <th className="py-3 px-4 text-right">Formato / Tamanho</th>
                  {isAdmin && <th className="py-3 px-4">Visibilidade</th>}
                  <th className="py-3 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((file) => (
                  <tr key={file.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5">{getFileIcon(file.extension)}</span>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">{file.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5 truncate max-w-md">
                            {file.fileName}
                            {file.description ? ` · ${file.description}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {CATEGORY_LABELS[file.category]}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      <span className="font-semibold text-slate-800">
                        .{file.extension.toUpperCase()}
                      </span>{' '}
                      · {formatBytes(file.sizeBytes)}
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        {file.visibility === 'published' ? (
                          <span className="text-emerald-700 font-medium">Publicado</span>
                        ) : (
                          <span className="text-slate-500 font-medium">Privado</span>
                        )}
                      </td>
                    )}
                    <td className="py-3.5 px-5">
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={file.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-md transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Baixar
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(file)}
                          title="Copiar link direto"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          {copiedId === file.id ? (
                            <Check className="w-4 h-4 text-emerald-700" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === file.id}
                              onClick={async () => {
                                setBusyId(file.id);
                                try {
                                  await onToggleVisibility(file);
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              title={
                                file.visibility === 'published'
                                  ? 'Tornar privado'
                                  : 'Publicar para alunos'
                              }
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            >
                              {file.visibility === 'published' ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === file.id}
                              onClick={() => setConfirmDelete(file)}
                              title="Excluir arquivo"
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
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
              Excluir arquivo hospedado?
            </h3>
            <p className="text-sm text-slate-600 mt-2">
              O arquivo <strong>{confirmDelete.title}</strong> será removido do Firebase Storage e
              seu link deixará de funcionar.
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
                disabled={busyId === confirmDelete.id}
                onClick={handleDeleteConfirmed}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {busyId === confirmDelete.id ? 'Excluindo...' : 'Excluir arquivo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
