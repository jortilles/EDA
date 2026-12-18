/**
 * Guards the SQL text that arrives from the client (computed columns, computed filters and free SQL
 * queries) so it can never carry DDL, data-modifying statements (INSERT, UPDATE, DELETE, MERGE,
 * REPLACE, COPY) or procedure calls (CALL, EXEC, EXECUTE): data can only be read, never changed.
 */
export class SqlGuardUtil {

    private static readonly DDL_KEYWORDS = [
        'CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'RENAME', 'COMMENT',
        'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'COPY',
        'CALL', 'EXEC', 'EXECUTE'
    ];

    // REPLACE is also the string function REPLACE(text, from, to) in every dialect,
    // so it is only rejected as a statement (MySQL "REPLACE INTO"), i.e. when not followed by "(".
    private static readonly DDL_REGEX = new RegExp(`\\b(${SqlGuardUtil.DDL_KEYWORDS.join('|')})\\b|\\b(REPLACE)\\b(?!\\s*\\()`, 'i');

    /**
     * Removes string literals, quoted identifiers and comments, so keywords inside them
     * (e.g. a value 'drop' or a column "create_date") are not taken as statements.
     * Dialects disagree on backslash escapes (MySQL) and dollar quotes (PostgreSQL), so the caller
     * scans every variant: a keyword hidden under one reading is visible under another.
     * MySQL executable comments (/*! ... *\/) are kept, since MySQL runs their content.
     */
    private static stripLiteralsAndComments(sql: string, backslashEscapes: boolean, dollarQuotes: boolean): string {
        let text = sql;
        if (dollarQuotes) text = text.replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, ' ');
        text = backslashEscapes
            ? text.replace(/'(?:[^'\\]|\\[\s\S]|'')*'/g, ' ')
            : text.replace(/'(?:[^']|'')*'/g, ' ');
        return text
            .replace(/"(?:[^"]|"")*"/g, ' ')         // "quoted identifiers"
            .replace(/\/\*(?!!)[\s\S]*?\*\//g, ' ') // /* block comments */, not /*! ... */
            .replace(/--[^\n]*/g, ' ');              // -- line comments
    }

    /** Returns the DDL keyword found in the SQL, or null when there is none */
    public static findDdl(sql: any): string | null {
        if (typeof sql !== 'string' || !sql) return null;
        for (const backslashEscapes of [false, true]) {
            for (const dollarQuotes of [false, true]) {
                const match = SqlGuardUtil.stripLiteralsAndComments(sql, backslashEscapes, dollarQuotes).match(SqlGuardUtil.DDL_REGEX);
                if (match) return (match[1] || match[2]).toUpperCase();
            }
        }
        return null;
    }

    /**
     * Looks for DDL in every "SQLexpression" of a query body (free SQL, fields, filters, having filters...)
     * @returns the DDL keyword found, or null when the query is clean
     */
    public static findDdlInQuery(query: any): string | null {
        const pending: any[] = [query];
        const visited = new Set<any>();
        while (pending.length > 0) {
            const node = pending.pop();
            if (!node || typeof node !== 'object' || visited.has(node)) continue;
            visited.add(node);
            for (const key of Object.keys(node)) {
                const value = node[key];
                if (key === 'SQLexpression') {
                    const ddl = SqlGuardUtil.findDdl(value);
                    if (ddl) return ddl;
                } else if (value && typeof value === 'object') {
                    pending.push(value);
                }
            }
        }
        return null;
    }
}
