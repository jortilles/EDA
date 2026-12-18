import { SnowflakeConnection } from './db-systems/snowflake-connection';
import { BigQueryConnection } from './db-systems/bigquery-connection';
import { OracleConnection } from './db-systems/oracle-connection';
import { VerticaConnection } from './db-systems/vertica-connection';
import { MysqlConnection } from './db-systems/mysql-connection';
import { PgConnection } from './db-systems/pg-connection';
import { AbstractConnection } from './abstract-connection';
import { EnCrypterService } from '../encrypter/encrypter.service';
import { SQLserverConnection } from './db-systems/slqserver-connection';
import { JSONWebServiceConnection } from './db-systems/json-webservice-connection';
import { MongoDBConnection } from './db-systems/mongodb-connection';
import { ClickHouseConnection } from './db-systems/clickhouse-connection';
import { DuckDBConnection } from './db-systems/duckdb-connection';
import { PluginRegistry } from '../../plugins';
import DataSource from '../../module/datasource/model/datasource.model';

export const
    MS_CONNECTION = 'mssql',
    MY_CONNECTION = 'mysql',
    PG_CONNECTION = 'postgres',
    VE_CONNECTION = 'vertica',
    SQLS_CONNECTION = 'sqlserver',
    ORACLE_CONNECTION = 'oracle',
    BIGQUERY_CONNECTION = 'bigquery',
    SNOWFLAKE_CONNECTION = 'snowflake',
    WEB_SERVICE = 'jsonwebservice',
    MONGODB_CONNECTION = 'mongodb',
    CLICKHOUSE_CONNECTION = 'clickhouse',
    DUCKDB_CONNECTION = 'duckdb'



export class ManagerConnectionService {

    /** Session settings that would weaken the datasource security if a client could change them */
    private static readonly FORBIDDEN_SESSION_SETTINGS = [
        'default_transaction_read_only', 'transaction_read_only', 'session_authorization', 'role',
        'search_path', 'row_security', 'session_replication_role', 'default_transaction_isolation'
    ];

    /**
     * Builds the PostgreSQL "options" string (-c key=value) from the connection properties sent by
     * the client (cnproperties URL param). Keys and values are validated so they cannot inject other
     * options, and settings that would weaken security are rejected.
     */
    static buildPgSessionOptions(properties: any): string {
        if (typeof properties !== 'object' || Array.isArray(properties)) {
            throw new Error('Invalid connection properties');
        }
        let options = '';
        for (const prop of Object.keys(properties)) {
            const value = String(properties[prop]);
            const validKey = /^[A-Za-z_][A-Za-z0-9_.]{0,62}$/.test(prop);
            const validValue = /^[A-Za-z0-9_.:@\/-]{0,256}$/.test(value);
            if (!validKey || !validValue || ManagerConnectionService.FORBIDDEN_SESSION_SETTINGS.includes(prop.toLowerCase())) {
                throw new Error(`Connection property not allowed: ${prop}`);
            }
            options += ` -c ${prop}=${value}`;
        }
        return options;
    }

    static async getConnection(id: string, properties?: any): Promise<AbstractConnection> {
        const datasource = await this.getDataSource(id);
        const config = datasource.ds.connection;
        config.password = EnCrypterService.decode(config.password || ' ');

        // Esto sirve solo para postgres y se pasa con la sintaxis de prostgres. 
        // Si se quisiera implementar para otras bbdd habría que hacerlo.
        if (properties) {
            config.options = ManagerConnectionService.buildPgSessionOptions(properties);
        }

        switch (config.type) {
            case MS_CONNECTION:
            // return new MsConnection(config, secondary);
            case MY_CONNECTION:
                return new MysqlConnection(config);
            case PG_CONNECTION:
                return new PgConnection(config);
            case VE_CONNECTION:
                return new VerticaConnection(config);
            case SQLS_CONNECTION:
                return new SQLserverConnection(config);
            case ORACLE_CONNECTION:
                return new OracleConnection(config);
            case BIGQUERY_CONNECTION:
                return new BigQueryConnection(config);
            case SNOWFLAKE_CONNECTION:
                return new SnowflakeConnection(config);
            case WEB_SERVICE:
                return new JSONWebServiceConnection(config);
            case MONGODB_CONNECTION:
                return new MongoDBConnection(config);
            case CLICKHOUSE_CONNECTION:
                return new ClickHouseConnection(config);
            case DUCKDB_CONNECTION:
                return new DuckDBConnection(config);
            default:
                return PluginRegistry.getConnection(config.type, config);
        }
    }

    static async testConnection(config: any): Promise<AbstractConnection> {
        switch (config.type) {
            case MS_CONNECTION:
            //return new MsConnection(config, secondary);
            case MY_CONNECTION:
                return new MysqlConnection(config);
            case PG_CONNECTION:
                return new PgConnection(config);
            case VE_CONNECTION:
                return new VerticaConnection(config);
            case SQLS_CONNECTION:
                return new SQLserverConnection(config);
            case ORACLE_CONNECTION:
                return new OracleConnection(config);
            case BIGQUERY_CONNECTION:
                return new BigQueryConnection(config);
            case SNOWFLAKE_CONNECTION:
                return new SnowflakeConnection(config);
            case WEB_SERVICE:
                return new JSONWebServiceConnection(config);
            case MONGODB_CONNECTION:
                return new MongoDBConnection(config);
            case CLICKHOUSE_CONNECTION:
                return new ClickHouseConnection(config);
            case DUCKDB_CONNECTION:
                return new DuckDBConnection(config);
            default:
                return PluginRegistry.getConnection(config.type, config);
        }
    }

    private static async switchConnection(type: string) {

    }

    private static async getDataSource(id: string): Promise<any> {
try {
  const datasource = await DataSource.findOne({ _id: id });

  if (!datasource) {
    throw new Error(`Datasource not found with id ${id}`);
  }

  return datasource;

} catch (err) {
  throw err;
}

    }
}

export default ManagerConnectionService;
