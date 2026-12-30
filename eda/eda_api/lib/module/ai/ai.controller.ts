import { NextFunction, Request, Response } from "express";
import { HttpException } from "../global/model/index";
import AIUsage from "./model/ai-usage.model" // A utilizar proximamente
import { PromptService } from "../../services/prompt/prompt-assistant.service";
import { AIProviderFactory } from "../../services/prompt/providers/ai-provider.factory";
import { NormalizedMessage } from "../../services/prompt/providers/ai-provider.interface";
import { generateDashboard } from "./ai-generate-dashboard.service";
import * as fs from 'fs';
import * as path from 'path';


const getAiConfig = () => {
    const configPath = path.resolve(__dirname, '../../../config/ai.config.js');
    delete require.cache[require.resolve(configPath)];
    return require(configPath);
};

export class AiController {

    static async aIresponse(req: Request, res: Response, next: NextFunction) {
        try {
            const { input } = req.body;
            const config = getAiConfig();

            const provider = AIProviderFactory.create(config);
            const messages: NormalizedMessage[] = [
                { role: 'system', content: config.CONTEXT },
                { role: 'user', content: input }
            ];

            const result = await provider.complete(messages, []);

            res.status(200).json({
                ok: true,
                text: result.text ?? ''
            });

        } catch (err) {
            console.log(err);
            next(new HttpException(400, 'some Error occurred loading the AI'));
        }
    }

    static async aIavailable(req: Request, res: Response, next: NextFunction) {

        try {
            const { AVAILABLE } = getAiConfig();
            const response = {
                available: AVAILABLE,
            }

            res.status(200).json({
                ok: true,
                response: response
            })

        } catch (err) {
            console.log(err);
            next(new HttpException(400, 'some Error occurred with the AI availability'))
        }

    }

    static async aIprompt(req: Request, res: Response, next: NextFunction) {

        try {

            const { text, history, data, schema, parameters } = req.body;
            const userId = (req as any).user?._id;

            // Verificar límite diario de consultas por usuario
            const startOfDay = new Date();
            startOfDay.setHours(0, 0, 0, 0);
            const endOfDay = new Date();
            endOfDay.setHours(23, 59, 59, 999);

            const { MODEL, LIMIT, MAX_LIMIT } = getAiConfig();

            // Verificar límite global del sistema (acumulado total, sin importar el día)
            const totalCount = await AIUsage.countDocuments({});
            if (totalCount >= MAX_LIMIT) {
                return res.status(429).json({
                    ok: false,
                    response: `El sistema ha alcanzado el límite máximo de consultas disponibles.`
                });
            }

            const todayCount = await AIUsage.countDocuments({
                user: userId,
                createdAt: { $gte: startOfDay, $lte: endOfDay }
            });

            if (todayCount >= LIMIT) {
                return res.status(429).json({
                    ok: false,
                    response: `Has alcanzado el límite diario de ${LIMIT} consultas al asistente. Inténtalo de nuevo mañana.`
                });
            }

            // console.log('<====================> INICIAMOS <====================>')

            const response = await PromptService.processPrompt({
                text,
                history,
                data,
                schema,
                parameters
            });

            // Registrar la consulta para el control de uso
            await AIUsage.create({
                user: userId,
                prompt: text,
                modelUsed: MODEL,
            });

            res.status(200).json({
                ok: true,
                response
            })

        } catch (err) {
            console.log(err);
            next(new HttpException(400, 'some Error occurred loading the AI'))
        }

    }

    static async aiSuggestions(req: Request, res: Response, next: NextFunction) {
        try {
            const { schema } = req.body;
            const suggestions = await PromptService.generateSuggestions(schema ?? []);
            res.status(200).json({ ok: true, suggestions });
        } catch (err) {
            console.log(err);
            next(new HttpException(400, 'Error generating suggestions'));
        }
    }

    static async aIgetConfig(_req: Request, res: Response, next: NextFunction) {
        try {
            const config = getAiConfig();
            return res.status(200).json({
                ok: true,
                config: {
                    PROVIDER: config.PROVIDER,
                    API_KEY: config.API_KEY,
                    AWS_ACCESS_KEY: config.AWS_ACCESS_KEY,
                    AWS_SECRET_KEY: config.AWS_SECRET_KEY,
                    AWS_REGION: config.AWS_REGION,
                    MODEL: config.MODEL,
                    CONTEXT: config.CONTEXT,
                    AVAILABLE: config.AVAILABLE,
                    STRICT_CHARTS: config.STRICT_CHARTS,
                    LIMIT: config.LIMIT,
                    MAX_TOKENS: config.MAX_TOKENS,
                    MCP_EMAIL: config.MCP_EMAIL,
                    MCP_PASSWORD: config.MCP_PASSWORD,
                    EDA_APP_URL: config.EDA_APP_URL,
                    MCP_URL: config.MCP_URL,
                }
            });
        } catch (err) {
            next(new HttpException(400, 'Error loading the AI configuration'));
        }
    }

