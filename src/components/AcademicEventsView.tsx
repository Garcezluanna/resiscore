import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  FileUp,
  MapPin,
  Search,
  Trash2,
} from 'lucide-react';
import {
  BUNDLED_ACADEMIC_EVENTS,
  downloadEventIcs,
  formatIsoDateBr,
  isDateWithinEvent,
  loadCustomAcademicEvents,
  parseAcademicEventsCsv,
  saveCustomAcademicEvents,
  SOURCE_PDF_URL,
  type AcademicEvent,
  type AcademicEventStatus,
} from '../data/academicEvents';

interface AcademicEventsViewProps {
  isAdmin: boolean;
}

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function AcademicEventsView({ isAdmin }: AcademicEventsViewProps) {
  const [customEvents, setCustomEvents] = useState<AcademicEvent[]>(() =>
    loadCustomAcademicEvents(),
  );
  // Default calendar view directly to Outubro 2027 (month containing the PDF congresses)
  const [viewYear, setViewYear] = useState(2027);
  const [viewMonth, setViewMonth] = useState(9); // 0-indexed: 9 = Outubro
  const [selectedDate, setSelectedDate] = useState<string>('2027-10-14');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AcademicEventStatus>('all');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const allEvents = useMemo(
    () =>
      [...BUNDLED_ACADEMIC_EVENTS, ...customEvents].sort((a, b) =>
        a.startDate.localeCompare(b.startDate),
      ),
    [customEvents],
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEvents.filter((ev) => {
      if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.specialty.toLowerCase().includes(q) ||
        ev.society.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q)
      );
    });
  }, [allEvents, search, statusFilter]);

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{
      isoDate: string | null;
      dayNumber: number | null;
      events: AcademicEvent[];
    }> = [];

    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push({ isoDate: null, dayNumber: null, events: [] });
    }

    const monthStr = String(viewMonth + 1).padStart(2, '0');
    for (let day = 1; day <= daysInMonth; day++) {
      const isoDate = `${viewYear}-${monthStr}-${String(day).padStart(2, '0')}`;
      const dayEvents = filteredEvents.filter((ev) => isDateWithinEvent(isoDate, ev));
      cells.push({ isoDate, dayNumber: day, events: dayEvents });
    }

    while (cells.length % 7 !== 0) {
      cells.push({ isoDate: null, dayNumber: null, events: [] });
    }

    return cells;
  }, [viewYear, viewMonth, filteredEvents]);

  const selectedDayEvents = useMemo(
    () => allEvents.filter((ev) => isDateWithinEvent(selectedDate, ev)),
    [allEvents, selectedDate],
  );

  const monthEventsCount = useMemo(() => {
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
    return filteredEvents.filter(
      (ev) => ev.startDate.startsWith(monthPrefix) || ev.endDate.startsWith(monthPrefix),
    ).length;
  }, [filteredEvents, viewYear, viewMonth]);

  const confirmedCount = allEvents.filter((e) => e.status === 'Confirmado').length;
  const scheduledCount = allEvents.length - confirmedCount;

  const goToPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToEvent = (ev: AcademicEvent) => {
    const [y, m] = ev.startDate.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
    setSelectedDate(ev.startDate);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseAcademicEventsCsv(text);
      if (imported.length === 0) {
        setImportFeedback(
          'Nenhum evento com data válida encontrado no CSV. Use colunas como Congresso, Especialidade, Datas (ex: 13 a 16/10/2027), Cidade/UF e Status.',
        );
        return;
      }
      const next = [...customEvents, ...imported];
      setCustomEvents(next);
      saveCustomAcademicEvents(next);
      jumpToEvent(imported[0]);
      setImportFeedback(`${imported.length} evento(s) importado(s) do CSV com sucesso.`);
    } catch {
      setImportFeedback('Não foi possível ler o arquivo CSV selecionado.');
    }
  };

  const handleDeleteCustomEvent = (id: string) => {
    const next = customEvents.filter((e) => e.id !== id);
    setCustomEvents(next);
    saveCustomAcademicEvents(next);
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Calendário de Congressos e Eventos Acadêmicos
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Datas oficiais de congressos médicos verificadas para planejamento de apresentações e
              pontuação curricular em residência.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={SOURCE_PDF_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              Abrir PDF original
            </a>
            {isAdmin && (
              <>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleImportCsv}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  Importar CSV
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-5">
          <div>
            <p className="text-xs text-slate-500">Congressos no calendário</p>
            <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1">
              {allEvents.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Datas confirmadas</p>
            <p className="font-mono-tabular text-2xl font-semibold text-emerald-700 mt-1">
              {confirmedCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Datas previstas</p>
            <p className="font-mono-tabular text-2xl font-semibold text-amber-700 mt-1">
              {scheduledCount}
            </p>
          </div>
        </div>

        {importFeedback && (
          <div className="mt-4 pt-4 border-t border-slate-200 flex items-center justify-between gap-3 text-xs text-teal-900">
            <span>{importFeedback}</span>
            <button
              type="button"
              onClick={() => setImportFeedback(null)}
              className="font-medium underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}
      </div>

      {/* Main Split: Calendar Grid (Left 8 cols) + Selected Day Inspector (Right 4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Interactive Monthly Calendar */}
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {MONTH_NAMES_PT[viewMonth]} {viewYear}
              </h2>
              <span className="text-xs text-slate-500 font-mono-tabular">
                · {monthEventsCount} {monthEventsCount === 1 ? 'congresso' : 'congressos'} no mês
              </span>
            </div>

            <div className="flex items-center gap-2">
              {(viewYear !== 2027 || viewMonth !== 9) && (
                <button
                  type="button"
                  onClick={() => {
                    setViewYear(2027);
                    setViewMonth(9);
                    setSelectedDate('2027-10-14');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  Ir para Out/2027
                </button>
              )}
              <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={goToPrevMonth}
                  aria-label="Mês anterior"
                  className="p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goToNextMonth}
                  aria-label="Próximo mês"
                  className="p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-l border-slate-200 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {WEEKDAYS_PT.map((wd) => (
              <div
                key={wd}
                className="py-2.5 px-2 text-center text-xs font-semibold text-slate-500"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Calendar Day Cells */}
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
            {calendarCells.map((cell, idx) => {
              if (!cell.isoDate || cell.dayNumber === null) {
                return <div key={`empty-${idx}`} className="min-h-[96px] bg-slate-50/60" />;
              }

              const hasEvents = cell.events.length > 0;
              const isSelected = cell.isoDate === selectedDate;

              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  onClick={() => setSelectedDate(cell.isoDate!)}
                  className={`min-h-[96px] p-2 text-left flex flex-col justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700 ${
                    isSelected
                      ? 'bg-teal-50/70 ring-1 ring-inset ring-teal-700'
                      : hasEvents
                        ? 'bg-white hover:bg-slate-50'
                        : 'bg-white hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`font-mono-tabular text-xs font-semibold w-6 h-6 flex items-center justify-center rounded-md ${
                        isSelected
                          ? 'bg-teal-700 text-white'
                          : hasEvents
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-700'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    {hasEvents && (
                      <span className="font-mono-tabular text-[10px] font-medium text-teal-800">
                        {cell.events.length}
                      </span>
                    )}
                  </div>

                  {hasEvents && (
                    <div className="mt-1.5 space-y-1 w-full">
                      {cell.events.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium leading-tight truncate ${
                            ev.status === 'Confirmado'
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                          title={`${ev.title} (${ev.dateLabel})`}
                        >
                          {ev.society || ev.specialty}
                        </div>
                      ))}
                      {cell.events.length > 2 && (
                        <span className="block text-[10px] text-slate-500 pl-1">
                          +{cell.events.length - 2} mais
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Calendar Legend Footer */}
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                Confirmado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-700" />
                Previsto
              </span>
            </div>
            <span className="text-slate-500">
              Clique em qualquer dia marcado para ver os detalhes do congresso.
            </span>
          </div>
        </section>

        {/* Right Panel: Selected Day Inspector */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="pb-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-slate-500">Dia selecionado</p>
              <h3 className="font-display text-base font-bold text-slate-900 font-mono-tabular mt-0.5">
                {formatIsoDateBr(selectedDate)}
              </h3>
            </div>
            <CalendarIcon className="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          {selectedDayEvents.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">
                Nenhum congresso marcado nesta data
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Selecione um dos dias destacados em Outubro de 2027 (dias 13 a 16 ou 27 a 30) ou
                clique em um congresso na lista abaixo.
              </p>
              <div className="pt-3 flex flex-wrap justify-center gap-2">
                {BUNDLED_ACADEMIC_EVENTS.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => jumpToEvent(ev)}
                    className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors cursor-pointer"
                  >
                    {ev.society} · {ev.startDate.slice(8)}/10
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {selectedDayEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-500">
                        {ev.specialty}
                        {ev.society ? ` (${ev.society})` : ''}
                      </p>
                      <h4 className="font-display text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                        {ev.title}
                      </h4>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-600">
                    <p className="font-mono-tabular font-medium text-slate-800">
                      Datas: {ev.dateLabel}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{ev.location}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      {ev.status === 'Confirmado' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span className="font-medium text-emerald-700">Status: Confirmado</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span className="font-medium text-amber-700">Status: Previsto</span>
                        </>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 pt-1">
                      Fonte ({ev.verifiedDate}):{' '}
                      {ev.sourceUrl ? (
                        <a
                          href={ev.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-slate-800"
                        >
                          {ev.source}
                        </a>
                      ) : (
                        ev.source
                      )}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                    {ev.website && (
                      <a
                        href={ev.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
                      >
                        Site oficial
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => downloadEventIcs(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      Salvar .ics
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Full Congresses Table */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar congresso, especialidade, sociedade ou cidade..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
            {(
              [
                { key: 'all', label: 'Todos' },
                { key: 'Confirmado', label: 'Confirmados' },
                { key: 'Previsto', label: 'Previstos' },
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

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Congresso</th>
                  <th className="py-3 px-4">Especialidade / Sociedade</th>
                  <th className="py-3 px-4">Datas</th>
                  <th className="py-3 px-4">Cidade/UF</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredEvents.map((ev) => (
                  <tr
                    key={ev.id}
                    onClick={() => jumpToEvent(ev)}
                    className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-5">
                      <p className="font-medium text-slate-900">{ev.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Fonte ({ev.verifiedDate}): {ev.source}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {ev.specialty}
                      {ev.society ? ` (${ev.society})` : ''}
                    </td>
                    <td className="py-3.5 px-4 font-mono-tabular text-xs font-medium text-slate-900 whitespace-nowrap">
                      {ev.dateLabel}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {ev.location}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {ev.status === 'Confirmado' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirmado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          Previsto
                        </span>
                      )}
                    </td>
                    <td
                      className="py-3.5 px-5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {ev.website && (
                          <a
                            href={ev.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-md transition-colors"
                          >
                            Site
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => downloadEventIcs(ev)}
                          title="Baixar lembrete (.ics)"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          <CalendarPlus className="w-4 h-4" />
                        </button>
                        {ev.origin === 'custom' && isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomEvent(ev.id)}
                            title="Remover evento importado"
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
