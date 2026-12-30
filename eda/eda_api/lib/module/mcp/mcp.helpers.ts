import * as path from 'path';
import Dashboard from '../dashboard/model/dashboard.model';
import User from '../admin/users/model/user.model';
import Group from '../admin/groups/model/group.model';

const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const SEED   = require('../../../config/seed').SEED;

const LOCALES = ['/es', '/ca', '/en', '/pl', '/fr', '/de', '/pt', '/it'];

// ============================================================
// CONFIGURACIÓN
// ============================================================

export function getAnthropicConfig() {
    const configPath = path.resolve(__dirname, '../../../config/ai.config.js');
    delete require.cache[require.resolve(configPath)];
    return require(configPath);
}

export function getBaseUrl(): string {
    const { EDA_APP_URL } = getAnthropicConfig();
    if (!EDA_APP_URL) return '';
    const cleanUrl = EDA_APP_URL.replace(/[/#\s]+$/, '');
    const hasLocale = LOCALES.some(l => cleanUrl.includes(l));
    return hasLocale ? `${cleanUrl}/#` : `${cleanUrl}/es/#`;
}

// ============================================================
// TIPOS E INTERFACES
// ============================================================

export interface ToolResponse {
    data: any[];
    opciones_unicas: Array<{opcion_num: number; dashboard_nombre: string; panel_titulo: string; tiene_filtros?: boolean; datasource_id?: string; dashboard_id?: string; panel_index?: number;}>;
    fallback_sugerencias: any[];
    error: string | null;
    filters_applied: Record<string, any>;
    raw_text: string;
}

export interface ChatContext {
    requestId: string;
    userId: string;
    userEmail: string;
    userRole: string;
    query: string;
    startTime: Date;
    selectedDashboards: string[];
    appliedFilters: Record<string, any>;
    toolsCalled: Array<{name: string; params: any; success: boolean; duration: number; retries: number; error?: string;}>;
    responseGenerated: boolean;
    totalDuration: number;
}

// ============================================================
// CONTEXTO DE CHAT
// ============================================================

export function parseToolResponse(resultText: string): ToolResponse {
    const response: ToolResponse = {data: [], opciones_unicas: [], fallback_sugerencias: [], error: null, filters_applied: {}, raw_text: resultText};
    if (!resultText || resultText.trim() === '') {response.error = 'Respuesta vacía del tool'; return response;}
    try {
        const parsed = JSON.parse(resultText);
        if (Array.isArray(parsed.opciones_unicas)) {response.opciones_unicas = parsed.opciones_unicas.filter((o: any) => o.opcion_num && (o.dashboard_nombre || o.dashboard_id) && (o.panel_titulo || o.panel_index !== undefined));}
        if (Array.isArray(parsed.fallback_sugerencias)) {response.fallback_sugerencias = parsed.fallback_sugerencias.filter((s: any) => s.datasource_id && (s.campos_relevantes || s.nombre));}
        response.data = parsed.data || [];
        response.filters_applied = parsed.filters_applied || {};
        response.error = parsed.error || null;
        if (response.data.length === 0 && !response.error) {response.error = 'Sin datos para los parámetros especificados';}
    } catch (parseErr: any) {response.error = `Error parseando: ${parseErr.message}`;}
    return response;
}

export function extractTextContent(result: any): string {
    try {
        if (!result || !result.content) return '';
        const textContent = (result.content as any[]).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim();
        if (!textContent) return JSON.stringify({error: 'Empty response'});
        return textContent;
    } catch (err: any) {return JSON.stringify({error: `Extraction failed: ${err.message}`});}
}

export function calculateDynamicTimeout(params: any): number {
    let timeout = 60_000;
    if (params.filters && Object.keys(params.filters).length > 2) timeout += 10_000;
    if (params.time_range === 'all_time' || params.time_range === 'last_year') timeout += 5_000;
    if (params.limit && params.limit > 1000) timeout += 10_000;
    return Math.min(timeout, 60_000);
}

export function createChatContext(user: any, query: string): ChatContext {
    return {requestId: `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, userId: user._id?.toString() || 'unknown', userEmail: user.email || 'unknown', userRole: user.role || 'user', query, startTime: new Date(), selectedDashboards: [], appliedFilters: {}, toolsCalled: [], responseGenerated: false, totalDuration: 0};
}

export function logToolCall(ctx: ChatContext, toolName: string, params: any, success: boolean, duration: number, retries: number, error?: string) {
    ctx.toolsCalled.push({name: toolName, params, success, duration, retries, error});
    const status = success ? '✅' : '❌';
    console.log(`[${ctx.requestId}] ${status} ${toolName} | ${duration}ms | Retries: ${retries}`);
}

export function finalizeChatContext(ctx: ChatContext): void {
    ctx.totalDuration = Date.now() - ctx.startTime.getTime();
    ctx.responseGenerated = true;
    const successRate = ctx.toolsCalled.length > 0 ? ((ctx.toolsCalled.filter(t => t.success).length / ctx.toolsCalled.length) * 100).toFixed(1) : 0;
    console.log(`[${ctx.requestId}] Duration: ${ctx.totalDuration}ms | Tools: ${ctx.toolsCalled.length} | Success: ${successRate}%`);
}

// ============================================================
// AUTENTICACIÓN
// ============================================================
// --- Auth interno (sin HTTP) ---
export async function loginInternal(): Promise<string> {
    const { MCP_EMAIL, MCP_PASSWORD } = getAnthropicConfig();
    if (!MCP_EMAIL || !MCP_PASSWORD) {
        throw new Error('MCP_EMAIL y MCP_PASSWORD no están configurados en el servidor.');
    }
    const user: any = await User.findOne({ email: MCP_EMAIL }).exec();
    if (!user) throw new Error(`Usuario no encontrado: ${MCP_EMAIL}`);
    if (!bcrypt.compareSync(MCP_PASSWORD, user.password)) throw new Error('Credenciales incorrectas.');
    user.password = ':)';
    const token = jwt.sign({ user }, SEED, { expiresIn: 14400 });
    console.log('[MCP] loginInternal — OK | usuario:', user.email, '| role:', user.role);
    return token;
}

// --- MCP Server ---
export async function resolveUser(requestUser?: any): Promise<any> {
    if (requestUser) {
        console.log('[MCP] resolveUser — fuente: sesión | usuario:', requestUser.email ?? requestUser._id ?? '(desconocido)');
        return requestUser;
    }
    console.log('[MCP] resolveUser — fuente: loginInternal (eda_api_config)');
    const token = await loginInternal();
    const decoded: any = jwt.verify(token, SEED);
    console.log('[MCP] resolveUser — usuario del config:', decoded.user?.email ?? '(desconocido)');
    return decoded.user;
}

// ============================================================
// HELPERS DE DATOS
// ============================================================

// --- Helper: apiBase + token para llamadas HTTP internas ---
export function buildApiCall(user: any): { apiBase: string; token: string } {
    const { MCP_URL } = getAnthropicConfig();
    const apiBase = MCP_URL.replace(/\/ia$/, '');
    const token = jwt.sign({ user }, SEED, { expiresIn: 14400 });
    return { apiBase, token };
}

// --- Helper para obtener dashboards por usuario ---
export async function getAllDashboards(userId: string) {
    const groups = await Group.find({ users: { $in: [userId] } }).exec();
    const isAdmin = groups.some((g: any) => g.role === 'EDA_ADMIN_ROLE');
    const groupIds = groups.map((g: any) => g._id);
    console.log('[MCP] getAllDashboards — userId:', userId, '| isAdmin:', isAdmin, '| grupos:', groupIds.length);

    if (isAdmin) {
        const all = await Dashboard.find({}, 'config.title config.visible').exec();
        const privados = all.filter((d: any) => d.config?.visible === 'private');
        const grupo    = all.filter((d: any) => d.config?.visible === 'group');
        const comunes  = all.filter((d: any) => ['public', 'common'].includes(d.config?.visible));
        const publicos = all.filter((d: any) => ['shared', 'open'].includes(d.config?.visible));
        console.log('[MCP] getAllDashboards (admin) — privados:', privados.length, '| grupo:', grupo.length, '| comunes:', comunes.length, '| públicos:', publicos.length);
        return { privados, grupo, comunes, publicos };
    }

    const [privados, grupo, comunes, publicos] = await Promise.all([
        Dashboard.find({ 'config.visible': 'private', user: userId }, 'config.title config.visible').exec(),
        Dashboard.find({ 'config.visible': 'group', group: { $in: groupIds } }, 'config.title config.visible').exec(),
        Dashboard.find({ 'config.visible': { $in: ['public', 'common'] } }, 'config.title config.visible').exec(),
        Dashboard.find({ 'config.visible': { $in: ['shared', 'open'] } }, 'config.title config.visible').exec(),
    ]);

    console.log('[MCP] getAllDashboards — privados:', privados.length, '| grupo:', grupo.length, '| comunes:', comunes.length, '| públicos:', publicos.length);
    return { privados, grupo, comunes, publicos };
}

// --- Datasources accesibles vía /datasource/namesForDashboard ---
// Devuelve Map<id, model_name> — excluye ia_visibility=NONE (filtrado en el controlador)
export async function getAccessibleDatasourceIds(user: any): Promise<Map<string, string>> {
    const { apiBase, token } = buildApiCall(user);
    const url = `${apiBase}/datasource/namesForDashboard?token=${token}`;

    console.log('[MCP] getAccessibleDatasourceIds — GET', apiBase + '/datasource/namesForDashboard');
    const response = await fetch(url);
    if (!response.ok) {
        const body = await response.text();
        throw new Error(`namesForDashboard HTTP ${response.status}: ${body}`);
    }
    const data: any = await response.json();
    const map = new Map<string, string>();
    for (const d of (data.ds ?? [])) {
        if ((d.ia_visibility ?? 'FULL') === 'NONE') {
            console.log('[MCP] getAccessibleDatasourceIds — excluido (ia_visibility=NONE):', d.model_name ?? d._id);
            continue;
        }
        map.set(d._id.toString(), d.model_name ?? d._id.toString());
    }
    console.log('[MCP] getAccessibleDatasourceIds — accesibles (sin NONE):', map.size);
    return map;
}

// --- Filtrado ia_visibility ---
export function filterDatasourceForAI(ds: any): any | null {
    const raw = ds?.toObject ? ds.toObject() : ds;
    const metadata = raw?.ds?.metadata ?? {};
    const modelVisibility: string = metadata.ia_visibility ?? 'FULL';
    if (modelVisibility === 'NONE') return null;

    const modelRaw = raw?.ds?.model;
    const tables: any[] = Array.isArray(modelRaw?.tables)
        ? modelRaw.tables
        : Array.isArray(modelRaw)
            ? modelRaw
            : [];
    const filteredTables = tables
        .filter((table: any) => (table.ia_visibility ?? 'FULL') !== 'NONE')
        .map((table: any) => {
            const tableVisibility: string = table.ia_visibility ?? 'FULL';
            const colsRaw = table.columns;
            const allColumns: any[] = Array.isArray(colsRaw) ? colsRaw : (colsRaw && typeof colsRaw === 'object' ? Object.values(colsRaw) : []);
            const filteredColumns = allColumns.filter((col: any) => (col.ia_visibility ?? 'FULL') !== 'NONE');
            if (tableVisibility === 'DECLARATION') {
                return {
                    name: table.table_name,
                    ia_visibility: tableVisibility,
                    columns: filteredColumns.map((col: any) => ({
                        name: col.column_name,
                        type: col.column_type,
                        ia_visibility: col.ia_visibility ?? 'FULL',
                    })),
                };
            }
            return {
                ...table,
                ia_visibility: tableVisibility,
                columns: filteredColumns.map((col: any) => {
                    const colVisibility: string = col.ia_visibility ?? 'FULL';
                    if (colVisibility === 'DECLARATION') {
                        return { name: col.column_name, type: col.column_type, ia_visibility: colVisibility };
                    }
                    return { ...col, ia_visibility: colVisibility };
                }),
            };
        });

    return {
        _id: raw._id,
        model_name: metadata.model_name,
        model_description: metadata.model_description ?? undefined,
        ia_visibility: modelVisibility,
        tables: filteredTables,
    };
}

// ============================================================
// HELPERS DE CONSULTA
// ============================================================
// --- Detección de intent de ranking (ES / CA / EN, tolerante a errores de tilde) ---
export function detectRankingIntent(q: string): { topN: number | null; direction: 'Asc' | 'Desc' | null } {
    const norm = q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const words = new Set(norm.match(/\b\w+\b/g) ?? []);

    const descWords = new Set([
        'top', 'best', 'highest', 'most', 'largest', 'biggest', 'max', 'maximum', 'first',
        'mejor', 'mejores', 'mas', 'mayor', 'mayores', 'maximo', 'maximos',
        'primero', 'primeros', 'principal', 'principales',
        'millor', 'millors', 'major', 'majors', 'maxim', 'maxims', 'primer', 'primers',
    ]);
    const ascWords = new Set([
        'worst', 'lowest', 'least', 'smallest', 'min', 'minimum', 'last', 'bottom',
        'peor', 'peores', 'menor', 'menores', 'minimo', 'minimos', 'ultimo', 'ultimos',
        'pitjor', 'pitjors', 'minim', 'minims', 'ultim', 'ultims', 'darrer', 'darrers',
    ]);

    const isDesc = [...words].some(w => descWords.has(w));
    const isAsc  = [...words].some(w => ascWords.has(w));
    const direction: 'Asc' | 'Desc' | null = isDesc && !isAsc ? 'Desc' : isAsc && !isDesc ? 'Asc' : null;

    const nums = norm.match(/\b(\d+)\b/g);
    const topN = direction && nums ? (nums.map(Number).find(n => n > 0 && n <= 500) ?? null) : null;

    return { topN, direction };
}

// --- Filtros globales del dashboard guardados en BD (dashboard.config.filters) ---
// ============================================================
// RANGOS DE FECHA DINÁMICOS ("esta semana", "mes en curso"...)
// ============================================================
// Réplica server-side de DateUtils.getRange() (eda_app/.../date-utils.service.ts).
// El navegador recalcula estos rangos cada vez que abre el dashboard; lo guardado en Mongo
// (selectedItems / filter_elements) es solo una foto fija del día en que se guardó/abrió por
// última vez. El asistente no tiene navegador, así que si quiere el mismo dato que ve el
// usuario en pantalla hoy, tiene que recalcular el rango él mismo — no basta con omitirlo.
function toISODate(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(d: Date, n: number): Date { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
function addMonths(d: Date, n: number): Date { const r = new Date(d); r.setMonth(r.getMonth() + n); return r; }
function addYears(d: Date, n: number): Date { const r = new Date(d); r.setFullYear(r.getFullYear() + n); return r; }
function startOfMonth(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), 1); }
function endOfMonth(d: Date): Date { return new Date(d.getFullYear(), d.getMonth() + 1, 0); }
function startOfYear(d: Date): Date { return new Date(d.getFullYear(), 0, 1); }
function endOfYear(d: Date): Date { return new Date(d.getFullYear(), 11, 31); }
function startOfQuarter(d: Date): Date { const q = Math.floor(d.getMonth() / 3); return new Date(d.getFullYear(), q * 3, 1); }
function endOfQuarter(d: Date): Date { const q = Math.floor(d.getMonth() / 3); return new Date(d.getFullYear(), q * 3 + 3, 0); }
function startOfIsoWeek(d: Date): Date { const r = new Date(d); const day = r.getDay() || 7; if (day !== 1) r.setDate(r.getDate() - (day - 1)); return r; }
function endOfIsoWeek(d: Date): Date { const r = startOfIsoWeek(d); return addDays(r, 6); }

/** Resuelve un preset de DateUtils.getRange() a fechas reales de hoy. null = preset no soportado
 *  aquí (el llamador debe omitir el filtro antes que aplicarlo con una fecha equivocada). */
export function resolveDynamicRange(range: string): [string, string] | null {
    const today = new Date();
    switch (range) {
        case 'all':
        case 'beforeTodayIncluded':   return [toISODate(new Date(1939, 0, 1)), toISODate(today)];
        case 'null':                  return [toISODate(new Date(1900, 0, 1)), toISODate(new Date(1900, 0, 1))];
        case 'today':                 return [toISODate(today), toISODate(today)];
        case 'yesterday':             return [toISODate(addDays(today, -1)), toISODate(addDays(today, -1))];
        case 'beforeYesterday':       return [toISODate(addDays(today, -2)), toISODate(addDays(today, -2))];
        case 'tomorrow':              return [toISODate(addDays(today, 1)), toISODate(addDays(today, 1))];
        case 'pastTomorrow':          return [toISODate(addDays(today, 2)), toISODate(addDays(today, 2))];
        case 'weekStart':             return [toISODate(startOfIsoWeek(today)), toISODate(today)];
        case 'weekStartFull':         return [toISODate(startOfIsoWeek(today)), toISODate(endOfIsoWeek(today))];
        case 'pastWeek':              { const d = addDays(today, -7); return [toISODate(startOfIsoWeek(d)), toISODate(d)]; }
        case 'pastWeekFull':          { const d = addDays(today, -7); const mon = startOfIsoWeek(d); return [toISODate(mon), toISODate(addDays(mon, 6))]; }
        case 'nextWeek':              { const d = addDays(today, 7); return [toISODate(startOfIsoWeek(d)), toISODate(endOfIsoWeek(d))]; }
        case 'monthStart':            return [toISODate(startOfMonth(today)), toISODate(today)];
        case 'monthStartFull':        return [toISODate(startOfMonth(today)), toISODate(endOfMonth(today))];
        case 'pastMonth':             { const d = addMonths(today, -1); return [toISODate(startOfMonth(d)), toISODate(d)]; }
        case 'pastMonthFull':         { const d = addMonths(today, -1); return [toISODate(startOfMonth(d)), toISODate(endOfMonth(d))]; }
        case 'nextMonth':             { const d = addMonths(today, 1); return [toISODate(startOfMonth(d)), toISODate(endOfMonth(d))]; }
        case 'monthStartPreviousYear': { const d = addYears(today, -1); return [toISODate(startOfMonth(d)), toISODate(d)]; }
        case 'monthFullPreviousYear':  { const d = addYears(today, -1); return [toISODate(startOfMonth(d)), toISODate(endOfMonth(d))]; }
        case 'yearStart':             return [toISODate(startOfYear(today)), toISODate(today)];
        case 'yearStartFull':         return [toISODate(startOfYear(today)), toISODate(endOfYear(today))];
        case 'yearStartPreviousYear':     { const d = addYears(today, -1); return [toISODate(startOfYear(d)), toISODate(d)]; }
        case 'yearStartPreviousYearFull': { const d = addYears(today, -1); return [toISODate(startOfYear(d)), toISODate(endOfYear(d))]; }
        case 'nextYear':              { const d = addYears(today, 1); return [toISODate(startOfYear(d)), toISODate(endOfYear(d))]; }
        case 'quarterStart':          return [toISODate(startOfQuarter(today)), toISODate(today)];
        case 'lastQuarter':           { const d = addMonths(today, -3); return [toISODate(startOfQuarter(d)), toISODate(endOfQuarter(d))]; }
        case 'nextQuarter':           { const d = addMonths(today, 3); return [toISODate(startOfQuarter(d)), toISODate(endOfQuarter(d))]; }
        case 'last3':   return [toISODate(addDays(today, -2)), toISODate(today)];
        case 'last7':   return [toISODate(addDays(today, -6)), toISODate(today)];
        case 'last15':  return [toISODate(addDays(today, -14)), toISODate(today)];
        case 'last30':  return [toISODate(addDays(today, -29)), toISODate(today)];
        case 'last60':  return [toISODate(addDays(today, -59)), toISODate(today)];
        case 'last90':  return [toISODate(addDays(today, -89)), toISODate(today)];
        case 'last120': return [toISODate(addDays(today, -119)), toISODate(today)];
        case 'last365': return [toISODate(addDays(today, -364)), toISODate(today)];
        case 'next3':   return [toISODate(addDays(today, 1)), toISODate(addDays(today, 3))];
        case 'next7':   return [toISODate(addDays(today, 1)), toISODate(addDays(today, 7))];
        case 'next15':  return [toISODate(addDays(today, 1)), toISODate(addDays(today, 15))];
        case 'next30':  return [toISODate(addDays(today, 1)), toISODate(addDays(today, 30))];
        case 'next60':  return [toISODate(addDays(today, 1)), toISODate(addDays(today, 60))];
        case 'next90':  return [toISODate(addDays(today, 1)), toISODate(addDays(today, 90))];
        case 'next120': return [toISODate(addDays(today, 1)), toISODate(addDays(today, 120))];
        case 'next365': return [toISODate(addDays(today, 1)), toISODate(addDays(today, 365))];
        default: return null; // preset no reconocido (o 'customDate'): que decida el llamador
    }
}

// Formato RAW tal y como los guarda GlobalFilterComponent: selectedColumn, selectedTable,
// selectedItems, etc. (ver eda_app GlobalFiltersService.formatFilter). Cuando el usuario
// pregunta desde una sesión/pestaña distinta a la del dashboard abierto, esto es lo único
// a lo que el asistente puede acceder (no hay memoria JS compartida entre pestañas) — por
// eso se usan los filtros guardados, no los que estén aplicados "en caliente" en otra sesión.
// Solo se traducen los casos simples y seguros; el resto se descarta (mejor no aplicar un
// filtro que aplicarlo mal con una fecha o lista equivocada).
export function formatStoredDashboardFilters(rawFilters: any[]): any[] {
    if (!Array.isArray(rawFilters)) return [];
    const result: any[] = [];
    for (const f of rawFilters) {
        try {
            if (!f?.isGlobal) continue;
            if (f.pathList) continue; // filtro dependiente/árbol: demasiado complejo para replicar aquí con seguridad
            const columnType: string | undefined = f.selectedColumn?.column_type ?? f.column?.value?.column_type;
            const columnName: string | undefined = f.selectedColumn?.column_name ?? f.column?.value?.column_name;
            const tableName: string | undefined = f.selectedTable?.table_name ?? f.table?.value;

            // dynamicValue falta en filtros legacy guardados antes de que existiera ese campo (el
            // frontend lo rellena al vuelo a partir de selectedRange, ver normalizeLegacyFilter en
            // global-filters.service.ts) — por eso aquí solo miramos selectedRange, igual que él.
            // Si es un rango dinámico ("mes en curso", "esta semana"...), lo recalculamos a hoy en
            // vez de usar el selectedItems guardado, que es solo una foto fija de cuando se guardó
            // el dashboard. Si el preset no está soportado, se omite — mejor no aplicar nada que
            // aplicar una fecha equivocada.
            const isDynamicRange = !!f.selectedRange && f.selectedRange !== 'customDate';
            const resolvedRange = isDynamicRange ? resolveDynamicRange(f.selectedRange) : null;
            if (isDynamicRange && !resolvedRange) continue;

            const items: any[] = resolvedRange ?? (Array.isArray(f.selectedItems) ? f.selectedItems : []);
            if (!columnName || !tableName || items.length === 0) continue;

            const isDate = columnType === 'date';
            const v1 = items[0];
            const v2 = isDate ? (items[1] ?? v1) : undefined; // fecha única seleccionada → mismo día como rango

            result.push({
                filter_id: f.id,
                filter_table: tableName,
                filter_column: columnName,
                filter_column_type: columnType,
                filter_type: isDate ? 'between' : 'in',
                filter_elements: isDate
                    ? [{ value1: v1 ? [v1] : [] }, { value2: v2 ? [v2] : [] }]
                    : [{ value1: items }],
                isGlobal: true,
            });
        } catch (_) { /* filtro con forma inesperada: se omite, no se aplica a medias */ }
    }
    return result;
}