    static async aiGenerateDashboard(req: Request, res: Response, next: NextFunction) {
        try {
            const config = getAiConfig();
            if (!config.AVAILABLE) return next(new HttpException(503, 'El servicio de IA no está disponible'));
            await generateDashboard(req, res, next, config);
        } catch (err) {
            console.error('[AI Dashboard] Error:', err);
            next(new HttpException(500, 'Error generando el dashboard con IA'));
        }
    }

    static async aIsaveConfig(req: Request, res: Response, next: NextFunction) {
        try {
            const { PROVIDER, BASE_URL, API_KEY, AWS_ACCESS_KEY, AWS_SECRET_KEY, AWS_REGION, MODEL, CONTEXT, AVAILABLE, STRICT_CHARTS, LIMIT, MAX_TOKENS, EDA_APP_URL, MCP_URL, MCP_EMAIL, MCP_PASSWORD } = req.body;
            const configPath = path.resolve(__dirname, '../../../config/ai.config.js');
            const currentConfig = getAiConfig();
            const finalApiKey = (API_KEY !== undefined && API_KEY !== null) ? API_KEY : currentConfig.API_KEY;
            const finalProvider = PROVIDER ?? currentConfig.PROVIDER;
            const finalBaseUrl = BASE_URL ?? currentConfig.BASE_URL ?? '';
            const finalAwsAccessKey = AWS_ACCESS_KEY ?? currentConfig.AWS_ACCESS_KEY ?? '';
            const finalAwsSecretKey = (AWS_SECRET_KEY !== undefined && AWS_SECRET_KEY !== null) ? AWS_SECRET_KEY : currentConfig.AWS_SECRET_KEY ?? '';
            const finalAwsRegion = AWS_REGION ?? currentConfig.AWS_REGION ?? '';
            const finalModel = MODEL ?? currentConfig.MODEL ?? '';
            const finalAvailable = AVAILABLE ?? currentConfig.AVAILABLE ?? false;
            const finalStrictCharts = STRICT_CHARTS ?? currentConfig.STRICT_CHARTS ?? false;
            const finalLimit = LIMIT ?? currentConfig.LIMIT ?? 4000;
            const finalMaxTokens = MAX_TOKENS ?? currentConfig.MAX_TOKENS ?? 1000;
            const finalEdaAppUrl = EDA_APP_URL ?? currentConfig.EDA_APP_URL ?? '';
            const finalMcpUrl = MCP_URL ?? currentConfig.MCP_URL ?? '';
            const finalMcpEmail = MCP_EMAIL ?? currentConfig.MCP_EMAIL ?? '';
            const finalMcpPassword = MCP_PASSWORD ?? currentConfig.MCP_PASSWORD ?? '';
            const safeContext = (CONTEXT ?? currentConfig.CONTEXT ?? '').replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
            const content = `module.exports = { \n    PROVIDER: '${finalProvider}',\n    BASE_URL: '${finalBaseUrl}',\n    API_KEY: '${finalApiKey}',\n    AWS_ACCESS_KEY: '${finalAwsAccessKey}',\n    AWS_SECRET_KEY: '${finalAwsSecretKey}',\n    AWS_REGION: '${finalAwsRegion}',\n    MODEL: '${finalModel}',\n    CONTEXT: \`${safeContext}\`,\n    AVAILABLE: ${finalAvailable},\n    STRICT_CHARTS: ${finalStrictCharts},\n    LIMIT: ${finalLimit},\n    MAX_LIMIT: ${currentConfig.MAX_LIMIT},\n    MAX_TOKENS: ${finalMaxTokens},\n    EDA_APP_URL: '${finalEdaAppUrl}',\n    MCP_URL: '${finalMcpUrl}',\n    MCP_EMAIL: '${finalMcpEmail}',\n    MCP_PASSWORD: '${finalMcpPassword}',\n};\n`;
            fs.writeFile(configPath, content, 'utf8', (err) => {
                if (err) return next(new HttpException(500, 'Error saving the AI configuration'));
                return res.status(200).json({ ok: true });
            });
        } catch (err) {
            next(new HttpException(400, 'Error saving the AI configuration'));
        }
    }

}
