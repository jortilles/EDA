import * as _ from 'lodash';
import Group from '../../module/admin/groups/model/group.model';
const eda_api_config = require('../../../config/eda_api_config');
class TreeNode {
    public value: string;
    public child: Array<TreeNode>
    constructor(value) {
        this.value = value;
        this.child = [];
    }
}

export interface EdaQueryParams {
    tables: any[];
    columns: any[];
    fields?: any[];
    origin: string;
    dest: any[];
    joinTree: any[];
    grouping?: any[];
    filters?: any[];
    havingFilters?: any[];
    limit?: number;
    joinType?: string;
    valueListJoins?: any[];
    queryLimit?: any;
    schema?: string;
    database?: string;
    forSelector?: boolean;
}


export abstract class QueryBuilderService {
    public query: any;
    public dataModel: any;
    public tables: any[];
    public queryTODO: any;
    public user: string;
    public usercode: string;
    public groups: Array<string> = [];
    public permissions: any[];
    public roleNames: string[] = [];
    private _roleNamesPromise: Promise<void>;

    constructor(queryTODO: any, dataModel: any, user: any) {
        this.queryTODO = queryTODO;
        this.dataModel = dataModel;
        this.user = user._id;
        this.usercode = user.email;
        this.groups = user.role;
        this.tables = dataModel.ds.model.tables;

        if (user.role && user.role.length > 0) {
            this._roleNamesPromise = Group.find({ _id: { $in: user.role } })
                .then(groups => { this.roleNames = groups.map(g => g.name); })
                .catch(() => {});
        } else {
            this._roleNamesPromise = Promise.resolve();
        }

    }

    abstract getFilters(filters, type: string, pTable: string);
    abstract getJoins(joinTree: any[], dest: any[], tables: Array<any>, 
        joinType:string, valueListJoins:Array<any>, schema?: string, database?: string);
    abstract getSeparedColumns(origin: string, dest: string[]);
    abstract filterToString(filterObject: any);
    abstract havingToString(filterObject: any);
    abstract processFilter(filter: any, columnType: string);
    abstract processFilterEndRange(filter: any, columnType: string);
    abstract normalQuery(columns: string[], origin: string, dest: any[], joinTree: any[],
        grouping: any[], filters: any[], havingFilters: any[], tables: Array<any>, limit: number, 
        joinType: string,groupByEnabled:boolean, valueListJoins:any[], Schema?: string, database?: string, forSelector?: any, sortedFilters?: any[]  );
    abstract sqlQuery(query: string, filters: any[], filterMarks: string[]): string;
    abstract buildPermissionJoin(origin: string, join: string[], permissions: any[], schema?: string);
    abstract parseSchema(tables: string[], schema?: string, database?: string);

    abstract analizedQuery(params: EdaQueryParams): any[];

    abstract simpleQuery(columns: string[], origin: string, view:boolean);

    /** Hard cap applied to every "Mostrar campos de origen" query, regardless of dialect —
     *  this is a preview, not a full export, and an unbounded join (no WHERE, no limit) can
     *  otherwise return millions of rows and crash the API (OOM) or trip the proxy timeout. */
    protected static readonly SOURCE_FIELDS_ROW_LIMIT = 50000;

    /**
     * Builds a `SELECT * FROM ... [JOINS] [WHERE ...]` version of the query (no columns list,
     * grouping, having or order, but always capped at SOURCE_FIELDS_ROW_LIMIT rows) — used by
     * "Mostrar campos de origen". Not abstract so existing connection types keep compiling
     * without implementing it; only overridden where support has actually been added.
     */
    public sourceFieldsQuery(origin: string, dest: any[], joinTree: any[], filters: any[], tables: Array<any>,
        joinType: string, valueListJoins: any[], schema?: string, database?: string, sortedFilters?: any[]): string {
        throw new Error('"Mostrar campos de origen" no está soportado todavía para este tipo de conexión');
    }

    /**
     * ORDER BY for a calculated field must use its SQL expression, not its display_name alias -
     * ordering by the alias fails for computed columns, so every qb-system's ORDER BY building
     * routes computed fields through here instead of quoting display_name like regular columns.
     */
    protected getOrderExpression(field: any): string {
        if (!field.aggregation_type || field.aggregation_type === 'none') {
            return `(${field.SQLexpression})`;
        }
        return field.aggregation_type === 'count_distinct'
            ? `count(distinct ${field.SQLexpression})`
            : `${field.aggregation_type}(${field.SQLexpression})`;
    }



