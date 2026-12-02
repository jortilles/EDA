import { ManagerConnectionService } from '../../services/connection/manager-connection.service';
import { PhysicalChecks, quoteIdentifier } from './mondrian-translator.service';

export interface MondrianValidationResult {
    /** Physical tables referenced by the schema that do not exist in the database. */
    missingTables: string[];
    /** Physical columns ("table.column") referenced by the schema that do not exist in the database. */
    missingColumns: string[];
}

/**
 * Checks against the database that every physical table and column referenced by a Mondrian schema exists,
 * so that the import can be rejected before building a broken data model.
 *
 *  - Table:  SELECT 1 FROM <table> WHERE 1=2
 *  - Column: SELECT <column> FROM <table> WHERE 1=2
 *
 * "WHERE 1=2" makes the database parse and resolve the identifiers without reading any row.
 * The columns of a table are first checked with a single query; only when it fails is each column
 * checked on its own, to find out which ones are missing.
 */
export class MondrianValidatorService {

    static async validate(connection: any, checks: PhysicalChecks): Promise<MondrianValidationResult> {
        const runner = new ProbeRunner(connection);
        try {
            const from = (table: string) => runner.qualifiedTable(table);

            // 1. Tables
            const existingTables = new Set<string>();
            const missingTables: string[] = [];
            for (const table of checks.tables) {
                if (await runner.probe(`SELECT 1 FROM ${from(table)} WHERE 1=2`)) existingTables.add(table);
                else missingTables.push(table);
            }

            // 2. Columns of the existing tables
            const columnsByTable = new Map<string, Set<string>>();
            checks.columns.forEach(check => check.tables
                .filter(t => existingTables.has(t))
                .forEach(t => {
                    if (!columnsByTable.has(t)) columnsByTable.set(t, new Set());
                    columnsByTable.get(t).add(check.column);
                }));

            const existingColumns = new Set<string>();
            const columnKey = (table: string, column: string) => `${table}\u0000${column}`;
            for (const [table, columnSet] of columnsByTable) {
                const columns = Array.from(columnSet);
                const select = (cols: string[]) =>
                    `SELECT ${cols.map(c => runner.quote(c)).join(', ')} FROM ${from(table)} WHERE 1=2`;

                if (await runner.probe(select(columns))) {
                    columns.forEach(c => existingColumns.add(columnKey(table, c)));
                    continue;
                }
                for (const column of columns) {
                    if (await runner.probe(select([column]))) existingColumns.add(columnKey(table, column));
                }
            }

            // 3. A column is missing when none of its (existing) candidate tables has it.
            //    Columns of missing tables are not reported: the table is already reported.
            const missingColumns = new Set<string>();
            checks.columns.forEach(check => {
                const candidates = check.tables.filter(t => existingTables.has(t));
                if (!candidates.length) return;
                if (!candidates.some(t => existingColumns.has(columnKey(t, check.column)))) {
                    missingColumns.add(candidates.length === 1
                        ? `${candidates[0]}.${check.column}`
                        : `(${candidates.join(' | ')}).${check.column}`);
                }
            });

            return { missingTables, missingColumns: Array.from(missingColumns) };
        } finally {
            await runner.close();
        }
    }
}

/**
 * Runs the probe queries through the EDA connector of the connection type.
 * Connectors manage their clients differently:
 *  - postgres: execQuery() connects and ends the client, and a pg client cannot be reused -> new client per query
 *  - mysql, sqlserver, vertica: execQuery() uses an already open client -> one client for all queries, closed at the end
 *  - oracle, snowflake, clickhouse: execQuery() opens and closes its own client -> nothing to do
 */
class ProbeRunner {
    private static readonly FRESH_CLIENT = ['postgres'];
    private static readonly SHARED_CLIENT = ['mysql', 'sqlserver', 'vertica'];

    private connector: any;
    private readonly type: string;

    constructor(private connection: any) {
        this.type = connection.type;
    }

    quote(identifier: string): string {
        return quoteIdentifier(this.type, identifier);
    }

    /** Table qualified with the connection schema (MySQL uses the database as namespace). */
    qualifiedTable(table: string): string {
        const schema = this.connection.schema;
        return schema && this.type !== 'mysql' ? `${this.quote(schema)}.${this.quote(table)}` : this.quote(table);
    }

    /** True when the query runs without error. */
    async probe(sql: string): Promise<boolean> {
        try {
            const connector = await this.getConnector();
            await connector.execQuery(sql);
            return true;
        } catch (err) {
            console.log(`Mondrian import check failed: ${sql} -> ${err?.message || err}`);
            return false;
        }
    }

    private async getConnector(): Promise<any> {
        if (!this.connector) {
            this.connector = await ManagerConnectionService.testConnection(this.connection);
        }
        if (ProbeRunner.FRESH_CLIENT.includes(this.type) ||
            (ProbeRunner.SHARED_CLIENT.includes(this.type) && !this.connector.client)) {
            this.connector.client = await this.connector.getclient();
        }
        return this.connector;
    }

    async close(): Promise<void> {
        const client = this.connector?.client;
        if (!client || !ProbeRunner.SHARED_CLIENT.includes(this.type)) return;
        try {
            if (this.type === 'mysql') {
                // A pooled connection belongs to the shared pool manager: leave it open
                if (!this.connection.poolLimit) await client.end();
            } else if (this.type === 'sqlserver') {
                await client.close();
            } else if (this.type === 'vertica') {
                client.disconnect();
            }
        } catch (err) {
            console.log(err);
        }
    }
}
