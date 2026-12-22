import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  Scale,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const HERO_IMAGE_PATH = '/src/assets/images/resiscore_academic_hero_1797966818590.jpg';

export function SignInScreen() {
  const { signInWithGoogle, signingIn, authError, clearAuthError } = useAuth();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones, gap-8, single-line controls */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ResiScore
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#como-funciona"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Como funciona
            </a>
            <a
              href="#coordenacao"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Para coordenação
            </a>
            <a
              href="#candidatos"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Para alunos
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn ? 'Conectando...' : 'Entrar com Google'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Split Section */}
      <main id="inicio" className="flex-1">
        <section className="max-w-6xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Left Content Column */}
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-teal-800 tracking-wide mb-3">
                Avaliação curricular para residência médica e multiprofissional
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold text-slate-900 leading-[1.15] tracking-tight headline-balance mb-5">
                Pontuação exata de currículos a partir dos editais oficiais.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                Cadastre os baremas dos editais de residência e permita que seus alunos enviem
                certificados em PDF ou imagem para verificar enquadramento, requisitos e nota final
                com respeito automático aos tetos de cada critério.
              </p>

              {authError && (
                <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3 text-sm text-red-800">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div className="flex-1">
                    <p>{authError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="text-xs font-medium underline whitespace-nowrap"
                  >
                    Fechar
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {signingIn ? 'Autenticando...' : 'Acessar plataforma com Google'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#como-funciona"
                  className="px-4 py-3 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  Ver fluxo de análise
                </a>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                <span>Leitura de PDF e imagem</span>
                <span aria-hidden="true">·</span>
                <span>Cálculo automático de tetos</span>
                <span aria-hidden="true">·</span>
                <span>Exportação em CSV e impressão</span>
              </div>
            </div>

            {/* Right Visual Column */}
            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!imgFailed ? (
                  <img
                    src={HERO_IMAGE_PATH}
                    alt="Mesa acadêmica de análise curricular em biblioteca universitária de medicina"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[340px] bg-gradient-to-br from-slate-100 via-white to-teal-50 flex flex-col items-center justify-center p-10 text-center">
                    <FileCheck2 className="w-12 h-12 text-teal-700 mb-4" />
                    <p className="font-display text-lg font-semibold text-slate-900">
                      ResiScore
                    </p>
                    <p className="text-sm text-slate-600 mt-1 max-w-xs">
                      Organização objetiva de baremas e comprovantes para residência.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Mechanism-to-Outcome Strip */}
        <section id="como-funciona" className="border-t border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-6 py-14">
            <div className="max-w-2xl mb-10">
              <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight headline-balance">
                Do edital oficial à nota final em três etapas objetivas
              </h2>
              <p className="text-sm text-slate-600 mt-2">
                Sem planilhas manuais propensas a erro de teto ou critérios esquecidos.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div id="coordenacao" className="p-6 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono-tabular text-xs font-semibold text-teal-800">01.</span>
                  <FileSpreadsheet className="w-5 h-5 text-slate-500" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Cadastro e extração do edital
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  A coordenação envia o PDF do edital ou preenche o barema. Cada critério registra
                  pontuação por unidade, limite máximo e exigências de validação.
                </p>
              </div>

              <div id="candidatos" className="p-6 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono-tabular text-xs font-semibold text-teal-800">02.</span>
                  <FileCheck2 className="w-5 h-5 text-slate-500" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Envio de certificados pelo aluno
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  O candidato seleciona o edital desejado e anexa seus certificados em PDF ou foto.
                  O sistema lê carga horária, datas e instituição para enquadrar o documento.
                </p>
              </div>

              <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono-tabular text-xs font-semibold text-teal-800">03.</span>
                  <Scale className="w-5 h-5 text-slate-500" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Matriz de pontuação e margem
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Visualize imediatamente a nota calculada, quais itens atingiram o teto, onde ainda
                  há pontos disponíveis e quais documentos exigem revisão.
                </p>
              </div>
            </div>

            <div className="mt-10 pt-8 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
              <div className="flex items-center gap-2 text-slate-700 font-medium">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                <span>Dados salvos com segurança por conta Google individual</span>
              </div>
              <span>ResiScore · Plataforma de Análise Curricular para Residência</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