    public async builder() {

        await this._roleNamesPromise;

        let graph = this.buildGraph();
        /* Agafem els noms de les taules, origen i destí (és arbitrari), les columnes i el tipus d'agregació per construïr la consulta */
        let origin = this.queryTODO.rootTable || this.queryTODO.fields.find(x => x.order === 0).table_id;
        let view = this.tables.filter(table => table.table_name.trim() === origin.trim()).map(table => { return table.query ? true: false })[0];
        let dest = [];
        const valueListList = [];
        const modelPermissions = this.dataModel.ds.metadata.model_granted_roles;

        /** Check the permissions behaviour. If they are recursive get recursive permissions*/
        if (eda_api_config.custom_behaviour?.USE_RECURSIVE_PERMISSIONS ?? true) {
            this.permissions = this.getRecursivePermissions(modelPermissions, this.tables, origin, this.queryTODO);
        } else {
            this.permissions = this.getFlatPermissions(modelPermissions, this.queryTODO);
        }
        
        // SI USUARIO ES ADMIN VACIAR EL ARRAY PERMISSIONS
        
        if (this.groups.includes("135792467811111111111110")) {
            this.permissions = [];
        }

        /** A "" in a numeric "in" filter means null. IN doesn't match NULL in SQL,
         *  so split it into a separate is_null filter to avoid invalid SQL. */
        this.queryTODO.filters.forEach(e => {
            if (e.filter_column_type == 'numeric' &&
                e.filter_type == 'in' &&
                e.filter_elements[0].value1.includes('')) {
                let ee = JSON.parse(JSON.stringify(e));
                ee.filter_id = ee.filter_id.split('-')[0];
                ee.filter_type = 'is_null';
                e.filter_elements[0].value1 = e.filter_elements[0].value1.filter(obj => obj !== '');

                this.queryTODO.filters.push(ee);
                // Original filter is now useless if no values are left (in () is invalid)
                if (e.filter_elements[0].value1.length == 0) {
                    this.queryTODO.filters = this.queryTODO.filters.filter(obj => obj !== e);
                }
            }
        });

        /** joins per els value list */
        let valueListJoins = [];

        //console.log(this.queryTODO);

        if (!this.queryTODO.queryMode || this.queryTODO.queryMode == 'EDA') {
            /** Reviso si cap columna de la  consulta es un multivalueliest..... */
            this.queryTODO.fields.forEach( e=>{
                if( e.valueListSource ){
                    valueListList.push(JSON.parse(JSON.stringify(e)));
                        e.table_id =  e.valueListSource.target_table;
                        e.column_name = e.valueListSource.target_description_column;
                    if (!dest.includes( e.valueListSource.target_table) &&  e.valueListSource.target_table !== origin) {
                        dest.push( e.valueListSource.target_table);
                    }
                }
            })

            /** A selector must also return the internal code of each value-list column */
            if (this.queryTODO.forSelector === true) {
                this.addSelectorCodeFields(this.queryTODO.fields);
            }

            /** Reviso si cap FILTRE de la  consulta es un multivalueliest.....  */
            this.queryTODO.filters.forEach(e=>{
                if(e.valueListSource){
                    e.table_id = e.filter_table;
                    e.column_name = e.filter_column;
                    valueListList.push(JSON.parse(JSON.stringify(e)));
                    if (!dest.includes(e.valueListSource.target_table) &&  e.valueListSource.target_table !== origin) {
                        dest.push(e.valueListSource.target_table);
                    }
                }
            })

            /** revisió dels filtres per si hi ha un multivaluelist */
            if(valueListList.length > 0 && this.queryTODO.filters){
                this.queryTODO.filters.forEach(f=>{
                    valueListList.forEach(v=>{
                        if(f.filter_table == v.table_id && f.filter_column == v.column_name  ){
                            f.filter_table =  v.valueListSource.target_table;
                            f.filter_column =  v.valueListSource.target_description_column;
                        }
                    })
                })
            }

            /** Ajusto els joins per que siguin left join en cas els value list*/
            if(valueListList.length > 0){
                valueListList.forEach(v=>{
                    valueListJoins.push(v.valueListSource.target_table);
                    if(v.valueListSource.bridge_table && v.valueListSource.bridge_table != undefined && v.valueListSource.bridge_table.length >= 1){ // les taules pont també han de ser left joins
                        valueListJoins.push(v.valueListSource.bridge_table );
                    }
                });
            }
        }

        /** ..........................PER ELS VALUE LISTS................................ */
        
        // Checkeo del rango, si existe, agrega los cambios, en otro caso todo continua igual
        this.queryTODO = this.verifyRange(this.queryTODO);

        const filterTables = this.queryTODO.filters.map(filter => filter.filter_table);

        // Afegim a dest les taules dels filtres
        filterTables.forEach(table => {
            if (!dest.includes(table) && table !== origin) {
                dest.push(table);
            }
        });

        if (this.permissions.length > 0) {
            this.permissions.forEach(permission => {
                if (!dest.includes(permission.filter_table) && permission.filter_table !== origin) {
                    dest.push(permission.filter_table);
                }
            });
        }
        
        
        /** SEPAREM ENTRE AGGREGATION COLUMNS/GROUPING COLUMNS */
        let separedCols = this.getSeparedColumns(origin, dest);
        let columns = separedCols[0];
        let grouping = separedCols[1];

        /**
         * The advanced options allow sorting by columns that are not part of the query.
         * Those columns may belong to related tables, so their table has to be treated
         * like any other table needed by the query (join included): otherwise the
         * ORDER BY / GROUP BY would reference a table that is not in the FROM/JOIN.
         */
        const sortingColumns: any[] = this.queryTODO.resultSortingColumns ?? [];
        const sortingOnlyTables: string[] = [];
        sortingColumns.forEach(col => {
            if (col?.table_id && col.table_id !== origin && !dest.includes(col.table_id)) {
                dest.push(col.table_id);
                // The builders reference joined tables by their real name (the join key
                // may be "table.column.column" in tree mode).
                sortingOnlyTables.push(String(col.table_id).split('.')[0]);
            }
        });

        let joinTree = [];
        let tree = [];
        for (const query of this.queryTODO.fields) {
            if (query.joins && query.joins.length > 0) {
                for (let join of query.joins) {
                    tree.push(join);
                }
            }
        }

        /** Same for the joins of the columns used only for sorting (tree mode) */
        for (const sortCol of sortingColumns) {
            if (Array.isArray(sortCol?.joins) && sortCol.joins.length > 0) {
                for (const join of sortCol.joins) {
                    tree.push(join);
                }
            }
        }

        for (const filter of this.queryTODO.filters) {
            if (filter.joins && filter.joins.length > 0) {
                for (const join of filter.joins) {
                    tree.push(join);
                }
            }
        }
    

        if (!this.queryTODO.queryMode || this.queryTODO.queryMode == 'EDA') {
            // Las taules de les consultes van primer per potenciar relacions directes en consultes tipus EDA
            const vals = [...dest];
            const firs = [];
            vals.forEach(v => firs.push(  graph.filter( e => v == e.name )[0])   );
            firs.forEach(e => graph = graph.filter(f=> f.name != e.name)   );
            graph  = [...firs, ...graph];
            
            /** ARBRE DELS JOINS A FER */
            joinTree = this.dijkstraAlgorithm(graph, origin, dest.slice(0));
            // Busco relacions directes.
            if( ! this.validateJoinTree(  joinTree, dest ) ){
                let exito = false;
                let new_origin  = '';
                let new_dest  = [...dest];
                let new_joinTree:any;
                for (let d of  dest) {
                    new_origin = d;
                    new_dest =  [...dest].filter(e => e !== d);
                    new_dest.push(origin);
                    new_joinTree = this.dijkstraAlgorithm(graph, new_origin, new_dest.slice(0) );
                    if(  this.validateJoinTree(  new_joinTree, new_dest ) ){
                        exito = true;
                        break;
                    }
                }
                if(exito){
                    origin = new_origin;
                    dest = [...new_dest];
                    joinTree = new_joinTree;
                }
            }

            this.queryTODO.joined = false; /** consulta normal  */
            /**poso les taules de la consulta al principi del joinTree per potenciar relacions directes */
            const my_tables = [...dest ];
            const firsts = [];
            my_tables.forEach( e => firsts.push(  joinTree.filter( t => e == t.name )[0])  );
            firsts.forEach(e =>   joinTree = joinTree.filter(f=> f.name != e.name)  );
            joinTree  = [...firsts, ...joinTree];

        } else {
            valueListJoins = []; 
            
            const processFields = (fields) => {
                for (const field of fields) {
                    if (field.valueListSource) {
                        
                        field.valueListSource.source_column = field.column_name?field.column_name:field.filter_column;
                        // field.valueListSource.source_table = field.table_id?field.table_id.split('.')[0]:field.filter_table.split('.')[0];

                        const sourceTable = (field.table_id||field.filter_table)
                        // const sourceTable = table.substring(0, table.lastIndexOf('.'));
                        field.valueListSource.source_table = sourceTable;

                        field.table_id = field.valueListSource.target_table;
                        field.column_name = field.valueListSource.target_description_column;

                        if (field.autorelation) {
                            field.valueListSource.source_table = field.joins[field.joins.length-1][0]; //, join[0].substring(sourceLastDotInx + 1)];
                        }

                        
                        if (field.valueListSource.bridge_table?.length > 0) {
                            const j = {
                                source_column: field.valueListSource.source_bridge,
                                source_table: field.valueListSource.source_table,
                                target_id_column: field.valueListSource.source_bridge, //field.valueListSource.target_bridge,
                                target_table: field.valueListSource.bridge_table
                            };
                            valueListJoins.push(j);
                            field.valueListSource.source_column = field.valueListSource.target_bridge;
                            field.valueListSource.source_table = field.valueListSource.bridge_table;
                        }
                        valueListJoins.push(field.valueListSource);
                    }
                }
            };
            
            processFields(this.queryTODO.fields);
            processFields(this.queryTODO.filters);

            /** A selector must also return the internal code of each value-list column */
            if (this.queryTODO.forSelector === true) {
                this.addSelectorCodeFields(this.queryTODO.fields);
            }

            for (const value of valueListJoins) {
                const multiSourceJoin = `${value.source_table}.${value.source_column}`;
                const multiTargetJoin = `${value.target_table}.${value.target_id_column}`;

                let exists = false;
                for (const join of tree) {
                    const sourceJoin = join[0];
                    const targetJoin = join[1];

                    if (multiSourceJoin == sourceJoin && multiTargetJoin == targetJoin) {
                        exists = true;
                    }
                }

                if (!exists) {
                    tree.push([multiSourceJoin, multiTargetJoin]);
                }
            }
            valueListJoins = [...new Set(valueListJoins.map((value) => value.target_table))];

            tree = [...new Set(tree)];
            joinTree = tree;
            this.queryTODO.joined = true; /** consulta  en modo arbol.  */

            dest = valueListJoins;
            /** SEPAREM ENTRE AGGREGATION COLUMNS/GROUPING COLUMNS */
            separedCols = this.getSeparedColumns(origin, dest);
            columns = separedCols[0];
            grouping = separedCols[1];
        }


        //to WHERE CLAUSE
        const filters = this.queryTODO.filters.filter(f => {
            let column =  this.queryTODO.fields.find(c=> f.filter_table == c.table_id && f.filter_column == c.column_name );
            if(column){
                if(column.hasOwnProperty('aggregation_type')){
                    return column.aggregation_type==='none' || [ 'not_null' , 'not_null_nor_empty' , 'null_or_empty'].includes( f.filter_type) ?true:false || f.filterBeforeGrouping;
                }else{
                    return true;
                }
            }else{
                // A column that isn't among this query's own fields can never be an aggregate
                // condition, so it always belongs in WHERE, regardless of filterBeforeGrouping.
                return true;
            }
            });



            
        // para los filtros en los value list
        filters.forEach(f => {
            if (f.valueListSource) {
                        
                f.filter_table = f.valueListSource.target_table;
                f.filter_column = f.valueListSource.target_description_column;
            }
        });




        //TO HAVING CLAUSE 
        const havingFilters = this.queryTODO.filters.filter(f => {
            const column = this.queryTODO.fields.find(e => e.table_id === f.filter_table &&   f.filter_column === e.column_name);
            if(column){
            return (column.column_type=='numeric' && column.aggregation_type!=='none'?true:false) && !f.filterBeforeGrouping;
            }else{
                // Mirror image of the WHERE-clause rule above: such a column is never an
                // aggregate condition, so it never belongs in HAVING.
                return false;
            }
        }).filter(f=> ![ 'not_null' , 'not_null_nor_empty' , 'null_or_empty'].includes( f.filter_type));

        const tables = this.dataModel.ds.model.tables.map(table => ({ name: table.table_name, query: table.query }));
        const joinType = this.queryTODO.joinType;
        const queryLimit = this.queryTODO.queryLimit;
        const groupByEnabled = this.queryTODO.groupByEnabled !== undefined ? this.queryTODO.groupByEnabled : true;
        const schema = this.dataModel.ds.connection.schema || 'public'; 
        const database = this.dataModel.ds.connection.database; 
        const forSelector = this.queryTODO.forSelector;
        const fields = this.queryTODO.fields;
        const sortedFilters = this.queryTODO.sortedFilters;
        /**
         * Tables joined only because a column of them is used for sorting must not filter
         * the result, so they are joined with LEFT (the builders already do that for the
         * tables in this list: value-list joins).
         */
        const joinTables = [...new Set([...(valueListJoins || []), ...sortingOnlyTables])];

        if (this.queryTODO.simple) {
            this.query = this.simpleQuery(columns, origin, view);
            return this.query;
        } else if (this.queryTODO.analized) {
            return this.analizedQuery({
                tables, columns, fields, origin, dest, joinTree, grouping, filters, havingFilters,
                queryLimit, joinType, valueListJoins: joinTables, schema, database, forSelector
            })
        } else if (this.queryTODO.sourceFields) {
            this.query = this.sourceFieldsQuery(
                origin, dest, joinTree, filters, tables, joinType, joinTables, schema, database, sortedFilters
            );
            return this.query;
        } else {
            this.query = this.normalQuery(
                columns, origin, dest, joinTree, grouping,  filters, havingFilters, tables,
                queryLimit, joinType, groupByEnabled, joinTables, schema, database, forSelector, sortedFilters
            );
            return this.query;
        }
    }

