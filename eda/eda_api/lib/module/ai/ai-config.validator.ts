/**
 * Validation for the AI assistant configuration sent to POST /assistant/config.
 *
 * Only the fields present in the request body are validated: omitted (undefined/null)
 * fields keep the value already stored in config/ai.config.js.
 */

export const AI_PROVIDERS = ['openai', 'anthropic', 'bedrock', 'qwen'] as const;

const MAX_SHORT_STRING = 512;
const MAX_SECRET_LENGTH = 4096;
const MAX_URL_LENGTH = 2048;
const MAX_CONTEXT_LENGTH = 100000;
const MAX_LIMIT_VALUE = 1000000;
const MAX_TOKENS_VALUE = 1000000;

// Model ids: "gpt-4o", "claude-sonnet-5-5", "anthropic.claude-v2:1", "arn:aws:bedrock:.../model"
const MODEL_REGEX = /^[A-Za-z0-9._:\/@+-]{1,200}$/;
// AWS regions: "eu-west-1", "us-gov-west-1"
const AWS_REGION_REGEX = /^[a-z]{2}(-[a-z]+)+-\d{1,2}$/;
// Access key ids are uppercase alphanumeric (AKIA..., ASIA...)
const AWS_ACCESS_KEY_REGEX = /^[A-Z0-9]{16,128}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Any ASCII control character except tab, line feed and carriage return
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
// Secrets and single-line values must not contain any control character or line break
const SINGLE_LINE_FORBIDDEN_REGEX = /[\u0000-\u001F\u007F]/;

export interface AiConfigValidationResult {
    valid: boolean;
    errors: string[];
    /** Normalized values of the fields that were sent (trimmed strings, parsed numbers/booleans). */
    values: { [key: string]: any };
}

const isProvided = (value: any): boolean => value !== undefined && value !== null;

const isHttpUrl = (value: string): boolean => {
    try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
};

const toInteger = (value: any): number | null => {
    const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    return typeof parsed === 'number' && Number.isInteger(parsed) ? parsed : null;
};

/**
 * @param body          request body
 * @param currentConfig stored configuration, used to resolve the provider when the body omits it
 */
export function validateAiConfig(body: any, currentConfig: any = {}): AiConfigValidationResult {
    const errors: string[] = [];
    const values: { [key: string]: any } = {};

    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        return { valid: false, errors: ['Invalid request body'], values };
    }

    // Single-line string field. allowEmpty lets the admin clear optional values.
    const singleLine = (field: string, maxLength: number, opts: { allowEmpty: boolean, pattern?: RegExp, check?: (v: string) => boolean, trim?: boolean }) => {
        const raw = body[field];
        if (!isProvided(raw)) return;
        if (typeof raw !== 'string') { errors.push(`${field} must be a string`); return; }
        const value = opts.trim === false ? raw : raw.trim();
        if (value === '') {
            if (opts.allowEmpty) values[field] = '';
            else errors.push(`${field} is required`);
            return;
        }
        if (value.length > maxLength) { errors.push(`${field} is too long (max ${maxLength})`); return; }
        if (SINGLE_LINE_FORBIDDEN_REGEX.test(value)) { errors.push(`${field} contains invalid characters`); return; }
        if (opts.pattern && !opts.pattern.test(value)) { errors.push(`${field} has an invalid format`); return; }
        if (opts.check && !opts.check(value)) { errors.push(`${field} has an invalid format`); return; }
        values[field] = value;
    };

    // PROVIDER: whitelist
    if (isProvided(body.PROVIDER)) {
        if (typeof body.PROVIDER !== 'string' || !(AI_PROVIDERS as readonly string[]).includes(body.PROVIDER.trim())) {
            errors.push(`PROVIDER must be one of: ${AI_PROVIDERS.join(', ')}`);
        } else {
            values.PROVIDER = body.PROVIDER.trim();
        }
    }

    // Provider-specific fields are hidden in the UI for other providers but still sent back,
    // possibly with old placeholder values: their format is only enforced when they are used.
    const effectiveProvider = values.PROVIDER ?? currentConfig?.PROVIDER;
    const isBedrock = effectiveProvider === 'bedrock';
    const isQwen = effectiveProvider === 'qwen';

    singleLine('MODEL', 200, { allowEmpty: false, pattern: MODEL_REGEX });
    singleLine('AWS_REGION', 64, { allowEmpty: true, pattern: isBedrock ? AWS_REGION_REGEX : undefined });
    singleLine('AWS_ACCESS_KEY', 128, { allowEmpty: true, pattern: isBedrock ? AWS_ACCESS_KEY_REGEX : undefined });
    // Secrets are not trimmed: they are stored exactly as typed
    singleLine('API_KEY', MAX_SECRET_LENGTH, { allowEmpty: true, trim: false });
    singleLine('AWS_SECRET_KEY', MAX_SECRET_LENGTH, { allowEmpty: true, trim: false });
    singleLine('MCP_PASSWORD', MAX_SHORT_STRING, { allowEmpty: true, trim: false });
    singleLine('MCP_EMAIL', MAX_SHORT_STRING, { allowEmpty: true, pattern: EMAIL_REGEX });
    singleLine('BASE_URL', MAX_URL_LENGTH, { allowEmpty: true, check: isQwen ? isHttpUrl : undefined });
    singleLine('EDA_APP_URL', MAX_URL_LENGTH, { allowEmpty: true, check: isHttpUrl });
    singleLine('MCP_URL', MAX_URL_LENGTH, { allowEmpty: true, check: isHttpUrl });

    // CONTEXT: free multi-line text (system prompt); only control characters are rejected
    if (isProvided(body.CONTEXT)) {
        if (typeof body.CONTEXT !== 'string') errors.push('CONTEXT must be a string');
        else if (body.CONTEXT.length > MAX_CONTEXT_LENGTH) errors.push(`CONTEXT is too long (max ${MAX_CONTEXT_LENGTH})`);
        else if (CONTROL_CHARS_REGEX.test(body.CONTEXT)) errors.push('CONTEXT contains invalid characters');
        else values.CONTEXT = body.CONTEXT;
    }

    // AVAILABLE: strict boolean
    if (isProvided(body.AVAILABLE)) {
        if (typeof body.AVAILABLE !== 'boolean') errors.push('AVAILABLE must be a boolean');
        else values.AVAILABLE = body.AVAILABLE;
    }

    // STRICT_CHARTS: strict boolean
    if (isProvided(body.STRICT_CHARTS)) {
        if (typeof body.STRICT_CHARTS !== 'boolean') errors.push('STRICT_CHARTS must be a boolean');
        else values.STRICT_CHARTS = body.STRICT_CHARTS;
    }

    // Integer ranges
    const integerField = (field: string, min: number, max: number) => {
        if (!isProvided(body[field])) return;
        const value = toInteger(body[field]);
        if (value === null || value < min || value > max) errors.push(`${field} must be an integer between ${min} and ${max}`);
        else values[field] = value;
    };
    integerField('LIMIT', 1, MAX_LIMIT_VALUE);
    integerField('MAX_TOKENS', 1, MAX_TOKENS_VALUE);

    return { valid: errors.length === 0, errors, values };
}
