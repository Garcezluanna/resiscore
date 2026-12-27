export type AcademicEventStatus = 'Confirmado' | 'Previsto';

export interface AcademicEvent {
  id: string;
  title: string;
  shortTitle: string;
  specialty: string;
  society: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  dateLabel: string;
  location: string;
  website: string;
  source: string;
  sourceUrl?: string;
  verifiedDate: string;
  status: AcademicEventStatus;
  origin: 'pdf' | 'custom';
}

export const SOURCE_PDF_URL =
  '/assets/aistudio/congressos_medicos_2027_11-2026_by_genspark_e3754e36.pdf';

export const BUNDLED_ACADEMIC_EVENTS: AcademicEvent[] = [
  {
    id: 'cbp-2027',
    title: 'Congresso Brasileiro de Psiquiatria (CBP 2027)',
    shortTitle: 'CBP 2027 · Psiquiatria',
    specialty: 'Psiquiatria',
    society: 'ABP',
    startDate: '2027-10-13',
    endDate: '2027-10-16',
    dateLabel: '13 a 16/10/2027',
    location: 'Natal/RN',
    website: 'https://www.abp.org.br/congresso',
    source: 'Divulgação oficial ABP (redes sociais)',
    verifiedDate: '11/11/2026',
    status: 'Previsto',
    origin: 'pdf',
  },
  {
    id: 'sbc-2027',
    title: '82º Congresso Brasileiro de Cardiologia',
    shortTitle: '82º CBC · Cardiologia',
    specialty: 'Cardiologia',
    society: 'SBC',
    startDate: '2027-10-14',
    endDate: '2027-10-16',
    dateLabel: '14 a 16/10/2027',
    location: 'Rio de Janeiro/RJ',
    website: 'https://portal.cardiol.br/',
    source: 'Divulgação oficial SBC (portal.cardiol.br)',
    verifiedDate: '11/11/2026',
    status: 'Previsto',
    origin: 'pdf',
  },
  {
    id: 'sbd-2027',
    title: 'XXVI Congresso da Sociedade Brasileira de Diabetes (SBD 2027)',
    shortTitle: 'SBD 2027 · Diabetes',
    specialty: 'Diabetes',
    society: 'SBD',
    startDate: '2027-10-27',
    endDate: '2027-10-29',
    dateLabel: '27 a 29/10/2027',
    location: 'Curitiba/PR',
    website: 'https://congresso.diabetes.org.br/',
    source: 'Calendário de Congressos Médicos 2027 (UseBip)',
    sourceUrl: 'https://www.usebip.com/blogs/bip-insights/calendario-de-congressos-medicos-2027',
    verifiedDate: '11/11/2026',
    status: 'Confirmado',
    origin: 'pdf',
  },
  {
    id: 'sbp-centro-oeste-2027',
    title: 'Congresso Centro-Oeste de Pediatria 2027 (SBP)',
    shortTitle: 'Centro-Oeste · Pediatria',
    specialty: 'Pediatria',
    society: 'SBP',
    startDate: '2027-10-28',
    endDate: '2027-10-30',
    dateLabel: '28 a 30/10/2027',
    location: 'A confirmar',
    website: 'https://www.sbp.com.br/especiais/eventos/',
    source: 'Divulgação oficial SBP (redes sociais)',
    verifiedDate: '11/11/2026',
    status: 'Previsto',
    origin: 'pdf',
  },
];

export const CUSTOM_EVENTS_STORAGE_KEY = 'resiscore_custom_academic_events_v1';

export function loadCustomAcademicEvents(): AcademicEvent[] {
  try {
    const raw = localStorage.getItem(CUSTOM_EVENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AcademicEvent =>
        Boolean(item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.startDate === 'string'),
    );
  } catch {
    return [];
  }
}

export function saveCustomAcademicEvents(events: AcademicEvent[]): void {
  try {
    localStorage.setItem(CUSTOM_EVENTS_STORAGE_KEY, JSON.stringify(events));
  } catch {
    // Ignore quota errors
  }
}

export function isDateWithinEvent(isoDate: string, event: AcademicEvent): boolean {
  return isoDate >= event.startDate && isoDate <= event.endDate;
}