    public verifyRange(queryTODO: any){

        queryTODO.fields.forEach( (fieldsColumn:any, j: number) => {
            
            if(fieldsColumn.ranges===undefined) {
                
                queryTODO.fields[j]=fieldsColumn;
            } else {

                if(fieldsColumn.ranges.length===0){
                    queryTODO.fields[j]=fieldsColumn;
                } else {

                    fieldsColumn.computed_column = 'computed';
                    fieldsColumn.column_type = 'text';
        
                    let identifiedColumn = `${fieldsColumn.table_id}.${fieldsColumn.column_name}`

                    if(fieldsColumn.joins.length !== 0) { /** Los campos tienen un identificador único con puntos si provienen de una tabla unida table.column.table.column.*/
                       let parts = identifiedColumn.split('.');  /** Nos quedamos con el primero y el último, que son los buenos.*/
                       let newColumn = parts[0] + '.' + parts[parts.length - 1];
                       identifiedColumn = newColumn;
                    }

                    let SQLexpression = "CASE\n";
                
                    // Primer caso: menor que el primer valor del rango.
                    SQLexpression += `\tWHEN ${identifiedColumn} < ${fieldsColumn.ranges[0]} THEN '< ${fieldsColumn.ranges[0]}'\n`; 
        
                    // Casos intermedios: entre cada par de valores en el rango
                    for (let i = 0; i < fieldsColumn.ranges.length - 1; i++) {
                        const lower = fieldsColumn.ranges[i];
                        const upper = fieldsColumn.ranges[i + 1] - 1;
                        SQLexpression += `\tWHEN ${identifiedColumn} >= ${lower} AND ${identifiedColumn} <= ${upper} THEN ' ${lower} - ${upper}'\n`;
                    }            
        
                    // Último caso: mayor o igual que el último valor del rango.
                    SQLexpression += `\tWHEN ${identifiedColumn} >= ${fieldsColumn.ranges[fieldsColumn.ranges.length - 1]} THEN '>= ${fieldsColumn.ranges[fieldsColumn.ranges.length - 1]}'\n`;
                    SQLexpression += "END";            
        
                    fieldsColumn.SQLexpression = SQLexpression;

                    // Generando ordenamiento
                    let rangesOrderExpression = "CASE\n";
                    let rangesOrderExpressionNumber = 1;
                    
                    // Primer caso:
                    rangesOrderExpression += `\tWHEN ${identifiedColumn} < ${fieldsColumn.ranges[0]} THEN ${rangesOrderExpressionNumber}\n`;

                    // Caso del medio:
                    for(let i = 0; i<fieldsColumn.ranges.length - 1; i++) {
                        rangesOrderExpressionNumber += 1;
                        const lower = fieldsColumn.ranges[i];
                        const upper = fieldsColumn.ranges[i + 1] - 1;
                        rangesOrderExpression += `\tWHEN ${identifiedColumn} >= ${lower} AND ${identifiedColumn} <= ${upper} THEN ${rangesOrderExpressionNumber}\n`;
                    }

                    // Ultimo caso:
                    rangesOrderExpression += `\tWHEN ${identifiedColumn} >= ${fieldsColumn.ranges[fieldsColumn.ranges.length - 1]} THEN  ${rangesOrderExpressionNumber + 1}\n`;
                    rangesOrderExpression += "END";
                    fieldsColumn.rangesOrderExpression = rangesOrderExpression;

                    queryTODO[j] = fieldsColumn;

                    // Agregación de ceros y valores nulos para campos que tienen agregaciones de: suma, recuento de valores y valores diferentes.

                    let withRanges = "WITH ranges AS (\n";

                    withRanges += `    SELECT '< ${fieldsColumn.ranges[0]}' as \`range\`\n`;

                    for (let i = 0; i < fieldsColumn.ranges.length - 1; i++) {
                        withRanges += `    UNION SELECT ' ${fieldsColumn.ranges[i]} - ${fieldsColumn.ranges[i + 1] - 1}'\n`;
                    }

                    withRanges += `    UNION SELECT '>= ${fieldsColumn.ranges[fieldsColumn.ranges.length - 1]}'\n`;
                    withRanges += ")\n";

                    let coalesceRanges = `SELECT\n`;

                    let coalesceRangesAux = '';
                    queryTODO.fields.forEach( col => {
                        if(col.ranges.length===0) {
                            if(col.column_type==='numeric') {
                                coalesceRangesAux += `    COALESCE(t.\`${col.display_name}\`, 0) AS \`${col.display_name}\`,\n`
                            } else if(col.column_type==='text') {
                                coalesceRangesAux += `    COALESCE(t.\`${col.display_name}\`, null) AS \`${col.display_name}\`,\n`
                            } else {
                                coalesceRangesAux += `    COALESCE(t.\`${col.display_name}\`, 0) AS \`${col.display_name}\`,\n` // Check dates
                            }
                        } else {
                            coalesceRangesAux += `    r.range AS \`${fieldsColumn.display_name}\`,\n`;
                        }
                    })

                    // Eliminando la última coma del salto de línea
                    const lastCommaIndex = coalesceRangesAux.lastIndexOf(',\n');
                    if (lastCommaIndex !== -1) {
                        coalesceRangesAux = coalesceRangesAux.slice(0, lastCommaIndex) + coalesceRangesAux.slice(lastCommaIndex + 1);
                    }

                    coalesceRanges = coalesceRanges + coalesceRangesAux + `FROM ranges r\nLEFT JOIN(\n`;
                    withRanges = withRanges + coalesceRanges
                    fieldsColumn.withRanges = withRanges; // agregar withRanges en el campo del campo que tiene un rango

                    let orderRanges = `\n) t ON r.range = t.\`${fieldsColumn.display_name}\`\nORDER BY\n`;
                    orderRanges += `    CASE\n`;
                    orderRanges += `        WHEN r.range = '< ${fieldsColumn.ranges[0]}' THEN 1\n`;

                    // Generando caso intermedios
                    for (let i = 0; i < fieldsColumn.ranges.length - 1; i++) {
                        orderRanges += `        WHEN r.range = ' ${fieldsColumn.ranges[i]} - ${fieldsColumn.ranges[i + 1] - 1}' THEN ${i + 2}\n`;
                    }

                    // Agregue el último caso para valores mayores o iguales al último elemento.
                    orderRanges += `        WHEN r.range = '>= ${fieldsColumn.ranges[fieldsColumn.ranges.length - 1]}' THEN ${fieldsColumn.ranges.length + 1}\n`;
                    orderRanges += `    END;`;

                    fieldsColumn.orderRanges = orderRanges;

                }

            }

        })

        return queryTODO
    }    

