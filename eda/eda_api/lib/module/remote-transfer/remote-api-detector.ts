/**
 * Fallback discovery of a remote Edalitics API base URL.
 *
 * Edalitics instances are not always deployed with the API under `/edapi`
 * (e.g. https://edalitics.com/demo uses `/demoapi`). The frontend bundle always
 * embeds that path (URL_SERVICES), so we download the destination app, crawl its
 * JavaScript bundles and probe every string literal that looks like the API base.
 *
 * Probes are credential-less (an empty login request): user credentials are only
 * sent once a candidate has been confirmed as an Edalitics API.
 */

/** App locales: the root index.html only redirects (by JS) to /<locale>/, where the bundles live. */
const APP_LOCALES = ['es', 'en', 'ca', 'fr', 'pl', 'de', 'pt', 'it'];

const FETCH_TIMEOUT_MS = 15000;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_JS_FILES = 150;
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;
const MAX_PROBES = 15;
const FETCH_CONCURRENCY = 8;

/** String literals that may hold URL_SERVICES: a relative path or an absolute URL containing "api". */
const API_LITERAL_REGEX = /["'`](\/[A-Za-z0-9_\-]*api[A-Za-z0-9_\-]*(?:\/[A-Za-z0-9_\-]+)?|https?:\/\/[^"'`\s<>]*api[^"'`\s<>]*)["'`]/gi;

/** Relative ES module imports between bundles: from"./chunk-X.js", import("./page-Y.js") */
const JS_IMPORT_REGEX = /["'`](\.{1,2}\/[A-Za-z0-9_.\-\/]+\.js)["'`]/g;

const SCRIPT_SRC_REGEX = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+\.js)(?:\?[^"']*)?["']/gi;
const BASE_HREF_REGEX = /<base\b[^>]*\bhref\s*=\s*["']([^"']*)["']/i;

interface ProbeFn {
    (apiUrl: string): Promise<boolean>;
}

export class RemoteApiDetector {

    /**
     * Returns the API base URL of the Edalitics app served at `appUrl`, or null when it cannot be found.
     * @param appUrl normalized app URL typed by the user (no hash, no trailing slash)
     * @param probe resolves true when the given API base answers like an Edalitics API
     */
    static async detect(appUrl: string, probe: ProbeFn): Promise<string | null> {
        const app = new URL(appUrl);
        const scripts = await RemoteApiDetector.findAppScripts(appUrl);
        if (!scripts.length) return null;

        const probed = new Set<string>();
        const queued = new Set<string>(scripts);
        const queue = [...scripts];
        let filesRead = 0;
        let bytesRead = 0;

        while (queue.length && filesRead < MAX_JS_FILES && bytesRead < MAX_TOTAL_BYTES) {
            const batch = queue.splice(0, FETCH_CONCURRENCY);
            const contents = await Promise.all(batch.map(url => RemoteApiDetector.fetchText(url)));

            for (let i = 0; i < batch.length; i++) {
                const code = contents[i];
                if (!code) continue;
                filesRead++;
                bytesRead += code.length;

                for (const candidate of RemoteApiDetector.extractApiCandidates(code, app)) {
                    if (probed.has(candidate) || probed.size >= MAX_PROBES) continue;
                    probed.add(candidate);
                    if (await probe(candidate)) return candidate;
                }

                for (const match of code.matchAll(JS_IMPORT_REGEX)) {
                    const next = RemoteApiDetector.resolveSameHost(match[1], batch[i], app);
                    if (next && !queued.has(next)) {
                        queued.add(next);
                        queue.push(next);
                    }
                }
            }
            if (probed.size >= MAX_PROBES) break;
        }
        return null;
    }

    /**
     * Downloads the app page and returns its script URLs (main bundle first).
     * The root index.html of a localized build has no bundles, only a JS redirect to /<locale>/,
     * so each locale folder is tried when the page itself has no main bundle.
     */
    private static async findAppScripts(appUrl: string): Promise<string[]> {
        const app = new URL(appUrl);
        const pages = [`${appUrl}/`, ...APP_LOCALES.map(locale => `${appUrl}/${locale}/`)];

        for (const pageUrl of pages) {
            const html = await RemoteApiDetector.fetchText(pageUrl);
            if (!html) continue;

            const baseHref = html.match(BASE_HREF_REGEX)?.[1];
            const baseUrl = baseHref ? new URL(baseHref, pageUrl).toString() : pageUrl;

            const scripts = [...html.matchAll(SCRIPT_SRC_REGEX)]
                .map(match => RemoteApiDetector.resolveSameHost(match[1], baseUrl, app))
                .filter(Boolean);

            if (scripts.some(src => /\/main[.\-][^\/]*\.js$/i.test(src))) {
                // Main bundle first: URL_SERVICES lives in it or in one of its direct chunks
                return scripts.sort((a, b) => Number(/\/main[.\-]/i.test(b)) - Number(/\/main[.\-]/i.test(a)));
            }
        }
        return [];
    }

    /**
     * Turns the "api" string literals of a bundle into absolute API base URLs.
     * Absolute URLs are only kept when they belong to the same domain as the app,
     * so third party endpoints (e.g. googleapis.com) are never contacted.
     */
    private static extractApiCandidates(code: string, app: URL): string[] {
        const result: string[] = [];
        for (const match of code.matchAll(API_LITERAL_REGEX)) {
            const literal = match[1];
            try {
                const url = new URL(literal, app.origin);
                if (!['http:', 'https:'].includes(url.protocol)) continue;
                if (!RemoteApiDetector.isSameSite(url.hostname, app.hostname)) continue;
                if (/\.[a-z0-9]{2,5}$/i.test(url.pathname)) continue; // assets, not an API base
                const base = `${url.origin}${url.pathname}`.replace(/\/+$/, '');
                if (!result.includes(base)) result.push(base);
            } catch {
                // Not a valid URL: ignore
            }
        }
        return result;
    }

    /** Resolves a script reference and keeps it only when it is served by the destination host. */
    private static resolveSameHost(ref: string, baseUrl: string, app: URL): string | null {
        try {
            const url = new URL(ref, baseUrl);
            if (url.host !== app.host) return null;
            url.search = '';
            url.hash = '';
            return url.toString();
        } catch {
            return null;
        }
    }

    /** True when both hostnames share the same registrable domain (last two labels). */
    private static isSameSite(hostA: string, hostB: string): boolean {
        if (hostA === hostB) return true;
        const site = (host: string) => host.split('.').slice(-2).join('.');
        return site(hostA) === site(hostB);
    }

    /** GETs a text resource; returns null on any error, non 2xx status or oversized body. */
    private static async fetchText(url: string): Promise<string | null> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        try {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) return null;
            const length = Number(response.headers.get('content-length') || 0);
            if (length > MAX_FILE_BYTES) return null;
            const text = await response.text();
            return text.length > MAX_FILE_BYTES ? null : text;
        } catch {
            return null;
        } finally {
            clearTimeout(timer);
        }
    }
}
