import { NextFunction, Request, Response } from "express";
import { HttpException } from "../global/model/index";
import AIUsage from "./model/ai-usage.model" // A utilizar proximamente
import { PromptService } from "../../services/prompt/prompt-assistant.service";
import { AIProviderFactory } from "../../services/prompt/providers/ai-provider.factory";
import { NormalizedMessage } from "../../services/prompt/providers/ai-provider.interface";
import { generateDashboard } from "./ai-generate-dashboard.service";
import { validateAiConfig } from "./ai-config.validator";
import { insertServerLog } from "../../services/server-log/server-log.service";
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
            const currentConfig = getAiConfig();
            const validation = validateAiConfig(req.body, currentConfig);
            if (!validation.valid) {
                return next(new HttpException(400, `Invalid AI configuration: ${validation.errors.join('; ')}`));
            }
            const sent = validation.values;
            // Omitted fields keep the stored value (e.g. secrets the UI does not send back)
            const pick = (field: string, fallback: any) => sent[field] !== undefined ? sent[field] : (currentConfig[field] ?? fallback);

            const newConfig = {
                PROVIDER: pick('PROVIDER', ''),
                BASE_URL: pick('BASE_URL', ''),
                API_KEY: pick('API_KEY', ''),
                AWS_ACCESS_KEY: pick('AWS_ACCESS_KEY', ''),
                AWS_SECRET_KEY: pick('AWS_SECRET_KEY', ''),
                AWS_REGION: pick('AWS_REGION', ''),
                MODEL: pick('MODEL', ''),
                CONTEXT: pick('CONTEXT', ''),
                AVAILABLE: pick('AVAILABLE', false),
                STRICT_CHARTS: pick('STRICT_CHARTS', false),
                LIMIT: pick('LIMIT', 4000),
                MAX_LIMIT: currentConfig.MAX_LIMIT,
                MAX_TOKENS: pick('MAX_TOKENS', 1000),
                EDA_APP_URL: pick('EDA_APP_URL', ''),
                MCP_URL: pick('MCP_URL', ''),
                MCP_EMAIL: pick('MCP_EMAIL', ''),
                MCP_PASSWORD: pick('MCP_PASSWORD', ''),
            };

            // Never build JS source by string interpolation: JSON.stringify emits plain
            // literals only, so no value can break out of its string and inject code.
            const content = `module.exports = ${JSON.stringify(newConfig, null, 4)};\n`;
            const configPath = path.resolve(__dirname, '../../../config/ai.config.js');
            // Atomic write: a crash mid-write must not leave a truncated config that breaks require()
            const tmpPath = `${configPath}.${process.pid}.tmp`;
            await fs.promises.writeFile(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
            await fs.promises.rename(tmpPath, configPath);

            insertServerLog(req, 'info', 'AiConfigUpdated', req.user.name.toString(), `fields:${Object.keys(sent).join(',')}`);
            return res.status(200).json({ ok: true });
        } catch (err) {
            next(new HttpException(500, 'Error saving the AI configuration'));
        }
    }

}