    public buildGraph() {
        const graph = [];
        this.tables.forEach(t => {
            const relations = [];
            t.relations
                .forEach(r => { relations.push(r.target_table) });
            graph.push({ name: t.table_name, rel: relations });
        });
        return graph;
    }


    /** valida relaciones directas */
    public validateJoinTree(joinTree:any, dest:any){
        for (let i = 0; i < dest.length; i++) {
            let elem = joinTree.find(n => n.name === dest[i]);
            if(elem.dist > 1 ){
                return false;
            }
          }
        return true;
    }
    
    public getGraph(graph, origin, dest) {
        let new_origin = origin;
        const workingGrapth = JSON.parse(JSON.stringify(graph));
        //inicializo en el origen.
        let elem = workingGrapth.filter(e => e.name === new_origin )[0];
        const ruta = { name: elem.name, paths: [] };
        elem.rel.forEach((r,i) => {
            ruta.paths[i]=[];
            ruta.paths[i].push(elem.name);
            ruta.paths[i].push(r);
        });

        let index = workingGrapth.indexOf(workingGrapth.find(x => x.name === elem.name));
        if (index > -1) {
            workingGrapth.splice(index, 1);
        }
        let exito = 0;
        let grow = 0;
        while(exito == 0){
            ruta.paths.forEach((p,i) => {
                grow = 0;
                new_origin = p[p.length-1];
                elem = workingGrapth.filter(e => e.name === new_origin )[0];
                if(elem.rel.length > 1 ){
                    elem.rel.forEach( 
                       e=>{ const currentLenght = ruta.paths[i].length;
                            let dup =  [...ruta.paths[i]];
                            dup.push(e);
                            let unique = new Set(dup);
                            dup = [...unique];
                            const newLenght = dup.length;
                            if( newLenght > currentLenght){
                                grow = 1;
                            }
                            ruta.paths.push( dup );
                       }
                    )
                    ruta.paths.splice(i,1);
                }else{
                    if(ruta.paths.length-1 == i){    exito = 1;    }
                }
            });
            if(grow == 0){
                exito = 1;
            }
          
        }

        const goodPaths = [];
        let finalPaths = [];
        
        ruta.paths.forEach( r => {
            var exito = 1;
            finalPaths.forEach(f=>{ if( this.arrayEquals(r,f) ){exito = 0; } });
            if(exito == 1){
              finalPaths.push(r);
            }
          })
        // rutas limpias sin duplicados.
        ruta.paths = [...finalPaths];
        finalPaths = [];
        
        ruta.paths.forEach( r => {
            let exito = 1;
            dest.forEach(e => {  if(r.indexOf(e)<0){ exito=0;}} );
            if( exito==1){goodPaths.push(r);}
        })
        //Si tengo un origen y un destino.
        goodPaths.forEach((p,i)=>{
            if( dest.indexOf( p[p.length-1] ) >=0 ){ finalPaths.push(p);}
        })

        
     
        ruta.paths = finalPaths;
        //        { name: 'orders', dist: Infinity, path: [] }
     
    }


    public arrayEquals(a, b) {
        return Array.isArray(a) &&
            Array.isArray(b) &&
            a.length === b.length &&
            a.every((val, index) => val === b[index]);
    }
    
    public dijkstraAlgorithm(graph, origin, dest) {
//        this.getGraph(graph, origin, dest);
        const not_visited = [];
        const v = [];

        graph.forEach(n => {
            if (n.name !== origin) {
                not_visited.push({ name: n.name, dist: Infinity, path: [] });
            } else {
                not_visited.push({ name: n.name, dist: 0, path: [] });
            }
        });

        while (not_visited.length > 0 && dest.length > 0) {
            //let min = { name: 'foo', dist: Infinity, path: [] };
            let min = not_visited[0];
            for (let i = 1; i < not_visited.length; i++) {
                if (min.dist > not_visited[i].dist) {
                    min = not_visited[i];
                }
            }

            let e = graph.filter(g => g.name === min.name)[0];
            for (let i = 0; i < e.rel.length; i++) {
                let elem = not_visited.filter(n => n.name === e.rel[i])[0];
                if (elem) {
                    if (elem.dist > min.dist + 1) {
                        elem.dist = min.dist + 1;
                        min.path.forEach(p => {
                            elem.path.push(p);
                        });
                        elem.path.push(min.name);

                    }
                }
            }
            v.push(min);

            let index = not_visited.indexOf(not_visited.find(x => x.name === min.name));
            if (index > -1) {
                not_visited.splice(index, 1);
            }

            dest.forEach(n => {
                if (v.indexOf(v.find(x => x.name === n)) > -1) {
                    dest.splice(dest.indexOf(n), 1);
                }
            })

        }
        //console.log('disgtra devuelve: ');
        //console.log(v)
        return (v);
    }



