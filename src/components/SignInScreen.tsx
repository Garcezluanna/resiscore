import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  Scale,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchLandingPageConfig,
  getCachedLandingPageConfig,
} from '../services/firestoreService';
import type { LandingPageConfig } from '../types';

interface SignInScreenProps {
  previewConfig?: LandingPageConfig;
  previewMode?: boolean;
}

export function SignInScreen({ previewConfig, previewMode = false }: SignInScreenProps) {
  const { signInWithGoogle, signingIn, authError, clearAuthError } = useAuth();
  const [loadedConfig, setLoadedConfig] = useState<LandingPageConfig>(() =>
    getCachedLandingPageConfig(),
  );
  const [imgFailed, setImgFailed] = useState(false);

  const config = previewConfig ?? loadedConfig;

  useEffect(() => {
    if (previewConfig) return;
    let active = true;
    void fetchLandingPageConfig().then((next) => {
      if (active) {
        setLoadedConfig(next);
      }
    });
    return () => {
      active = false;
    };
  }, [previewConfig]);

  useEffect(() => {
    setImgFailed(false);
  }, [config.heroImageUrl]);

  const highlights = [config.highlight1, config.highlight2, config.highlight3]
    .map((item) => item.trim())
    .filter(Boolean);

  const handleAuthAction = (role: 'coordinator' | 'student') => {
    if (previewMode) return;
    void signInWithGoogle(role);
  };

  const handleAnchorClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (previewMode) {
      event.preventDefault();
    }
  };

  const heroImageUrl = config.heroImageUrl.trim();

  return (
    <div
      className={`${
        previewMode ? 'min-h-0' : 'min-h-screen'
      } bg-slate-50 text-slate-900 flex flex-col`}
    >
      {/* Top Bar Contract: 3 zones, gap-8, single-line controls */}
      <header
        className={`${
          previewMode ? 'static' : 'sticky top-0 z-30'
        } bg-white/95 backdrop-blur border-b border-slate-200`}
      >
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            onClick={handleAnchorClick}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {config.brandName}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#como-funciona"
              onClick={handleAnchorClick}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Como funciona
            </a>
            <a
              href="#coordenacao"
              onClick={handleAnchorClick}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Para coordenação
            </a>
            <a
              href="#candidatos"
              onClick={handleAnchorClick}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Para alunos
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => handleAuthAction('coordinator')}
              disabled={!previewMode && signingIn}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {!previewMode && signingIn ? 'Conectando...' : config.primaryCtaLabel}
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
              {config.eyebrow.trim() && (
                <p className="text-xs font-medium text-teal-800 tracking-wide mb-3">
                  {config.eyebrow}
                </p>
              )}
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold text-slate-900 leading-[1.15] tracking-tight headline-balance mb-5">
                {config.headline}
              </h1>
              {config.subheadline.trim() && (
                <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                  {config.subheadline}
                </p>
              )}

              {!previewMode && authError && (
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

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleAuthAction('coordinator')}
                  disabled={!previewMode && signingIn}
                  className="inline-flex items-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {!previewMode && signingIn ? 'Autenticando...' : config.primaryCtaLabel}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAuthAction('student')}
                  disabled={!previewMode && signingIn}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {config.secondaryCtaLabel}
                </button>
              </div>
              {config.heroHelperText.trim() && (
                <p className="text-xs text-slate-500 mt-3">{config.heroHelperText}</p>
              )}

              {highlights.length > 0 && (
                <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                  {highlights.map((item, idx) => (
                    <React.Fragment key={`${item}-${idx}`}>
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <span>{item}</span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>

            {/* Right Visual Column */}
            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {heroImageUrl && !imgFailed ? (
                  <img
                    src={heroImageUrl}
                    alt={`Imagem de capa ${config.brandName}`}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[340px] bg-gradient-to-br from-slate-100 via-white to-teal-50 flex flex-col items-center justify-center p-10 text-center">
                    <FileCheck2 className="w-12 h-12 text-teal-700 mb-4" />
                    <p className="font-display text-lg font-semibold text-slate-900">
                      {config.brandName}
                    </p>
                    <p className="text-sm text-slate-600 mt-1 max-w-xs">
                      Organização objetiva de editais e comprovantes para residência.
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
                {config.sectionTitle}
              </h2>
              {config.sectionSubtitle.trim() && (
                <p className="text-sm text-slate-600 mt-2">{config.sectionSubtitle}</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div id="coordenacao" className="p-6 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono-tabular text-xs font-semibold text-teal-800">01.</span>
                  <FileSpreadsheet className="w-5 h-5 text-slate-500" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  {config.step1Title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">{config.step1Description}</p>
              </div>

              <div id="candidatos" className="p-6 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono-tabular text-xs font-semibold text-teal-800">02.</span>
                  <FileCheck2 className="w-5 h-5 text-slate-500" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  {config.step2Title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">{config.step2Description}</p>
              </div>

              <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono-tabular text-xs font-semibold text-teal-800">03.</span>
                  <Scale className="w-5 h-5 text-slate-500" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  {config.step3Title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">{config.step3Description}</p>
              </div>
            </div>

            <div className="mt-10 pt-8 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
              <div className="flex items-center gap-2 text-slate-700 font-medium">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{config.footerLeftText}</span>
              </div>
              <span>{config.footerRightText}</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