export function formatIsoDateBr(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function formatEventRangeLabel(startDate: string, endDate: string): string {
  const [sy, sm, sd] = startDate.split('-');
  const [ey, em, ed] = endDate.split('-');
  if (!sy || !sm || !sd) return startDate;
  if (!ey || !em || !ed || startDate === endDate) return `${sd}/${sm}/${sy}`;
  if (sy === ey && sm === em) {
    return `${sd} a ${ed}/${sm}/${sy}`;
  }
  return `${sd}/${sm}/${sy} a ${ed}/${em}/${ey}`;
}

export function downloadEventIcs(event: AcademicEvent): void {
  const startCompact = event.startDate.replace(/-/g, '');
  // ICS DTEND for VALUE=DATE is exclusive, so add 1 day
  const [ey, em, ed] = event.endDate.split('-').map(Number);
  const endObj = new Date(Date.UTC(ey, (em || 1) - 1, (ed || 1) + 1));
  const endCompact = [
    endObj.getUTCFullYear(),
    String(endObj.getUTCMonth() + 1).padStart(2, '0'),
    String(endObj.getUTCDate()).padStart(2, '0'),
  ].join('');

  const escapeIcs = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ResiScore//Eventos Academicos//PT',
    'BEGIN:VEVENT',
    `UID:${event.id}@resiscore.app`,
    `DTSTART;VALUE=DATE:${startCompact}`,
    `DTEND;VALUE=DATE:${endCompact}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    `LOCATION:${escapeIcs(event.location)}`,
    `DESCRIPTION:${escapeIcs(`${event.specialty} (${event.society}) · Status: ${event.status} · Site: ${event.website}`)}`,
    `URL:${event.website}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.id}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseBrDateRange(raw: string): { startDate: string; endDate: string } | null {
  const cleaned = raw.trim();
  // Match ISO: 2027-10-13
  const isoSingle = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoSingle) {
    return { startDate: cleaned, endDate: cleaned };
  }
  // Match range: "13 a 16/10/2027"
  const rangeSameMonth = cleaned.match(/(\d{1,2})\s*(?:a|-|–)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (rangeSameMonth) {
    const [, d1, d2, m, y] = rangeSameMonth;
    const mm = m.padStart(2, '0');
    return {
      startDate: `${y}-${mm}-${d1.padStart(2, '0')}`,
      endDate: `${y}-${mm}-${d2.padStart(2, '0')}`,
    };
  }
  // Match range across months: "28/10/2027 a 02/11/2027"
  const rangeFull = cleaned.match(
    /(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(?:a|-|–)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/,
  );
  if (rangeFull) {
    const [, d1, m1, y1, d2, m2, y2] = rangeFull;
    return {
      startDate: `${y1}-${m1.padStart(2, '0')}-${d1.padStart(2, '0')}`,
      endDate: `${y2}-${m2.padStart(2, '0')}-${d2.padStart(2, '0')}`,
    };
  }
  // Match single BR date: "13/10/2027"
  const singleBr = cleaned.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (singleBr) {
    const [, d, m, y] = singleBr;
    const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return { startDate: iso, endDate: iso };
  }
  return null;
}

function splitCsvRow(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseAcademicEventsCsv(csvText: string): AcademicEvent[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const delimiter = headerLine.split(';').length > headerLine.split(',').length ? ';' : ',';
  const headers = splitCsvRow(headerLine, delimiter).map((h) =>
    h
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''),
  );

  const findCol = (keywords: string[]) =>
    headers.findIndex((h) => keywords.some((kw) => h.includes(kw)));

  const idxTitle = findCol(['congresso', 'evento', 'titulo', 'nome']);
  const idxSpec = findCol(['especialidade', 'sociedade', 'area']);
  const idxDates = findCol(['data', 'periodo', 'inicio']);
  const idxLocation = findCol(['cidade', 'local', 'uf']);
  const idxSite = findCol(['site', 'url', 'link']);
  const idxSource = findCol(['fonte', 'origem']);
  const idxStatus = findCol(['status', 'situacao']);

  const parsed: AcademicEvent[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i], delimiter);
    const title = cols[idxTitle >= 0 ? idxTitle : 0] || '';
    const dateRaw = cols[idxDates >= 0 ? idxDates : 2] || '';
    const range = parseBrDateRange(dateRaw);
    if (!title || !range) continue;

    const specRaw = cols[idxSpec >= 0 ? idxSpec : 1] || 'Medicina';
    const statusRaw = (cols[idxStatus >= 0 ? idxStatus : 6] || '').toLowerCase();
    const status: AcademicEventStatus = statusRaw.includes('confirm') ? 'Confirmado' : 'Previsto';

    parsed.push({
      id: `csv_${Date.now()}_${i}`,
      title,
      shortTitle: title.length > 26 ? `${title.slice(0, 24)}…` : title,
      specialty: specRaw.split('(')[0].trim() || specRaw,
      society: specRaw.match(/\(([^)]+)\)/)?.[1] || '',
      startDate: range.startDate,
      endDate: range.endDate,
      dateLabel: formatEventRangeLabel(range.startDate, range.endDate),
      location: cols[idxLocation >= 0 ? idxLocation : 3] || 'A confirmar',
      website: cols[idxSite >= 0 ? idxSite : 4] || '',
      source: cols[idxSource >= 0 ? idxSource : 5] || 'Importação CSV',
      verifiedDate: new Date().toLocaleDateString('pt-BR'),
      status,
      origin: 'custom',
    });
  }

  return parsed;
}