    /**
     * Splits a model view query "(SELECT ...) as view_name" into its body and its alias.
     * The alias is only recognized at the end of the text, so letters "as" inside the alias
     * (purchases, ventas...) or inside the SQL (CASE, CAST...) do not break it.
     * Case insensitive; spaces, tabs and line breaks (LF/CRLF) are allowed around "as";
     * the alias may already be quoted. Returns null when the text does not have that shape.
     */
    protected parseViewQuery(query: string): { body: string, alias: string } | null {
        const match = String(query ?? '').match(/^([\s\S]*\))\s*as\s+["`]?([\w$]+)["`]?\s*$/i);
        return match ? { body: match[1], alias: match[2] } : null;
    }

    public cleanOriginTable(originTable:string):string {
        let res = "";
        if(originTable.slice(0,1)=='`' && originTable.charAt(originTable.length - 1)=='`'){
            res = originTable.substring(1, originTable.length-1);
        }else if(originTable.slice(0,1)=='\'' && originTable.charAt(originTable.length - 1)=='\''){
            res = originTable.substring(1, originTable.length-1);
        }else if(originTable.slice(0,1)=='"' && originTable.charAt(originTable.length - 1)=='"'){
            res = originTable.substring(1, originTable.length-1);
        }else{
            res = originTable;
        }
        return  res;
    }



    public getRecursivePermissions(modelPermissions, modelTables, originTable, query) {

        //console.log('recursively.... SE BUSCA EN LAS TABLAS RELACIONADAS');
        let filters = [];
        let columns = [];
        // listo columnas para luego comporbar en la consulta si se usan para los filtros de visibilidad de columna.
        query.fields.forEach(f => {
            columns.push( { table_name:  f.table_id,  column_name: f.column_name } )
        });
        query.filters.forEach(f => {
            columns.push( { table_name:  f.filter_table,  column_name: f.filter_column } )
        });
      
        originTable = this.cleanOriginTable(originTable);
        const permissions = this.getUserPermissions(modelPermissions);

       const relatedTables = this.checkRelatedTables(modelTables, originTable); 
        //console.log('relatedTables', relatedTables);

        let found = -1;
        if (relatedTables !== null && permissions !== null) {
            permissions.forEach(permission => {
                found = relatedTables.findIndex((t: any) => t.table_name === permission.table);
                if (found >= 0) {

                    if(permission.dynamic){
                            /** para permisos de usuario */
                            permission.value[0] =  permission.value[0].toString().replace("'EDA_USER'", `'${this.usercode}'` ).replace("EDA_USER",  `'${this.usercode}'` ) ;
                            /** para permisos de grupo */
                            permission.value[0] =  permission.value[0].toString().replace("EDA_ROLES", this.roleNames.map(r => `'${r}'`).join(',')  ) ;         
                    }

                    
                    if( permission.value[0] == '(x => None)' && 
                     columns.findIndex((t: any) => t.table_name.split('.')[0] === permission.table && t.column_name === permission.column ) < 0    
                    ){
                    //console.log('No puedo ver la columna pero no se usa. No hago nada ', permission.column );  
                    found = -1;  
                    }else   if( permission.value[0] == '(~ => All)' ){
                    //console.log('Puedo verlo todo ', permission.column );  
                    found = -1;  
                    }else { 

                    let filter = {
                        filter_table: permission.table,
                        filter_column: permission.column,
                        filter_dynamic: permission.dynamic?permission.dynamic:false,
                        filter_type: 'in',
                        isGlobal: 'security',
                        filter_id: permission.table + '-' + permission.column + '-' +   'security',
                        filter_elements: [{ value1: permission.value }]
                    };

                    filters.push(filter);
                    found = -1;

                    }


                }
            });
        }

        return filters;
    }

    public getFlatPermissions(modelPermissions,  query) {
          /**
         * Tento todos los permisos modelPermissions
         * Tengo mi consulta query
         * Tengo que añadir los wheres que tocan a la consulta para implmentar los permisos.
         **/      

        //console.log('Tree Model permissions');
        let filters = [];
        let columns = [];
       
        const permissions = this.getUserPermissions(modelPermissions);
        //console.log('No recursively....');
        query.fields.forEach(f => {
            columns.push( { table_name:  f.table_id,  column_name: f.column_name } )

        });
        query.filters.forEach(f => {
            columns.push( { table_name:  f.filter_table,  column_name: f.filter_column } )

        });

        let found = -1;
        if (columns.length > 0  && permissions !== null) {
            permissions.forEach(permission => {
                found = columns.findIndex((t: any) => t.table_name.split('.')[0] === permission.table);
                if (found >= 0 && permission.value[0] != '(~ => All)' ) {
                    if(permission.dynamic){
                            permission.value[0] =  permission.value[0].toString().replace("EDA_USER", this.usercode) 
                           
                    }
                    let filter = {
                        filter_table: permission.table,
                        filter_column: permission.column,
                        filter_type: 'in',
                        isGlobal: 'security',
                        filter_id: permission.table + '-' + permission.column + '-' +   'security',
                        filter_dynamic: permission.dynamic?permission.dynamic:false,
                        filter_elements: [{ value1: permission.value }]
                    };

                    filters.push(filter);
                    found = -1;
                }
            });
        }

        return filters;
    }

    public getUserPermissions(modelPermissions: any[]) {
        const permissions = [];
        modelPermissions.forEach(permission => {
            switch (permission.type) {
                case 'users':
                    if (permission.users.includes(this.user) && !permission.global) {
                        permissions.push(permission);
                    }else if(permission.dynamic == true && permission.users.length == 0){
                        permissions.push(permission); // si son permisos dinámicos para todos
                    }
                    break;
                case 'groups':
                    this.groups.forEach(group => {
                        if (permission.groups.includes(group) && !permission.global) {
                            permissions.push(permission)
                        }else if(permission.dynamic == true && permission.groups.length == 0){
                            permissions.push(permission); // si son permisos dinámicos para todos
                        }
                    })
            }

        });
        return permissions;
    }

    /**
     * Main function to check relations
     * @param dMbModel all tables from model
     * @param tablename  (string)
     * @return array with all related tables
     */
    public checkRelatedTables(dbModel, tableName) {

        const originTable = dbModel.filter(t => t.table_name === tableName)[0];
        const tablesMap = this.findRelationsRecursive(dbModel, originTable, new Map());
        return Array.from(tablesMap.values());
    }


    /**
     * recursive function to find all related tables to given table
     * @param tables all model's tables (with relations)
     * @param table  origin table
     * @param vMap   Map() to keep tracking visited nodes -> first call is just a new Map()
     */

    // not needed to filter relations. They are stored in a different array
    public findRelationsRecursive(tables, table, vMap) {
        // Added safety check for table and relations to avoid TypeError
        if (!table) return vMap;
        vMap.set(table.table_name, table);
        if (table.relations) {
            table.relations
                .forEach(rel => {
                    const newTable = tables.find(t => t.table_name === rel.target_table);
                    if (newTable && !vMap.has(newTable.table_name)) {
                        this.findRelationsRecursive(tables, newTable, vMap);
                    }
                });
        }
        return vMap;
    }

    public findJoinColumns(tableA: string, tableB: string) {
        let computed = 'no';
        const table = this.tables.find(x => x.table_name === tableA);
        // No needed to filter visible relations because they are stored in a different array: no_relations
        let source_columns = table.relations.find(x => x.target_table === tableB).source_column;
        let target_columns = table.relations.find(x => x.target_table === tableB).target_column;
        
        // We change to an Array if there are not Arrays.
        if(!Array.isArray(source_columns)) source_columns = [source_columns]; 
        if(!Array.isArray(target_columns)) target_columns = [target_columns]; 

        //Comprobando campos calculados para usarlos en los joins en vez del nombre del campo.
        source_columns.forEach((sc, ind) => {
            if(table.columns.find( c=> c.column_name === sc)?.computed_column == 'computed'  ){
                source_columns[ind] = table.columns.find( c=> c.column_name === sc).SQLexpression; 
                computed = 'source';
            }
        });

        const tdest = this.tables.find(x => x.table_name === tableB);

        target_columns.forEach( (tc,ind) => {
            if(tdest.columns.find( c=> c.column_name === tc)?.computed_column == 'computed'  ){
                target_columns[ind] = tdest.columns.find( c=> c.column_name === tc).SQLexpression; 
                 computed = 'target';
            }
        });

        return [target_columns, source_columns, computed];
    }


    /**
     * false (Edalitics default) -> value-list filters compare against the description column (target_description_column).
     * true (alternative) -> value-list filters compare against the internal code column (target_id_column) instead.
     */
    public useValueListCodeForFilters(): boolean {
        return !!eda_api_config.custom_behaviour?.USE_VALUE_LIST_CODE_FOR_FILTERS;
    }

    /**
     * A selector query has to return, for every value-list column, the display label AND its internal
     * code (two columns). The frontend builds filter_codes from that code (column-utils.service.ts -> setFilter);
     * without it the label ends up in filter_codes and code-mode filters compare labels against the code column,
     * returning nothing. No-op for regular panel queries (forSelector is only set by the selectors).
     */
    private addSelectorCodeFields(fields: any[]) {
        const extra: any[] = [];
        for (const field of fields || []) {
            const vls = field?.valueListSource;
            if (!vls?.target_table || !vls?.target_id_column) continue;
            if (field.table_id !== vls.target_table) continue;
            const alreadyThere = fields.some(f => f.table_id === vls.target_table && f.column_name === vls.target_id_column);
            if (alreadyThere) continue;
            extra.push({
                ...JSON.parse(JSON.stringify(field)),
                column_name: vls.target_id_column,
                display_name: vls.target_id_column,
                column_type: 'text',
                order: fields.length + extra.length,
            });
        }
        if (extra.length > 0) fields.push(...extra);
    }

    public findColumn(table: string, column: string) {
        const tmpTable = this.tables.find((t: any) => t.table_name === table.split('.')[0]);
        const col =  tmpTable.columns.find((c: any) => c.column_name === column);
        col.table_id = table;
        return col;
    }

    public findHavingColumn( havingFilter:any) {
        

        if(this.queryTODO.fields.find((f: any)=> f.table_id === havingFilter.filter_table && 
                                            f.filter === havingFilter.filter_column)){
            return this.queryTODO.fields.find((f: any)=> f.table_id === havingFilter.filter_table && 
                                             f.filter === havingFilter.filter_column);
        }else{

            return  { // devolvemos una columna ficticia con los valores que necesitamos para hacer el having
                table_id: havingFilter.filter_table ,
                column_name: havingFilter.filter_column,
                display_name: havingFilter.filter_column,
                column_type: havingFilter.filter_column_type,
                old_column_type: havingFilter.filter_column_type,
                aggregation_type: havingFilter.aggregation_type,
                ordenation_type: 'Asc',
                order: 1,
                column_granted_roles: [],
                row_granted_roles: [],
                tableCount: 0,
                minimumFractionDigits: 0,
                whatif_column: false,
                whatif: {},
                joins: [],
                autorelation: false,
                computed_column: havingFilter.computed_column ?? 'no',
                SQLexpression: havingFilter.SQLexpression ?? '',
            }
        }
    }

    public setFilterType(filter: string) {
        if (['=', '!=', '>', '<', '<=', '>=', 'like', 'not_like'].includes(filter)) return 0;
        else if (['not_in', 'in'].includes(filter)) return 1;
        else if (filter === 'between' || filter === 'not_between') return 2;
        else if (filter === 'not_null') return 3;
        else if (filter === 'is_null') return 4;
        else if (filter === 'not_null_nor_empty') return 5;
        else if (filter === 'null_or_empty') return 6;
    }

    // A date column stored with a time component never matches a bare '=' comparison against
    // midnight (processFilter() always renders dates at 00:00:00) — expand to a day-wide range.
    public dateFilterToString(filterObject: any, colname: any, colType: string): string | undefined {
        if (colType !== 'date') return undefined;
        const op = filterObject.filter_type;
        const value = filterObject.filter_elements[0].value1;
        if (op === 'in' || op === 'not in' || op === 'not_in') {
            const ranges = value.map((v: any) => `(${colname} >= ${this.processFilter([v], colType)} and ${colname} <= ${this.processFilterEndRange([v], colType)})`).join(' or ');
            return op === 'in' ? `( ${ranges} ) ` : `not ( ${ranges} ) `;
        }
        if (op === '=') {
            return `${colname} >= ${this.processFilter(value, colType)} and ${colname} <= ${this.processFilterEndRange(value, colType)} `;
        }
        if (op === '!=' || op === '<>') {
            return `(${colname} < ${this.processFilter(value, colType)} or ${colname} > ${this.processFilterEndRange(value, colType)}) `;
        }
        if (op === '>') {
            return `${colname} > ${this.processFilterEndRange(value, colType)} `;
        }
        if (op === '<=') {
            return `${colname} <= ${this.processFilterEndRange(value, colType)} `;
        }
        return undefined;
    }

    public sqlBuilder(userQuery: any, filters: any[]): string {

        const graph = this.buildGraph();
        const schema = this.dataModel.ds.connection.schema;
        const modelPermissions = this.dataModel.ds.metadata.model_granted_roles;
        let query = userQuery.SQLexpression;

        // Normalizo espacios "invisibles" (NBSP y similares) que suelen colarse al copiar/pegar
        // desde Word, Outlook o un email con formato: para el ojo son un espacio, pero MySQL no
        // los trata como separador de tokens y rompe el parseo justo en ese punto.
        query = query.replace(/[   -​  　﻿]/g, ' ');

        // añado un espacio en blanco al final de cada linea para asegurar que no se juntan palabras
        let reg = new RegExp(`\n`, "g");
        query = query.replace(reg, ` `);

        if (modelPermissions.length > 0) {


            const root = this.BuildTree(query);
            const value = this.replaceOnTree(root);

            if (!value) return null;

            const tablesInQuery = this.parseTablesInQuery(userQuery.SQLexpression);
            let tablesNoSchema = this.parseSchema(tablesInQuery, schema);

            /**Mark tables to avoid undesired replaces */
            tablesNoSchema.forEach((table, i) => {
                let whitespaces = `[\n\r\s]*`
                let reg = new RegExp(`${tablesInQuery[i]}` + whitespaces, "g");
                query = query.replace(reg, `┘┘${tablesInQuery[i]}┘┘`);

            });

            tablesNoSchema.forEach((table, i) => {
                query = this.sqlReplacePermissions(query, table, graph, `┘┘${tablesInQuery[i]}┘┘`);
            });

            let reg = new RegExp(`┘┘`, "g");
            query = query.replace(reg, ``);
        }

        //Isolate filters from query
        const filterMarks = [];
        let filter = ''
        let opened = false;
        for (let i = 0; i < userQuery.SQLexpression.length; i++) {
            if (userQuery.SQLexpression[i] === '}') {
                opened = false;
                filter = filter + userQuery.SQLexpression[i];
                filterMarks.push(filter);
                filter = '';
            }
            if (userQuery.SQLexpression[i] === '$' || opened) {
                opened = true;
                filter = filter + userQuery.SQLexpression[i];
            }
        }

        //Get sql formated filters ad types
        const formatedFilters: any[] = [];
        filters.forEach(filter => {

            // Global filter applied to a SQL panel: match filter_column directly against
            // the SQL marks (e.g. filter_column="type" matches ${c.type}). filter.joins (the
            // BFS path) is not used for column matching: the BFS may find a path whose join
            // columns don't include the filter column, while filter_column already holds the
            // exact column the user selected.
            if (filter.isGlobal === true && filter.filter_type !== 'between') {
                const filterCol: string = filter.filter_column;
                const matchingMark = filterMarks.find((mark: string) => {
                    const subs = mark.slice(mark.indexOf('{') + 1, mark.indexOf('}'));
                    const markCol = subs.slice(subs.indexOf('.') + 1);
                    return markCol.toUpperCase() === filterCol.toUpperCase();
                });
                const markHit = !!matchingMark;
                // 'in' is the only operator the UI sends for non-date columns; other operators
                // (date-only) are resolved further down.
                if (markHit && filter.filter_type === 'in') {
                    const colType: string = filter.filter_column_type;
                    // Only trust filter_codes when the value list really has an id column and the
                    // codes carry no legacy nulls; otherwise use the display values (same criteria
                    // as the value-list guard inside filterToString).
                    const hasFilterCodes = Array.isArray(filter.filter_codes) && filter.filter_codes.length > 0;
                    const hasValueListCodeColumn = !!filter.valueListSource?.target_id_column;
                    const codesHaveNull = hasFilterCodes && filter.filter_codes.some((fc: any) =>
                        Array.isArray(fc?.value1) && fc.value1.some((v: any) => v == null || v === 'null'));
                    const rawValues: any[] = (hasFilterCodes && hasValueListCodeColumn && !codesHaveNull)
                        ? filter.filter_codes[0].value1
                        : (filter.filter_elements?.[0]?.value1 || []);
                    let valuesStr: string | null;
                    if (colType === 'numeric') {
                        // Filter out 'emptyString' and other non-numeric sentinels before Number()
                        // conversion: Number('emptyString') is NaN and yields invalid "in (NaN)" SQL.
                        const validNums: number[] = rawValues
                            .filter((v: any) => v !== 'emptyString' && v !== null && v !== undefined && v !== '')
                            .map((v: any) => Number(v))
                            .filter((n: number) => !isNaN(n));
                        valuesStr = validNums.length > 0 ? validNums.join(', ') : null;
                    } else if (colType === 'date') {
                        // Reuse each connector's own processFilter for a dialect-correct date cast
                        // (a plain quoted string isn't a safe date literal on every engine).
                        const validDates: any[] = rawValues.filter((v: any) => v !== 'emptyString' && v !== null && v !== undefined && v !== '');
                        valuesStr = validDates.length > 0 ? this.processFilter(validDates, 'date') : null;
                    } else {
                        const mappedVals = rawValues.map((v: any) => `'${String(v).replace(/'/g, "''")}'`);
                        valuesStr = mappedVals.length > 0 ? mappedVals.join(', ') : null;
                    }
                    if (valuesStr !== null) {
                        // Build "tableName.filterCol in (values)" so sqlQuery's indexOf('.') always
                        // finds the table/column separator, not a decimal dot inside the values.
                        // filter_table may be a child_id ("table.col.col") — take only the first segment.
                        const tablePrefix: string = ((filter.filter_table as string) || filterCol).split('.')[0];
                        formatedFilters.push({ string: `${tablePrefix}.${filterCol} in (${valuesStr})`, type: filter.filter_type, col: filterCol });
                    } else {
                        // Only non-numeric sentinels selected (e.g. 'emptyString' = NULL).
                        // Substitute the matching mark directly with IS NULL; sqlQuery would try to
                        // replace the mark anyway but cannot express NULL for SQL panels.
                        for (const mark of filterMarks) {
                            const subs = mark.slice(mark.indexOf('{') + 1, mark.indexOf('}'));
                            const markCol = subs.slice(subs.indexOf('.') + 1);
                            if (markCol.toUpperCase() === filterCol.toUpperCase()) {
                                query = query.replace(mark, `${subs} IS NULL`);
                            }
                        }
                    }
                } else if (markHit) {
                    // Built directly against the mark's column (subs), not through formatedFilters/
                    // sqlQuery(): that path only swaps a single leading column token, which breaks for
                    // operators whose fragment repeats the column (e.g. date '=' and '!=').
                    const subs = matchingMark.slice(matchingMark.indexOf('{') + 1, matchingMark.indexOf('}'));
                    const colType: string = filter.filter_column_type;
                    const noValueOps = ['not_null', 'not_null_nor_empty', 'null_or_empty'];
                    let fragment: string;
                    if (noValueOps.includes(filter.filter_type)) {
                        fragment = filter.filter_type === 'null_or_empty' ? `${subs} is null` : `${subs} is not null`;
                    } else if (colType === 'date') {
                        // '<'/'>=' fall back to a plain comparison (dateFilterToString doesn't cover them).
                        fragment = this.dateFilterToString(filter, subs, 'date')
                            ?? `${subs} ${filter.filter_type} ${this.processFilter(filter.filter_elements[0].value1, colType)}`;
                    } else {
                        // Not reachable today (non-date global filters are always 'in'); safe fallback.
                        const op = filter.filter_type === '!=' ? '<>' : filter.filter_type === 'not_in' ? 'not in' : filter.filter_type;
                        const vals = this.processFilter(filter.filter_elements[0].value1, colType);
                        fragment = ['in', 'not_in'].includes(filter.filter_type) ? `${subs} ${op} (${vals})` : `${subs} ${op} ${vals}`;
                    }
                    query = query.replace(matchingMark, fragment);
                } else {
                    formatedFilters.push({ string: this.filterToString(filter), type: filter.filter_type, col: filter.filter_column });
                }
            } else {
                formatedFilters.push({ string: this.filterToString(filter), type: filter.filter_type, col: filter.filter_column });
            }
        });

        return this.sqlQuery(query, formatedFilters, filterMarks);
    }

    sqlReplacePermissions = (sqlquery: string, table: string, graph: any, tableWithSchema: string) => {

        const SCHEMA = this.dataModel.ds.connection.schema;
        const origin = table;
        const dest = [];
        const modelPermissions = this.dataModel.ds.metadata.model_granted_roles;


        /** Check the permissions behaviour. If they are recursive get recursive permissions*/
        const permissions =
            (eda_api_config.custom_behaviour?.USE_RECURSIVE_PERMISSIONS ?? true)?
            this.getRecursivePermissions(modelPermissions, this.tables, origin, this.queryTODO):
            this.getFlatPermissions(modelPermissions, this.queryTODO)
            ;
        
        const joinType = 'inner'; // es per els permisos. Ha de ser així.
        const valueListJoins = []; // anulat

        let tables = this.dataModel.ds.model.tables
            .map(table => { return { name: table.table_name, query: table.query } });

        if (permissions.length > 0) {
            permissions.forEach(permission => {
                if (!dest.includes(permission.filter_table)) {
                    dest.push(permission.filter_table);
                }
            });

            const joinTree = this.dijkstraAlgorithm(graph, origin, dest.slice(0));
            const permissionJoins = this.getJoins(joinTree, dest, tables, joinType, valueListJoins, SCHEMA);

            let joinsubstitute = '';
            joinsubstitute = this.buildPermissionJoin(origin, permissionJoins, permissions, SCHEMA);

            let whitespaces = `[\n\r\s]*`
            let reg = new RegExp(`${tableWithSchema}` + whitespaces, "g");

            let out = sqlquery.replace(reg, joinsubstitute);
            return out;

        } else {
            return sqlquery;
        }
    }

    cleanComments = (sqlQuery: any) => {
        let reg = new RegExp(/\/\*[^*]*\*+(?:[^*/][^*]*\*+)*\//, "g");
        sqlQuery = sqlQuery.replace(reg, '').split('\n');
        reg = new RegExp(/^\s*(--|#)/, "g");
        let noLineComments = [];
        sqlQuery.forEach(line => {
            if (!line.match(reg)) {
                noLineComments.push(line);
            };
        });
        return noLineComments.join(' ')
    }



    parseTablesInQuery = (sqlQuery: string) => {
        /**remove  comments */
        let reg = new RegExp(/[()]/, 'g')
        sqlQuery = this.cleanComments(sqlQuery).replace(reg, '').replace(/\s\s+/g, ' ') + ' ';
        reg = new RegExp(/\(/, 'g')
        sqlQuery = sqlQuery.replace(reg, ' ( ');
        reg = new RegExp(/\)/, 'g')
        sqlQuery = sqlQuery.replace(reg, ' ) ');
        let words = [];
        let tables = [];

        words = sqlQuery.split(' ');
        for (let i = 0; i < words.length; i++) {
            if (
                (words[i].toUpperCase() === 'FROM' || words[i].toUpperCase() === 'JOIN') &&
                (words[i + 1] !== '(' && words[i + 1].toUpperCase() !== 'SELECT')  // la paraula que ve despres de un from i no es una subconsulta
            ) {
                tables.push(words[i + 1]);
            }
        }
        return tables.filter(this.onlyUnique);
    }


    onlyUnique = (value, index, self) => {
        return self.indexOf(value) === index;
    }

    public createTable(queryData: any) {
        let create = `CREATE TABLE ${queryData.tableName} (\n`;
        queryData.columns.forEach(col => {
            create += `"${this.abc_123(col.field)}" ${col.type},\n`;
        });
        create = create.slice(0, -2);
        create += '\n);'
        return create;
    }

    public abc_123(str: string): string {
        return str.replace(/[^\w\s]/gi, '').replace(/ /gi, '_');
    }

    public generateInserts(queryData: any) {
        let insert = `INSERT INTO ${queryData.tableName} VALUES\n`;
        queryData.data.forEach((register) => {
            let row = '('
            Object.values(register).forEach((value: any, i) => {
                const type = queryData.columns[i].type;
                if (type === 'text') {
                    if (value === null || value === undefined || value === '') {
                        row += `null,`;
                    } else {
                        row += `'${value.replace(/'/g, "''")}',`;
                    }
                } else if (type === 'timestamp') {
                    let date = value ? `TO_TIMESTAMP('${value}', '${queryData.columns[i].format}'),` : `null,`
                    row += `${date}`;
                } else {
                    if (value === null || value === undefined || value === '') {
                        row += `null,`;
                    } else {
                        value = queryData.columns[i].separator === ',' ? parseFloat(value.replace(".", "").replace(",", "."))
                            : parseFloat(value.replace(",", ""));
                        value = value ? value : null;
                        row += `${value},`;
                    }
                }
            });
            row = row.slice(0, -1);
            row += ')';
            insert += `${row},`
        });
        insert = insert.slice(0, -1);
        return insert;
    }


    public BuildTree = (query) => {

        let sqlQuery = query.replace(/[\t\n\r]/gm, '');
        sqlQuery = `(${sqlQuery})`;

        let nestedQueries = [];
        let parents = '';

        for (let i = 0; i < sqlQuery.length; i++) {

            if (sqlQuery[i] === '(') parents += '(';
            if (sqlQuery[i] === ')') parents += ')';

            let nested = '';
            let j = i + 1;
            let opened = 0;

            if (sqlQuery[i] === '(') {
                nested += '(';
                opened++;
                while (opened > 0 && j < sqlQuery.length) {
                    nested += sqlQuery[j];
                    if (sqlQuery[j] === '(') { opened++ };
                    if (sqlQuery[j] === ')') { opened-- };
                    j++;
                }
            }
            if (nested.length > 0) {
                nestedQueries.push(nested);
            }
        }

        let root = new TreeNode(nestedQueries[0])
        let stack = [root];
        let node = null;
        let ptr = 1;

        for (let i = 1; i < parents.length; i++) {

            if (parents[i] === '(') {

                let newNode = new TreeNode(nestedQueries[ptr]);

                if (stack.length > 0) {
                    node = stack[stack.length - 1];
                    node.child.push(newNode);
                    stack.push(newNode);
                } else {
                    stack.push(newNode);
                }
                ptr++;

            } else if (parents[i] === ')') {
                stack.pop();
            }
        }
        return root;

    }

    public replaceOnTree = (root) => {

        if (root.child.length === 0) {
            if (!this.checkFormat(root.value)) return false;
            else return true;
        }
        else {
            let str = root.value;
            for (let i = 0; i < root.child.length; i++) {

                const check = this.replaceOnTree(root.child[i]);

                if (check) {
                    str = str.replace(root.child[i].value, ' ___ ');
                } else {
                    return false;
                }

            }
            if (!this.checkFormat(str)) return false;
            else return true;
        }

    }

    public checkFormat = (expression) => {

        const words = expression.split(/\s+/);
        let currentOperand = '';
        for (let i = 0; i < words.length; i++) {

            let word = words[i].toUpperCase();
            if (
                word === 'FROM'
                || word === 'SELECT'
                || word === 'JOIN'
                || word === 'WHERE'
                || word === 'GROUP'
            ) {
                currentOperand = word;
            }

            if (currentOperand === 'FROM' && word.includes(',')) return false;

        }

        return true;

    }

    public getEqualFilters = (filters) => {
        /**
         * LOS FILTROS TIENEN DIFERENTES NIVELES GLOBAL = A NIVEL DE DASHBOARD - LOCAL = A NIVEL DE PANEL - SEGURIDAD = QUE VIENEN DE LA SEGURIDAD
         * LOS FILTORS SE CONCATENAN CON UN AND NORMALMENTE. PERO SI PONGO FILTROS SOBRE LA MISMA COLUMNA AL MISMO NIVEL (ISGLOBAL) SE CONCATENAN
         * CON UN OR. QUE ES EL FUNCIONAMIENTO ESPERADO.
         * 
          */
        let filterMap = new Map();
        let toRemove = [];
        filters.forEach(filter => {
            let myKey = filter.filter_table + filter.filter_column + filter.isGlobal;
            if(filter.isGlobal == 'security'){
                myKey = filter.filter_table +'security'  /**   si es de seguridad se deben combinar todos los filtros. */
            }
            let node = filterMap.get(myKey);
            if (node) {
                node.push(filter);
                node.forEach(filter => {
                    if (!toRemove.includes(filter.filter_id) && filter.filter_id.indexOf('security')<0 ) {
                        toRemove.push(filter.filter_id);
                    }
                })
            } else {
                filterMap.set(myKey, [filter]);
            }

        });
        filterMap.forEach((value, k) => {
             if (value.length < 2) {
                filterMap.delete(k);
            }
        })
        return { map: filterMap, toRemove: toRemove };
    }


    public mergeFilterStrings = (filtersString, equalfilters ) => {
        if (equalfilters.toRemove.length > 0) {
            equalfilters.map.forEach((value, key) => {
                let filterSTR = '\nand ( '    
                let n = value.filter( f=> (f.filter_type == 'not_null'  || f.filter_type == 'not_null_nor_empty' || f.filter_type == 'null_or_empty') );
                let values = [...n, ...value.filter( f=> !['not_null', 'not_null_nor_empty', 'null_or_empty'].includes(f.filter_type))];
                values.forEach((f) => {
                    if (f.filter_id === 'is_null' && f.filter_type == 'null_or_empty') {
                        /* Empty value selected together with other values (emptyString): it must be ORed with them */
                        filterSTR += this.filterToString(f) + '\n  or ';
                    } else if (f.filter_type == 'not_null' || f.filter_type == 'not_null_nor_empty' || f.filter_type == 'null_or_empty') {                        //Fins que no es pugi determinar el tipus de conjunció. Els filtres sobre una mateixa columna es un or perque vull dos grups. EXCEPTE QUAN ES UN NULL
                        filterSTR += this.filterToString(f) + '\n  and ';
                    } else {
                        filterSTR += this.filterToString(f) + '\n  or ';
                    }
                });

                filterSTR = filterSTR.slice(0, -4);
                filterSTR += ' ) ';
                filtersString += filterSTR;
            });

        }

        return filtersString;
    }

}
