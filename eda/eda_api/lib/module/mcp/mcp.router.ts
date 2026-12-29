import express, { Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { MCPAIProviderFactory } from '../../services/prompt/providers/mcp/mcp-ai-provider.factory';
import { MCPHistoryMessage } from '../../services/prompt/providers/mcp/mcp-ai-provider.interface';
import { NormalizedTool } from '../../services/prompt/providers/ai-provider.interface';
import { authGuard } from '../../guards/auth-guard';
import { buildEnhancedSystemPrompt, CHAT_MAIN_SYSTEM_PROMPT, CHART_HONESTY_RULE } from './mcp.prompts';
import * as MCPUtils from './mcp.helpers';
import * as mcpServer from './mcp.server';
import { isFirstWorker } from '../../utils/cluster.util';

const jwt    = require('jsonwebtoken');
const SEED   = require('../../../config/seed').SEED;

// ============================================================
// TIPOS Y FUNCIONES DE MEJORA
// ============================================================

// --- Express router ---
const McpRouter = express.Router();

// Log de arranque: solo en el primer worker para evitar duplicados en cluster
if (isFirstWorker()) {
    const { EDA_APP_URL, MODEL, AVAILABLE, MAX_TOKENS, MCP_EMAIL, MCP_PASSWORD } = MCPUtils.getAnthropicConfig();
    if (!AVAILABLE) {
        console.log('[MCP] No configurado');
    } else {
        console.log('[MCP] ========== ROUTER INICIADO ==========');
        console.log('[MCP] EDA_APP_URL :', EDA_APP_URL || '(no configurado)');
        console.log('[MCP] MODEL       :', MODEL || '(no configurado)');
        console.log('[MCP] MAX_TOKENS  :', MAX_TOKENS);
        console.log('[MCP] MCP_EMAIL   :', MCP_EMAIL || '(no configurado)');
        console.log('[MCP] MCP_PASSWORD:', MCP_PASSWORD ? '(configurado)' : '(no configurado)');
        console.log('[MCP] =========================================');
    }
}

/**
 * @openapi
 * /ia:
 *   post:
 *     description: MCP (Model Context Protocol) server endpoint. Handles MCP protocol requests including tool calls and resource access via Streamable HTTP transport.
 *     parameters:
 *       - name: x-user-token
 *         in: header
 *         type: string
 *         description: Optional JWT user token to associate the MCP request with an authenticated Edalitics user
 *       - name: body
 *         in: body
 *         schema:
 *           type: object
 *           properties:
 *             method:
 *               type: string
 *               description: MCP protocol method name (e.g. tools/call, tools/list)
 *             params:
 *               type: object
 *               description: MCP method parameters
 *     responses:
 *       200:
 *         description: MCP request processed successfully.
 *       500:
 *         description: Server error processing MCP request.
 *     tags:
 *       - MCP Routes
 *   get:
 *     description: Returns the MCP service status and version information.
 *     responses:
 *       200:
 *         description: MCP service info returned (service name, version, status, transport type).
 *     tags:
 *       - MCP Routes
 */
McpRouter.post('/', async (req: Request, res: Response) => {
    // callInterceptor sets req.query = undefined; restore it so the MCP SDK can access it
    if (!req.query) (req as any).query = (req as any).qs || {};

    console.log('[MCP] POST /ia/mcp — method:', req.body?.method, '| tool:', req.body?.params?.name ?? '-', '| Accept:', req.headers.accept);

    // Intentar recuperar el usuario del header x-user-token (enviado desde /chat)
    let requestUser: any = null;
    const userToken = req.headers['x-user-token'] as string;
    console.log('[MCP] x-user-token presente:', !!userToken);
    if (userToken) {
        console.log('[MCP] Intentando verificar x-user-token...');
        try {
            const decoded: any = jwt.verify(userToken, SEED);
            requestUser = decoded.user;
            console.log('[MCP] x-user-token OK — usuario:', requestUser?.email ?? '(sin email)', '| id:', requestUser?._id ?? '(sin id)', '| role:', requestUser?.role ?? '(sin role)');
        } catch (e: any) {
            console.warn('[MCP] x-user-token inválido:', e.message, '→ fallback a loginInternal');
        }
    } else {
        console.log('[MCP] Sin x-user-token → se usará loginInternal con el usuario del config');
    }

    // Contexto del dashboard que el usuario tiene abierto en pantalla (enviado desde /chat),
    // con sus filtros aplicados en vivo — ver x-dashboard-context más abajo.
    let dashboardContext: any = null;
    const dashboardContextHeader = req.headers['x-dashboard-context'] as string;
    if (dashboardContextHeader) {
        try {
            dashboardContext = JSON.parse(decodeURIComponent(dashboardContextHeader));
        } catch (e: any) {
            console.warn('[MCP] x-dashboard-context inválido:', e.message);
        }
    }

    try {
        const server = mcpServer.createMcpServer(requestUser, dashboardContext);
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
        res.on('close', () => transport.close());
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
    } catch (err: any) {
        console.error('[MCP] Error handling request:', err.message);
        if (!res.headersSent) {
            res.status(500).json({ error: err.message });
        }
    }
});

McpRouter.get('/', (_req: Request, res: Response) => {
    res.json({ service: 'eda-mcp', version: '1.0.0', status: 'ok', transport: 'Streamable HTTP' });
});

/**
 * @openapi
 * /ia/chat:
 *   post:
 *     description: AI chat assistant endpoint. Accepts a conversation history and uses an LLM with MCP tools to answer questions about Edalitics dashboards and data. Requires authentication.
 *     parameters:
 *       - name: body
 *         in: body
 *         required: true
 *         schema:
 *           type: object
 *           required:
 *             - messages
 *           properties:
 *             messages:
 *               type: array
 *               description: Conversation history in chronological order
 *               items:
 *                 type: object
 *                 properties:
 *                   role:
 *                     type: string
 *                     enum: [user, assistant]
 *                   content:
 *                     type: string
 *             dashboardContext:
 *               type: object
 *               description: Optional. The dashboard the user is currently viewing and its live, on-screen filters, so get_data_from_dashboard answers with the same data the user sees instead of only the panel's saved filters.
 *               properties:
 *                 dashboardId:
 *                   type: string
 *                 filters:
 *                   type: array
 *                   items:
 *                     type: object
 *     responses:
 *       200:
 *         description: AI response returned. May include optional dashboard/panel options array for exploration results.
 *       400:
 *         description: Missing or invalid messages array.
 *       401:
 *         description: Unauthorized - authentication required.
 *       503:
 *         description: AI assistant is not available (API key not configured).
 *       500:
 *         description: Server error processing chat request.
 *     tags:
 *       - MCP Routes
 */
McpRouter.post('/chat', authGuard, async (req: Request, res: Response) => {
    const { MODEL, AVAILABLE, MAX_TOKENS, EDA_APP_URL, MCP_URL } = MCPUtils.getAnthropicConfig();

    if (!AVAILABLE) {
        return res.status(503).json({ ok: false, response: 'El asistente de IA no está disponible. Configura la API key en la configuración.' });
    }

    const { messages, dashboardContext } = req.body;
    const userId = (req as any).user?._id?.toString() ?? '';

    if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ ok: false, response: 'Se requiere el campo messages[].' });
    }

    // dashboardContext (opcional): { dashboardId, filters } del dashboard que el usuario
    // tiene abierto en pantalla, con sus filtros aplicados en vivo (ver uso en mcp.server.ts).
    const hasDashboardContext = dashboardContext && typeof dashboardContext === 'object' && dashboardContext.dashboardId;
    console.log('[CHAT] dashboardContext recibido:', hasDashboardContext ? `dashboard ${dashboardContext.dashboardId} con ${(dashboardContext.filters ?? []).length} filtro(s)` : '(ninguno)');

    // SSE setup
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const sseWrite = (chunk: string) => {
        if (!res.writableEnded) {
            res.write(chunk);
            (res as any).flush?.(); // needed when compression() middleware is active
        }
    };
    const sendStatus = (code: string) => sseWrite(`event: status\ndata: ${JSON.stringify({ code })}\n\n`);
    const sendResponse = (payload: any) => {
        sseWrite(`event: response\ndata: ${JSON.stringify(payload)}\n\n`);
        if (!res.writableEnded) res.end();
    };

    console.log('[CHAT] POST /ia/chat — mensajes:', messages.length, '| user:', userId);
    console.log('[CHAT] Config — MODEL:', MODEL, '| MAX_TOKENS:', MAX_TOKENS, '| EDA_APP_URL:', EDA_APP_URL || '(no configurado)');

    const mcpClient = new Client({ name: 'eda-chat', version: '1.0.0' });

    try {
        sendStatus('connecting');
        console.log('[CHAT] Conectando a MCP:', MCP_URL || '(no configurado)');
        const reqUser = (req as any).user;
        const userToken = reqUser ? jwt.sign({ user: reqUser }, SEED, { expiresIn: 14400 }) : '';
        console.log('[CHAT] x-user-token a enviar — usuario:', reqUser?.email ?? reqUser?._id ?? '(ninguno)', '| token generado:', !!userToken);
        const lastUserMsg = [...messages].reverse().find((m: any) => m.role === 'user')?.content ?? '';
        const ctx = MCPUtils.createChatContext(reqUser || {}, typeof lastUserMsg === 'string' ? lastUserMsg : '');
        const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
            requestInit: {
                headers: {
                    'x-user-token': userToken,
                    ...(hasDashboardContext ? { 'x-dashboard-context': encodeURIComponent(JSON.stringify(dashboardContext)) } : {}),
                },
            },
        });
        await mcpClient.connect(transport);
        console.log('[CHAT] Conexión MCP establecida OK');

        const { tools: mcpTools } = await mcpClient.listTools();
        console.log('[CHAT] Tools MCP disponibles (' + mcpTools.length + '):', mcpTools.map((t: any) => t.name).join(', '));

        const normalizedTools: NormalizedTool[] = mcpTools.map((tool: any) => ({
            name: tool.name,
            description: tool.description || '',
            parameters: tool.inputSchema || { type: 'object', properties: {} },
        }));

        const aiConfig = MCPUtils.getAnthropicConfig();
        const provider = MCPAIProviderFactory.create(aiConfig);

        const history: MCPHistoryMessage[] = messages.map((m: any) => ({
            type: m.role as 'user' | 'assistant',
            content: m.content,
        }));

        let iterations = 0;
        const MAX_ITERATIONS = 10;
        let lastExplorationOptions: any[] = [];
        let lastChartData: any = null;
        let lastDashboardProposal: any = null;

        while (iterations < MAX_ITERATIONS) {
            iterations++;
            sendStatus(iterations === 1 ? 'analyzing' : 'processing');
            console.log('[CHAT] Iteración', iterations, '— llamando a IA...');

            const turnResult = await provider.turn(
                [
                    buildEnhancedSystemPrompt(reqUser || {}),
                    CHAT_MAIN_SYSTEM_PROMPT,
                    ...(aiConfig.STRICT_CHARTS ? [CHART_HONESTY_RULE] : []),
                    ...(aiConfig.CONTEXT ? [aiConfig.CONTEXT] : []),
                ],
                history,
                normalizedTools,
                MAX_TOKENS || 4096
            );

            console.log('[CHAT] done:', turnResult.done, '| toolCalls:', turnResult.toolCalls?.length ?? 0);

            if (turnResult.done) {
                sendStatus('preparing');
                const fullText = turnResult.text ?? '';
                const responsePayload: any = { ok: true, response: fullText };
                if (lastExplorationOptions.length > 1) {
                    console.log('[CHAT] done — mostrando todas las opciones:', lastExplorationOptions.length);
                    responsePayload.options = lastExplorationOptions.map((o: any) => ({
                        num: o.opcion_num,
                        label: `${o.dashboard_nombre} — ${o.panel_titulo}`,
                        dashboard_nombre: o.dashboard_nombre,
                        panel_titulo: o.panel_titulo,
                        tiene_filtros: o.tiene_filtros ?? false,
                        dashboard_id: o.dashboard_id,
                        filtros_nombres: (o.alcance ?? '').replace(/^Filtros:\s*/i, '').replace(/^Sin filtros$/i, '') || '',
                        panel_index: o.panel_index,
                        dashboard_url: o.dashboard_url,
                    }));
                    lastExplorationOptions = [];
                }
                if (lastDashboardProposal) {
                    console.log('[CHAT] done — incluyendo propuesta de dashboard:', lastDashboardProposal.proposed_title);
                    responsePayload.options = [{
                        num: 1,
                        type: 'generate_confirm',
                        label: lastDashboardProposal.proposed_title,
                        datasource_id: lastDashboardProposal.datasource_id,
                        datasource_name: lastDashboardProposal.datasource_name,
                        proposed_title: lastDashboardProposal.proposed_title,
                        description: lastDashboardProposal.description,
                    }];
                    lastDashboardProposal = null;
                }
                if (lastChartData) {
                    console.log('[CHAT] done — incluyendo chart en payload:', lastChartData.title);
                    responsePayload.chart = lastChartData;
                    lastChartData = null;
                }
                const words = fullText.split(' ');
                for (let i = 0; i < words.length; i++) {
                    const chunk = (i === 0 ? '' : ' ') + words[i];
                    sseWrite(`event: token\ndata: ${JSON.stringify({ text: chunk })}\n\n`);
                    await new Promise(r => setTimeout(r, 18));
                }
                MCPUtils.finalizeChatContext(ctx);
                sendResponse(responsePayload);
                return;
            }

            // Tool calls — ejecutar y añadir al historial normalizado
            const toolCalls = turnResult.toolCalls!;
            history.push({ type: 'assistant_tool_calls', toolCalls });
            sendStatus('searching');

            const toolResults = await Promise.all(
                toolCalls.map(async (tc) => {
                    console.log('[CHAT] Ejecutando tool MCP:', tc.name, '| input:', JSON.stringify(tc.arguments));
                    let resultText = '';
                    const toolStart = Date.now();
                    try {
                        const TOOL_TIMEOUT_MS = MCPUtils.calculateDynamicTimeout(tc.arguments);
                        const timeoutPromise = new Promise<never>((_, reject) =>
                            setTimeout(() => reject(new Error(`Tool "${tc.name}" timeout tras ${TOOL_TIMEOUT_MS / 1000}s`)), TOOL_TIMEOUT_MS)
                        );
                        const result = await Promise.race([
                            mcpClient.callTool({ name: tc.name, arguments: tc.arguments }),
                            timeoutPromise,
                        ]);
                        resultText = MCPUtils.extractTextContent(result);
                        console.log('[CHAT] Tool MCP', tc.name, 'result length:', resultText.length);
                        MCPUtils.logToolCall(ctx, tc.name, tc.arguments, true, Date.now() - toolStart, 0);
                        if (tc.name === 'get_data_from_dashboard') {
                            try {
                                const parsed = JSON.parse(resultText);
                                if (Array.isArray(parsed?.opciones_unicas) && parsed.opciones_unicas.length > 1) {
                                    lastExplorationOptions = parsed.opciones_unicas;
                                } else {
                                    lastExplorationOptions = [];
                                }
                                // Strip chart data from LLM context; send to frontend separately
                                let chartFound: any;
                                if (Array.isArray(parsed?.panels)) {
                                    chartFound = parsed.panels.find((p: any) => p.grafico_barras)?.grafico_barras;
                                    if (chartFound) parsed.panels.forEach((p: any) => { delete p.grafico_barras; });
                                } else if (parsed?.grafico_barras) {
                                    chartFound = parsed.grafico_barras;
                                    delete parsed.grafico_barras;
                                }
                                if (chartFound) lastChartData = chartFound;
                                resultText = JSON.stringify(parsed);
                            } catch (_) {}
                        }
                        if (tc.name === 'propose_dashboard') {
                            try {
                                const parsed = JSON.parse(resultText);
                                if (parsed?.type === 'dashboard_proposal') {
                                    lastDashboardProposal = parsed;
                                }
                            } catch (_) {}
                        }
                    } catch (toolErr: any) {
                        console.error('[CHAT] Tool MCP error:', tc.name, toolErr.message);
                        resultText = `Error: ${toolErr.message}`;
                        MCPUtils.logToolCall(ctx, tc.name, tc.arguments, false, Date.now() - toolStart, 0, toolErr.message);
                    }
                    return { id: tc.id, content: resultText };
                })
            );

            for (const r of toolResults) {
                history.push({ type: 'tool_result', toolCallId: r.id, content: r.content });
            }
        }

        MCPUtils.finalizeChatContext(ctx);
        sendResponse({ ok: true, response: 'The assistant reached the maximum number of steps without producing a final answer. Please rephrase your question or try again.' });

    } catch (err: any) {
        console.error('[CHAT] Error:', err.message);
        sendResponse({ ok: false, response: `Error del asistente: ${err.message}` });
    } finally {
        try { await mcpClient.close(); } catch (_) {}
    }
});

/**
 * @openapi
 * /ia/chat/config:
 *   get:
 *     description: Returns the availability status of the AI chat assistant. Requires authentication.
 *     responses:
 *       200:
 *         description: Returns object with available boolean indicating if the AI chat is enabled.
 *       401:
 *         description: Unauthorized - authentication required.
 *     tags:
 *       - MCP Routes
 */
McpRouter.get('/chat/config', authGuard, (_req: Request, res: Response) => {
    const { AVAILABLE } = MCPUtils.getAnthropicConfig();
    res.json({ available: AVAILABLE });
});

export default McpRouter;
