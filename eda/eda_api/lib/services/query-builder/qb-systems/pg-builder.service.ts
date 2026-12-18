import { EdaQueryParams, QueryBuilderService } from '../query-builder.service';
import * as _ from 'lodash';


export class PgBuilderService extends QueryBuilderService {

      /** esto se usa para las consultas que hacemos a bbdd para generar el modelo */
   public simpleQuery(columns: string[], origin: string, view: boolean) {
    
        const schema = this.dataModel.ds.connection.schema;
        if (schema && !view) {
            origin = `"${schema}"."${origin}"`;
        }
        return `SELECT DISTINCT ${columns.join(', ')} \nFROM ${origin}`;
    }
    

  public analizedQuery(params: EdaQueryParams) {
    const { fields, columns, tables, origin, dest, joinTree, grouping, filters, havingFilters, joinType, valueListJoins, schema } = params;
    
    const fromTable = tables.filter(table => table.name === origin).map(table => { return table.query ?  this.cleanViewString(table.query) : table.name })[0];
    const vista = tables.filter(table => table.name === origin).map(table => { return table.query ? true: false })[0];
    
    const generateQuery = () => {
      let myQuery: string = '';

      if (vista) {
        myQuery += `FROM ${fromTable}`; 
      } else {
        myQuery += `FROM "${schema}"."${fromTable}"`;
      }
  
      // JOINS
      let joinString: any[];
      let alias: any;
      if (this.queryTODO.joined) {
        const responseJoins = this.setJoins(joinTree, joinType, schema, valueListJoins);
        joinString = responseJoins.joinString;
        alias = responseJoins.aliasTables;
      } else {
        joinString = this.getJoins(joinTree, dest, tables, joinType,  valueListJoins, schema);
      }
  
      joinString.forEach(x => {
        myQuery = myQuery + '\n' + x;
      });
  
      // WHERE
      myQuery += this.getFilters(filters);
  
      if (alias) {
        for (const key in alias) {
          myQuery = myQuery.split(key).join(`"${alias[key]}"`);
        }
      }

      return myQuery;
    }

    const countTablesInSQL = (query: string) => {
        const normalizedQuery = query.toUpperCase();
    
        // Expresiones regulares para detectar FROM, JOIN
        const fromRegex = /\bFROM\b/g;
        const joinRegex = /\bJOIN\b/g;
    
        // Contar
        const fromCount = (normalizedQuery.match(fromRegex) || []).length;
        const joinCount = (normalizedQuery.match(joinRegex) || []).length;
    
        // Total de tablas implicadas
        // Cada FROM indica una tabla principal, y cada JOIN indica tablas adicionales
        const totalTables = fromCount + joinCount;
    
        return totalTables;
    }

    const querys: any = {};
    const fromQuery = generateQuery();

    querys['general'] = [
        `SELECT '${countTablesInSQL(fromQuery)}' AS "count_tables"`
    ];

    for (const col of fields) {
      const diplayName = col.display_name;
      const table_column = `"${col.table_id}"."${col.column_name}"`;
        
      let mainQuery = `(SELECT ${table_column} ${fromQuery}) AS main`

      querys[diplayName] = [];

        // Source Table
        querys[diplayName].push(  `SELECT '${col.table_id}' AS source_table `   );
        // COUNT 
        querys[diplayName].push(`SELECT COUNT( * ) AS "count_rows" FROM ${col.table_id}`);


        if(col.column_type=='text' || col.column_type=='html'  ){
        // COUNT NULLS
        querys[diplayName].push(`SELECT SUM(CASE WHEN "main"."${col.column_name}" IS NULL THEN 1 ELSE 0 END) AS "count_nulls" FROM ${mainQuery}`);
        // COUNT EMPTY
        querys[diplayName].push(`SELECT SUM(CASE WHEN "main"."${col.column_name}" = '' THEN 1 ELSE 0 END) AS "count_empty" FROM ${mainQuery}`);
        // COUNT DISTINCT
        querys[diplayName].push(`SELECT COUNT(DISTINCT "main"."${col.column_name}") AS "count_distinct" FROM ${mainQuery}`);
        // MostDuplicated
        querys[diplayName].push(`
          SELECT STRING_AGG(label_count, ', ') AS most_duplicated
          FROM (
              SELECT 
                  "main"."${col.column_name}" || ' (' || COUNT("main"."${col.column_name}") || ')' AS label_count
              FROM ${mainQuery}
              GROUP BY "main"."${col.column_name}"
              ORDER BY COUNT("main"."${col.column_name}") DESC
              LIMIT 5
          ) sub;
        `);
        // LeastDuplicated
        querys[diplayName].push(`
          SELECT STRING_AGG(label_count, ', ') AS least_duplicated
          FROM (
              SELECT 
                  "main"."${col.column_name}" || ' (' || COUNT("main"."${col.column_name}") || ')' AS label_count
              FROM ${mainQuery}
              GROUP BY "main"."${col.column_name}"
              ORDER BY COUNT("main"."${col.column_name}") ASC
              LIMIT 5
          ) sub;
        `);
      } else if (col.column_type == 'numeric') {
        // COUNT NULLS
        querys[diplayName].push(`SELECT SUM(CASE WHEN "main"."${col.column_name}" IS NULL THEN 1 ELSE 0 END) AS "count_nulls" FROM ${mainQuery}`);
        // MAX
        querys[diplayName].push(`SELECT MAX("main"."${col.column_name}") AS "max" FROM ${mainQuery}`);
        // MIN
        querys[diplayName].push(`SELECT MIN("main"."${col.column_name}") AS "min" FROM ${mainQuery}`);
        // MODA
        querys[diplayName].push(`
            WITH moda_counts AS (
                SELECT "main"."${col.column_name}" AS mode_value, COUNT(*) AS frequency
                FROM ${mainQuery}
                GROUP BY 1
                ORDER BY 2 DESC
                LIMIT 1
            )
            SELECT mode_value || ' (total: '|| frequency ||')' AS "mode"
            FROM  moda_counts;
        `);
        // AVG
        querys[diplayName].push(`SELECT TRUNC( AVG("main"."${col.column_name}"), 3) AS "avg" FROM ${mainQuery}`);
        // MEDIAN
        querys[diplayName].push(`SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY "main"."${col.column_name}") AS "median" FROM ${mainQuery}`);

      } else if (col.column_type == 'date') {
        // CountNulls
        querys[diplayName].push(`SELECT SUM(CASE WHEN "main"."${col.column_name}" IS NULL THEN 1 ELSE 0 END) AS "count_nulls" FROM ${mainQuery}`);
        // MAX
        querys[diplayName].push(`SELECT TO_CHAR(MAX("main"."${col.column_name}"), 'YYYY-MM-DD') AS "max" FROM ${mainQuery}`);
        // MIN
        querys[diplayName].push(`SELECT TO_CHAR(MIN("main"."${col.column_name}"), 'YYYY-MM-DD') AS "min" FROM ${mainQuery}`);
        //GROUP BY MONT
        const queryMonth = `
            WITH monthly_counts AS (
                SELECT TO_CHAR("main"."${col.column_name}", 'YYYY-MM') AS vmonth, COUNT(*) AS total
                FROM ${mainQuery}
                GROUP BY 1
            )
        `;
        // MEDIAN
        querys[diplayName].push(`${queryMonth} SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY total) AS median_count_bymonth FROM monthly_counts;`);
        // MAX
        querys[diplayName].push(`${queryMonth} SELECT (vmonth || ' (total: ' || total || ')') "max_bymonth" FROM monthly_counts ORDER BY total DESC LIMIT 1;`);
        // MIN
        querys[diplayName].push(`${queryMonth} SELECT (vmonth || ' (total: ' || total || ')') "min_bymonth" FROM monthly_counts ORDER BY total ASC LIMIT 1;`);
      }
    }

    return querys;
  }

 public normalQuery(columns: string[], origin: string, dest: any[], joinTree: any[], grouping: any[], filters: any[], havingFilters: any[],
    tables: Array<any>, limit: number,  joinType: string, groupByEnabled:boolean, valueListJoins: Array<any> ,schema: string, database: string, forSelector: any, sortedFilters?: any[] ) {
     if (schema === 'null' || schema === '') {
      schema = 'public';
    }
    let myQuery = `SELECT ${columns.join(', ')} \n`
    let o = tables.filter(table => table.name === origin).map(table => { return table.query ?   this.cleanViewString(table.query) : table.name })[0];
    let vista = tables.filter(table => table.name === origin).map(table => { return table.query ? true: false })[0];
    if( vista ){  // Es una vista. NO la pongo entre comillas
      myQuery += `FROM ${o}`; 
    }else{  // Es una tabla. La pongo entre comillas
      myQuery += `FROM "${schema}"."${o}"`;
    }
    


    /** SI ES UN SELECT PARA UN SELECTOR  VOLDRÉ VALORS ÚNICS */
    if (forSelector === true) {
      if(vista){
         myQuery = `SELECT DISTINCT ${columns.join(', ')} \nFROM ${o}`;
      }else if(schema){
        myQuery =  `SELECT DISTINCT ${columns.join(', ')} \nFROM "${schema}"."${o}"`
      }else{
        myQuery = `SELECT DISTINCT ${columns.join(', ')} \nFROM "${o}"`;
      }
    }



    // JOINS
    let joinString: any[];
    let alias: any;
    if (this.queryTODO.joined) { /** si es modo arbol */
      const responseJoins = this.setJoins(joinTree, joinType, schema, valueListJoins);
      joinString = responseJoins.joinString;
      alias = responseJoins.aliasTables;
    } else {
      joinString = this.getJoins(joinTree, dest, tables, joinType,  valueListJoins, schema);
    }

    joinString.forEach(x => {
      myQuery = myQuery + '\n' + x;
    });

    // WHERE
    if (Array.isArray(sortedFilters) && sortedFilters.length !== 0) {
      myQuery += this.getSortedFilters(sortedFilters, filters);
    } else {
      myQuery += this.getFilters(filters);
    }

    // Compute resultSortingColumns before GROUP BY
    const sortingCols: any[] = this.queryTODO.resultSortingColumns ?? [];

    // GroupBy — sorting columns first, then regular grouping (no duplicates)
    const effectiveGrouping: string[] = [];
    const addedToGrouping = new Set<string>();

    for (const col of sortingCols) {
      const matchingField = this.queryTODO.fields.find(
        (f: any) => f.table_id === col.table_id && f.column_name === col.column_name
      );
      if (matchingField?.aggregation_type && matchingField.aggregation_type !== 'none') continue;

      let tc: string;
      if (matchingField?.computed_column === 'computed') {
        if (matchingField.column_type !== 'numeric') continue;
        tc = `"${col.column_name}"`;
      } else {
        tc = `"${col.table_id}"."${col.column_name}"`;
      }

      if (!addedToGrouping.has(tc)) {
        effectiveGrouping.push(tc);
        addedToGrouping.add(tc);
      }
    }
    for (const g of grouping) {
      if (!addedToGrouping.has(g)) {
        effectiveGrouping.push(g);
        addedToGrouping.add(g);
      }
    }

    if (effectiveGrouping.length > 0 && groupByEnabled) {
      myQuery += '\ngroup by ' + effectiveGrouping.join(', ');
    }

    //HAVING 
    myQuery += this.getHavingFilters(havingFilters );

    // OrderBy  
    let orderColumns: string[];

    if (sortingCols.length > 0) {
      orderColumns = sortingCols
        .filter(col => col.ordenation_type !== 'No' && col.ordenation_type !== undefined)
        .map(col => {
          const matchingField = this.queryTODO.fields.find(
            (f: any) => f.table_id === col.table_id && f.column_name === col.column_name
          );
          if (matchingField?.computed_column === 'computed') {
            return `${this.getOrderExpression(matchingField)} ${col.ordenation_type}`;
          } else if (matchingField) {
            return `"${matchingField.display_name}" ${col.ordenation_type}`;
          } else {
            return `"${col.table_id}"."${col.column_name}" ${col.ordenation_type}`;
          }
        });
    } else {
      orderColumns = this.queryTODO.fields
        .map((col: any) => {
          if (col.ordenation_type !== 'No' && col.ordenation_type !== undefined) {
            return col.computed_column === 'computed'
              ? `${this.getOrderExpression(col)} ${col.ordenation_type}`
              : `"${col.display_name}" ${col.ordenation_type}`;
          }
          return false;
        })
        .filter((e: any) => e !== false) as string[];
    }

    const order_columns_string = orderColumns.join(',');
    if (order_columns_string.length > 0) {
      myQuery = `${myQuery}\norder by ${order_columns_string}`;
    }
    if (limit) myQuery += `\nlimit ${limit}`;

    if (alias) {
      for (const key in alias) {
        myQuery = myQuery.split(key).join(`"${alias[key]}"`);
      }
    }

    return myQuery;
  }

  /** Mismo qualifier que getSeparedColumns(): table_id, o el alias de autorelación si aplica. */
  private getSourceFieldsQualifier(tableName: string): string {
    const field = (this.queryTODO.fields || []).find((f: any) =>
      f.table_id === tableName && f.autorelation && !f.valueListSource && !this.queryTODO.forSelector &&
      Array.isArray(f.joins) && f.joins.length > 0
    );
    return field ? field.joins[field.joins.length - 1][0] : tableName;
  }

  /** Columnas visibles (permisos ya marcados por el controller) de cada tabla implicada. */
  private getSourceFieldsColumns(tableNames: string[]): string[] {
    const columns: string[] = [];
    tableNames.forEach(tableName => {
      const tableDef = this.tables.find((t: any) => t.table_name === tableName);
      if (!tableDef || !Array.isArray(tableDef.columns)) return;
      const qualifier = this.getSourceFieldsQualifier(tableName);
      tableDef.columns
        .filter((c: any) => c.visible !== false && c.computed_column !== 'computed')
        .forEach((c: any) => columns.push(`"${qualifier}"."${c.column_name}"`));
    });
    return columns;
  }

  /** SELECT de columnas visibles FROM origin [JOINS] [WHERE], para "Mostrar campos de origen". */
  public sourceFieldsQuery(origin: string, dest: any[], joinTree: any[], filters: any[], tables: Array<any>,
    joinType: string, valueListJoins: Array<any>, schema: string, database: string, sortedFilters?: any[]): string {
    if (schema === 'null' || schema === '') {
      schema = 'public';
    }

    const selectColumns = this.getSourceFieldsColumns([origin, ...dest]);
    if (selectColumns.length === 0) return '';

    let myQuery = `SELECT ${selectColumns.join(', ')} \n`;
    let o = tables.filter(table => table.name === origin).map(table => { return table.query ? this.cleanViewString(table.query) : table.name })[0];
    let vista = tables.filter(table => table.name === origin).map(table => { return table.query ? true : false })[0];
    if (vista) { // Es una vista. NO la pongo entre comillas
      myQuery += `FROM ${o}`;
    } else { // Es una tabla. La pongo entre comillas
      myQuery += `FROM "${schema}"."${o}"`;
    }

    // JOINS
    let joinString: any[];
    let alias: any;
    if (this.queryTODO.joined) { /** si es modo arbol */
      const responseJoins = this.setJoins(joinTree, joinType, schema, valueListJoins);
      joinString = responseJoins.joinString;
      alias = responseJoins.aliasTables;
    } else {
      joinString = this.getJoins(joinTree, dest, tables, joinType, valueListJoins, schema);
    }

    joinString.forEach(x => {
      myQuery = myQuery + '\n' + x;
    });

    // WHERE
    if (Array.isArray(sortedFilters) && sortedFilters.length !== 0) {
      myQuery += this.getSortedFilters(sortedFilters, filters);
    } else {
      myQuery += this.getFilters(filters);
    }

    myQuery += `\nlimit ${PgBuilderService.SOURCE_FIELDS_ROW_LIMIT}`;

    if (alias) {
      for (const key in alias) {
        myQuery = myQuery.split(key).join(`"${alias[key]}"`);
      }
    }

    return myQuery;
  }

  public getFilters(filters ) {
    if (this.permissions.length > 0) {
      this.permissions.forEach(permission => { filters.push(permission); });
    }
    if (filters.length) {

      let equalfilters = this.getEqualFilters(filters);
      filters = filters.filter(f => !equalfilters.toRemove.includes(f.filter_id));
      let filtersString = `\nwhere 1 = 1 `;

      filters.forEach(f => {

        const column = this.findColumn(f.filter_table, f.filter_column);
        const colname = this.getFilterColname(column);
        if (['not_null', 'not_null_nor_empty', 'null_or_empty'].includes(f.filter_type)) {
          filtersString += '\nand ' + this.filterToString(f);
        } else {
          let nullValueIndex = f.filter_elements[0].value1.indexOf(null);
          if (nullValueIndex != - 1) {
            if (f.filter_elements[0].value1.length === 1) {
              /* puedo haber escogido un nulo en la igualdad */
              if (f.filter_type == '=') {
                filtersString += `\nand ${colname}  is null `;
              } else {
                filtersString += `\nand ${colname}  is not null `;
              }
            } else {
              if (f.filter_type == '=') {
                filtersString += `\nand (${this.filterToString(f )} or ${colname}  is null) `;
              } else {
                filtersString += `\nand (${this.filterToString(f )} or ${colname}  is not null) `;
              }
            }
          } else {
            filtersString += '\nand ' + this.filterToString(f);
          }
        }
      });

      /**Allow filter ranges */
      filtersString = this.mergeFilterStrings(filtersString, equalfilters );
      return filtersString;
    } else {
      return '';
    }
  }

  public getSortedFilters(sortedFilters: any[], filters: any[]): any {

    if (filters.length === 0) { return ''; }

    // Push permissions as regular filters
    if (this.permissions.length > 0) {
      this.permissions.forEach(permission => { filters.push(permission); });
    }

    // Adding valueListSource to sortedFilters items
    filters.forEach((filter: any) => {
      if (filter.valueListSource !== undefined && filter.valueListSource !== null && filter.filter_id !== 'is_null') {
        const sf = sortedFilters.find((e: any) => e.filter_id === filter.filter_id);
        if (sf) sf.valueListSource = filter.valueListSource;
      }
    });

    // Order by y-axis
    sortedFilters.sort((a: any, b: any) => a.y - b.y);

    // Remove empty global filters and adjust positions
    const nullSortedFilters = sortedFilters.filter((f: any) => ((f.isGlobal === true) && (f.filter_elements[0].value1.length === 0)));
    if (nullSortedFilters.length !== 0) {
      nullSortedFilters.sort((a: any, b: any) => a.y - b.y);
      nullSortedFilters.forEach(element => {
        for (let i = element.y + 1; i < sortedFilters.length; i++) {
          if (element.x < sortedFilters[i].x) { sortedFilters[i].x -= 1; } else { break; }
        }
      });
      const newSortedFilters = sortedFilters.filter((f: any) => !((f.isGlobal === true) && (f.filter_elements[0].value1.length === 0)));
      newSortedFilters.forEach((f, i) => f.y = i);
      sortedFilters = _.cloneDeep(newSortedFilters);
    }

    // Handle null_or_empty and is_null special cases
    filters.forEach(filter => {
      if (filter.isGlobal && (filter.filter_type === 'null_or_empty') && (filter.filter_elements[0].value1[0] === 'emptyString')) {
        const sf = sortedFilters.find(s => s.filter_id === filter.filter_id);
        if (sf) { sf.filter_type = 'null_or_empty'; sf.filter_elements = []; }
      }
      if (filter.filter_id === 'is_null') {
        const sf = sortedFilters.find(s => s.filter_id === filter.source_filter_id);
        if (sf) {
          sf.sqlOptional = '';
          if (filter.valueListSource === undefined) {
            sf.sqlOptional += `"${filter.filter_table}"."${filter.filter_column}" is null or "${filter.filter_table}"."${filter.filter_column}" = '' or`;
            sf.filter_elements[0].value1 = sf.filter_elements[0].value1.filter((e: any) => e !== 'emptyString');
          } else {
            sf.sqlOptional += `"${filter.valueListSource.target_table}"."${filter.valueListSource.target_id_column}" is null or "${filter.valueListSource.target_table}"."${filter.valueListSource.target_id_column}" = '' or`;
            sf.filter_elements[0].value1 = sf.filter_elements[0].value1.filter((e: any) => e !== 'emptyString');
          }
        }
      }
    });

    // Handle computed fields
    filters.forEach(filter => {
      if (filter.computed_column === 'computed') {
        const match = sortedFilters.find(s => s.filter_id === filter.filter_id);
        if (match) { match.computed_column = 'computed'; match.SQLexpression = filter.SQLexpression; }
      }
    });

    let stringQuery = '\nwhere ';

    function cadenaRecursiva(item: any) {
      const { y, x, filter_table, filter_column, filter_type, filter_column_type, filter_elements, valueListSource, sqlOptional, computed_column, SQLexpression } = item;

      let filter_type_value = filter_type === 'not_in' ? 'not in' : filter_type === 'not_like' ? 'not ilike' : filter_type === 'like' ? 'ilike' : filter_type;

      let filter_elements_value = '';
      if (filter_elements.length === 0) {
        if (filter_type === 'not_null') filter_type_value = 'is not null';
        if (filter_type === 'not_null_nor_empty') filter_type_value = 'is not null and';
        if (filter_type === 'null_or_empty') filter_type_value = 'is null or';
      } else {
        if (filter_elements[0].value1.length === 1) {
          if (filter_column_type === 'text') {
            filter_elements_value = (filter_type === 'in' || filter_type === 'not_in')
              ? `('${filter_elements[0].value1[0]}')`
              : `'${filter_type === 'like' || filter_type === 'not_like' ? '%' : ''}${filter_elements[0].value1[0]}${filter_type === 'like' || filter_type === 'not_like' ? '%' : ''}'`;
          }
          if (filter_column_type === 'numeric') {
            filter_elements_value = filter_type === 'between'
              ? ` ${Number(filter_elements[0].value1[0])} and ${Number(filter_elements[1]?.value2?.[0])}`
              : (filter_type === 'in' || filter_type === 'not_in') ? `(${filter_elements[0].value1[0]})` : `${filter_elements[0].value1[0]}`;
          }
          if (filter_column_type === 'date') {
            filter_elements_value = filter_type === 'between'
              ? ` TO_DATE('${filter_elements[0].value1[0]}','YYYY-MM-DD') and TO_DATE('${filter_elements[1]?.value2?.[0]} 23:59:59','YYYY-MM-DD HH24:MI:SS')`
              : (filter_type === 'in' || filter_type === 'not_in') ? `(TO_DATE('${filter_elements[0].value1[0]}','YYYY-MM-DD'))` : `TO_DATE('${filter_elements[0].value1[0]}','YYYY-MM-DD')`;
          }
        } else {
          filter_elements_value = '(';
          const vals = filter_elements[0].value1;
          if (filter_column_type === 'text' || filter_column_type === undefined) {
            vals.forEach((e: any, i: number) => { filter_elements_value += `'${e}'${i === vals.length - 1 ? ')' : ','}`; });
          } else if (filter_column_type === 'numeric') {
            vals.forEach((e: any, i: number) => { filter_elements_value += `${e}${i === vals.length - 1 ? ')' : ','}`; });
          } else if (filter_column_type === 'date') {
            vals.forEach((e: any, i: number) => { filter_elements_value += `TO_DATE('${e}','YYYY-MM-DD')${i === vals.length - 1 ? ')' : ','}`; });
          }
        }
      }

      const validador = (valueListSource !== undefined && valueListSource !== null);
      const tbl = validador ? valueListSource.target_table : filter_table;
      const col = validador ? valueListSource.target_description_column : filter_column;

      let resultado = computed_column === 'computed'
        ? `${['null_or_empty', 'not_null_nor_empty'].includes(filter_type) || (filter_type === 'in' && sqlOptional !== undefined) ? ' (' : ''} ${sqlOptional ?? ''} (${SQLexpression}) ${filter_type_value}${filter_elements_value}`
        : `${['null_or_empty', 'not_null_nor_empty'].includes(filter_type) || (filter_type === 'in' && sqlOptional !== undefined) ? ' (' : ''} ${sqlOptional ?? ''} "${tbl}"."${col}" ${filter_type_value}${filter_elements_value}`;

      if (filter_type === 'not_null_nor_empty') {
        resultado += computed_column === 'computed' ? ` (${SQLexpression}) != '')` : ` "${tbl}"."${col}" != '')`;
      }
      if (filter_type === 'null_or_empty') {
        resultado += computed_column === 'computed' ? ` (${SQLexpression}) = '')` : ` "${tbl}"."${col}" = '')`;
      }
      if (filter_type === 'in' && sqlOptional !== undefined) resultado += ' )';

      let elementosHijos: any[] = [];
      for (let n = y + 1; n < sortedFilters.length; n++) {
        if (sortedFilters[n].x === x) break;
        if (y < sortedFilters[n].y && sortedFilters[n].x === x + 1) elementosHijos.push(sortedFilters[n]);
      }

      const itemGenerico = sortedFilters.find((i: any) => i.y === y + 1);
      if (elementosHijos.length > 0) {
        const variableSpace = '            '.repeat(x + 1);
        let hijosCadena = '';
        elementosHijos.map(h => cadenaRecursiva(h)).forEach((hijo, idx) => {
          hijosCadena += hijo;
          if (idx < elementosHijos.length - 1) hijosCadena += ` \n ${variableSpace} ${elementosHijos[idx + 1].value.toUpperCase()} `;
        });
        resultado = `(${resultado} \n ${variableSpace} ${itemGenerico.value.toUpperCase()} (${hijosCadena}))`;
      }
      return resultado;
    }

    let itemsString = '( ';
    for (let r = 0; r < sortedFilters.length; r++) {
      if (sortedFilters[r].x === 0) {
        itemsString += (r === 0 ? '' : ' ' + sortedFilters[r].value.toUpperCase() + ' ') + sortedFilters.filter((e: any) => e.y === r).map(cadenaRecursiva)[0] + '\n';
      }
    }
    itemsString += ' )';
    stringQuery += itemsString;
    return stringQuery;
  }

  public getJoins(joinTree: any[], dest: any[], tables: Array<any>, joinType: string, valueListJoins:Array<any> , schema: string) {
    if (schema === 'null' || schema === '') {
      schema = 'public';
    }

    let joins = [];
    let joined = [];
    let joinString = [];
    let myJoin = joinType;

    for (let i = 0; i < dest.length; i++) {
      let elem = joinTree.find(n => n.name === dest[i]);
      let tmp = [];
      elem.path.forEach(parent => {
        tmp.push(parent);
      });
      tmp.push(elem.name);
      joins.push(tmp);
    }
    


    joins.forEach(e => {
      for (let i = 0; i < e.length - 1; i++) {
        let j = i + 1;
        if (!joined.includes(e[j])) {

          let joinColumns = this.findJoinColumns(e[j], e[i]);

          /**T can be a table or a custom view, if custom view has a query  */
          let t = tables.filter(table => table.name === e[j]).map(table => { return table.query ? this.cleanViewString(table.query) : table.name })[0];
          let view =  tables.filter(table => table.name === e[j]).map(table => { return table.query ? true : false})[0];
          if( valueListJoins.includes(e[j])   ){
            myJoin = 'left'; // Si es una tabla que ve del multivaluelist aleshores els joins son left per que la consulta tingui sentit.
          }else{
            myJoin = joinType; 
          }
          //Version compatibility string//array
          if (typeof joinColumns[0] === 'string') {
            if(!view){
              //Si no es una vista
              // pero también puede ser que sea una columna calculada...
               if(joinColumns[2] && joinColumns[2] === 'source' ){
                // si la columna calculada es el source
                 joinString.push(` ${myJoin} join "${schema}"."${t}" on  ${joinColumns[1]} = "${schema}"."${e[i]}"."${joinColumns[0]}"`);
              }else  if(joinColumns[2] && joinColumns[2] === 'target' ){
                // si la columna calculada es el target
                 joinString.push(` ${myJoin} join "${schema}"."${t}" on "${schema}"."${e[j]}"."${joinColumns[1]}" = ${joinColumns[0]} `);
              }else{
                  // Si no es una columna calculada              
                joinString.push(` ${myJoin} join "${schema}"."${t}" on "${schema}"."${e[j]}"."${joinColumns[1]}" = "${schema}"."${e[i]}"."${joinColumns[0]}"`);
              }

            }else{
              //Si es una vista
              joinString.push(` ${myJoin} join ${t} on  "${e[j]}"."${joinColumns[1]}" = "${e[i]}"."${joinColumns[0]}"`);
            }
            
          }
          else {

            if(!view){
              //Si no es una vista
              let join = ` ${myJoin} join "${schema}"."${t}" on`;
              joinColumns[0].forEach((_, x) => {
              // pero también puede ser que sea una columna calculada 
              if(joinColumns[2] && joinColumns[2] === 'source' ){
                // Si la columna calculada es el source
                 join += `  ${joinColumns[1][x]}  =  "${schema}"."${e[i]}"."${joinColumns[0][x]}" and`
              }else  if(joinColumns[2] && joinColumns[2] === 'target' ){
                // Si la columna calculada es el source
                 join += `  "${schema}"."${e[j]}"."${joinColumns[1][x]}" =  ${joinColumns[0][x]} and`
              }else{
                 // Si no es una columna calculada         
                join += `  "${schema}"."${e[j]}"."${joinColumns[1][x]}" =  "${schema}"."${e[i]}"."${joinColumns[0][x]}" and`
              } 
              });
              join = join.slice(0, join.length - 'and'.length);
              joinString.push(join);
            }else{
              //Si es una vista
              //Si tienes que hacer columnas calculadas hazlas en la vista ;)
              let join = ` ${myJoin} join  ${t}  on`;
              joinColumns[0].forEach((_, x) => {
                join += `  "${e[j]}"."${joinColumns[1][x]}" =  "${e[i]}"."${joinColumns[0][x]}" and`
              });
              join = join.slice(0, join.length - 'and'.length);
              joinString.push(join);
            }



          }
          joined.push(e[j]);
        }
      }
    });

    return joinString;
  }

  public setJoins(joinTree: any[], joinType: string, schema: string, valueListJoins: string[]) {
    // Si no se especifica un esquema, se utiliza 'public' por defecto
    if (!schema || schema === 'null') {
      schema = 'public';
    }

    // Inicialización de variables
    const joinExists = new Set();
    const aliasTables = {};
    const joinString = [];
    const targetTableJoin = [];

    for (const join of joinTree) {

      // División de las partes de la join
      const sourceLastDotInx = join[0].lastIndexOf('.');
      // sourceTableAlias === join relation table_id
      const [sourceTable, sourceColumn] = [join[0].substring(0, sourceLastDotInx), join[0].substring(sourceLastDotInx + 1)];
      const [targetTable, targetColumn] = join[1].split('.');

      // Construcción de las partes de la join
      let sourceJoin = `"${sourceTable}"."${sourceColumn}"`;
      let targetJoin = `"${targetTable}"."${targetColumn}"`;

      // Si la join no existe ya, se añade
      if (!joinExists.has(`${sourceJoin}=${targetJoin}`)) {
          joinExists.add(`${sourceJoin}=${targetJoin}`);


          let aliasSource;
          if (sourceJoin.split('.')[0] == targetJoin.split('.')[0]) {
              aliasSource = `"${sourceTable}.${sourceColumn}"`;
          }
          
          // Construcción de los alias
          let alias = `"${targetTable}.${targetColumn}.${sourceColumn}"`;

          if (aliasSource) {
              alias = aliasSource;
          }

          aliasTables[alias] = targetTable;
          // aliasTables[sourceJoin] = targetTable;

          let aliasTargetTable: string;
          // targetTable and sourceTable can be the same table (autorelation)
          if (targetTableJoin.includes(targetTable) || targetTable == sourceTable) {
              // aliasTargetTable = `${targetTable}${targetTableJoin.indexOf(targetTable)}`;
              aliasTargetTable = `${targetTable}${sourceColumn}`;
              aliasTables[alias] = aliasTargetTable;
          }

          let joinStr: string;

          joinType = valueListJoins.includes(targetTable) ? 'LEFT' : joinType;


          if (aliasTargetTable) {
              targetJoin = `"${aliasTargetTable}"."${targetColumn}"`;
              joinStr = `${joinType} JOIN "${targetTable}" "${aliasTargetTable}" ON  ${sourceJoin}  =  ${targetJoin} `;
          } else {
              joinStr = `${joinType} JOIN "${targetTable}" ON  ${sourceJoin} = ${targetJoin} `;
          }

          // Si la join no se ha incluido ya, se añade al array
          if (!joinString.includes(joinStr)) {
              targetTableJoin.push(aliasTargetTable || targetTable);
              joinString.push(joinStr);
          }
      }
  }

    return {
      joinString,
      aliasTables
    };
  }

  private getDateFormat(SQLexpression: string, fomrat: string): string {
    let result = '';
    switch (fomrat) {
      case 'year': result = `to_char( ${SQLexpression} , 'YYYY')`;
        break;
      case 'quarter': result = `to_char( ${SQLexpression} , 'YYYY-"Q"Q') `;
        break;
      case 'month': result = `to_char( ${SQLexpression} , 'YYYY-MM')`;
        break;
      case 'week': result = `to_char( ${SQLexpression} , 'IYYY-IW')`;
        break;
      case 'day': result = `to_char( ${SQLexpression} , 'YYYY-MM-DD')`;
        break;
      case 'week_day': result = `EXTRACT(ISODOW FROM  ${SQLexpression} ) `;
        break;
      case 'day_hour': result = `to_char( ${SQLexpression} , 'YYYY-MM-DD HH')  `;
        break;
      case 'day_hour_minute': result = `to_char( ${SQLexpression} , 'YYYY-MM-DD HH:MI')  `;
        break;
      case 'timestamp': result = `to_char( ${SQLexpression} , 'YYYY-MM-DD HH:MI:SS')`;
        break;
      default: result = `to_char( ${SQLexpression} , 'YYYY-MM-DD')`;
        break;
    }

    return result;
  }


  public getSeparedColumns(origin: string, dest: string[]) {
    const columns = [];
    const grouping = [];

    this.queryTODO.fields.forEach(el => {
      el.order !== 0 && el.table_id !== origin && !dest.includes(el.table_id) ? dest.push(el.table_id) : false;


      let table_column;

      if (el.autorelation && !el.valueListSource && !this.queryTODO.forSelector ) {
        table_column = `"${el.joins[el.joins.length-1][0]}"."${el.column_name}"`;
      } else {
        table_column = `"${el.table_id}"."${el.column_name}"`;
      }



      let whatIfExpression = '';
      if (el.whatif_column) whatIfExpression = `${el.whatif.operator} ${el.whatif.value}`;

      el.minimumFractionDigits = el.minimumFractionDigits || 0;


      // Aqui se manejan las columnas calculadascount_nulls
      if (el.computed_column === 'computed') {
        if(el.column_type=='text' || el.column_type=='html'  ){
          if(el.aggregation_type === 'none') { columns.push(` ${el.SQLexpression} as "${el.display_name}"`);}
          else if(el.aggregation_type === 'count_distinct') {columns.push(` count( distinct ${el.SQLexpression} ) as "${el.display_name}"`);}
          else {columns.push(` ${el.aggregation_type}(${el.SQLexpression}) as "${el.display_name}"`);}
        }else if(el.column_type=='numeric'){
          if(el.aggregation_type === 'none') { columns.push(` cast( ${el.SQLexpression} ${whatIfExpression} as numeric(32,${el.minimumFractionDigits}))   as "${el.display_name}"`);}
          else if(el.aggregation_type === 'count_distinct') { columns.push(` cast( count( distinct( ${el.SQLexpression} ${whatIfExpression})) as numeric(32,${el.minimumFractionDigits}))   as "${el.display_name}"`);}
          else {columns.push(` cast( ${el.aggregation_type}(${el.SQLexpression} ${whatIfExpression}) as numeric(32,${el.minimumFractionDigits}))   as "${el.display_name}"`);}
        }else if(el.column_type=='date'){
          if(el.aggregation_type === 'none') { columns.push(` ${this.getDateFormat(el.SQLexpression, el.format) } as "${el.display_name}"`);}
          else if(el.aggregation_type === 'count_distinct') { columns.push(` count( distinct ${this.getDateFormat(el.SQLexpression, el.format) }) as "${el.display_name}"`);}
          else { columns.push(` ${el.aggregation_type}(${this.getDateFormat(el.SQLexpression, el.format) }) as "${el.display_name}"`);}
        }else if(el.column_type=='coordinate'){
          if(el.aggregation_type === 'none') { columns.push(` ${el.SQLexpression} as "${el.display_name}"`);}
          else if(el.aggregation_type === 'count_distinct') { columns.push(` count( distinct ${el.SQLexpression}) as "${el.display_name}"`);}
          else {columns.push(` ${el.aggregation_type}(${el.SQLexpression}) as "${el.display_name}"`);}
        }
         // GROUP BY
        if (el.column_type === 'date') {
           grouping.push(this.getDateFormat(el.SQLexpression, el.format) );
        } else {
          if( el.aggregation_type === 'none' && el.column_type != 'numeric') {
            grouping.push(` (${el.SQLexpression}) `);
          }
        }
        
      }else {

        if (el.aggregation_type !== 'none') {

          if (el.aggregation_type === 'count_distinct') {
            columns.push(`ROUND(count(distinct ${table_column})::numeric ${whatIfExpression}  , ${el.minimumFractionDigits})::float as "${el.display_name}"`);
          } else {
            columns.push(`ROUND(${el.aggregation_type}(${table_column})::numeric ${whatIfExpression} , ${el.minimumFractionDigits})::float as "${el.display_name}"`);
          }


        } else {
          if (el.column_type === 'numeric') {
            columns.push(`ROUND(${table_column}::numeric, ${el.minimumFractionDigits})::float ${whatIfExpression} as "${el.display_name}"`);
          } else if (el.column_type === 'date') {
             columns.push( this.getDateFormat(table_column, el.format)  + ` as "${el.display_name}"`);
          } else {
            columns.push(`${table_column} as "${el.display_name}"`);
          }
          
          // GROUP BY
          if (el.column_type === 'date') {
            grouping.push(this.getDateFormat(table_column, el.format) );
          } else {
            //  Si es una única columna numérica no se agrega.
            if(  this.queryTODO.fields.length > 1  ||  el.column_type != 'numeric'  ||  // las columnas numericas que no se agregan
               ( el.column_type == 'numeric'  && el.aggregation_type == 'none' ) ){ // a no ser que se diga que no se agrega
                grouping.push(`${table_column}`);
            }
          }
        }
      }
    });
    return [columns, grouping];
  }

  /**
   * 
   * @param filterObject 
   * @returns filter to string.  
   */
  public filterToString(filterObject: any ) {

    const column = this.findColumn(filterObject.filter_table, filterObject.filter_column);
    if (!column.hasOwnProperty('minimumFractionDigits')) {
      column.minimumFractionDigits = 0;
    }
    const colname=this.getFilterColname(column);
    let colType = column.column_type;

    if( filterObject.filter_dynamic == true){
        colType = 'dynamic';
    }


    switch (this.setFilterType(filterObject.filter_type)) {
      case 0:
        if (filterObject.filter_type === '!=') { filterObject.filter_type = '<>' }
        if (filterObject.filter_type === 'like') {
          return `${colname}  ${'ilike'} '%${filterObject.filter_elements[0].value1}%' `;
        }
        if (filterObject.filter_type === 'not_like') {
          filterObject.filter_type = 'not like'
          return `${colname}  ${filterObject.filter_type} '%${filterObject.filter_elements[0].value1}%' `;
        }
        if (colType === 'date') {
          const dateFilter = this.dateFilterToString(filterObject, colname, colType);
          if (dateFilter !== undefined) return dateFilter;
        }
        return `${colname}  ${filterObject.filter_type} ${this.processFilter(filterObject.filter_elements[0].value1, colType)} `;
      case 1:
        if (filterObject.filter_type === 'not_in') { filterObject.filter_type = 'not in' }
        if (colType === 'date') {
          const dateFilter = this.dateFilterToString(filterObject, colname, colType);
          if (dateFilter !== undefined) return dateFilter;
        }
        return `${colname}  ${filterObject.filter_type} (${this.processFilter(filterObject.filter_elements[0].value1, colType)}) `;
      case 2:
        if (filterObject.filter_type === 'not_between') { filterObject.filter_type = 'not between' }
        return `${colname}  ${filterObject.filter_type}
                        ${this.processFilter(filterObject.filter_elements[0].value1, colType)} and ${this.processFilterEndRange(filterObject.filter_elements[1].value2, colType)}`;
      case 3:
        return `${colname} is not null`;
      case 5:
        return colType === 'text'
          ? `(${colname} is not null and ${colname} != '')`
          : `${colname} is not null`;
      case 6:
        return colType === 'text'
          ? `(${colname} is null or ${colname} = '')`
          : `${colname} is null`;
    }
  }

  /**
   * 
   * @param column 
   * @returns coumn name in string mode for filtering. 
   */
  public getFilterColname(column: any){
    let colname:String ;
    if( column.computed_column == 'no'  || ! column.hasOwnProperty('computed_column') ){
        colname =  `"${column.table_id}"."${column.column_name}"` ;
   }else{
      if(column.column_type == 'numeric'){
        colname = `ROUND(  CAST( ${column.SQLexpression}  as numeric)  , ${column.minimumFractionDigits})`;
      }else{
        colname = `  ${column.SQLexpression}  `;
      }
    }
    return colname;
  }
  

    /**
   * 
   * @param filterObject 
   * @returns clausula having en un string.  
   */
  public getHavingFilters(filters ) {
    if (filters.length) {
      let filtersString = `\nhaving 1=1 `;
      filters.forEach(f => {
        const column = this.findHavingColumn(f);
        const colname = this.getHavingColname(column);

        if (['not_null', 'not_null_nor_empty', 'null_or_empty'].includes(f.filter_type)) {
          filtersString += '\nand ' + this.havingToString(f);
        } else {
          /* Control de nulos... se genera la consutla de forma diferente */
          let nullValueIndex = f.filter_elements[0].value1.indexOf(null);
          if (nullValueIndex != - 1) {
            if (f.filter_elements[0].value1.length === 1) {
              /* puedo haber escogido un nulo en la igualdad */
              if (f.filter_type == '=') {
                filtersString += `\nand ${colname}  is null `;
              } else {
                filtersString += `\nand ${colname}  is not null `;
              }
            } else {
              if (f.filter_type == '=') {
                filtersString += `\nand (${this.havingToString(f)} or ${colname}  is null) `;
              } else {
                filtersString += `\nand (${this.havingToString(f)} or ${colname}  is not null) `;
              }
            }
          } else {
            filtersString += '\nand ' + this.havingToString(f);
          }
        }
      });
      return filtersString;
    } else {
      return '';
    }
  }

  /**
   * 
   * @param column 
   * @returns coumn name in string mode for having. 
   */
public getHavingColname(column: any){
  let colname:String  ;
  if( column.computed_column === 'no'  || ! column.hasOwnProperty('computed_column')   ){
    // A HAVING filter on a column outside the query's own aggregated fields carries no
    // aggregation_type; wrapping it in an aggregate ROUND would emit "ROUND( undefined (...))".
    colname = (!column.aggregation_type || column.aggregation_type === 'none')
      ? `"${column.table_id}"."${column.column_name}"`
      : `ROUND( ${column.aggregation_type} ("${column.table_id}"."${column.column_name}")::numeric, ${column.minimumFractionDigits})::float` ;
  }else{
    if(column.column_type == 'numeric'){
      colname = `ROUND(   ${column.SQLexpression}  as numeric)  , ${column.minimumFractionDigits})::float`;
    }else{
      colname = `  ${column.SQLexpression}  `;
    }
  }
  return colname;
}


  /**
   * 
   * @param filterObject 
   * @returns having filters  to string. 
   */
  public havingToString(filterObject: any) {
    const column = this.findHavingColumn(filterObject);

    if (!column.hasOwnProperty('minimumFractionDigits')) {
      column.minimumFractionDigits = 0;
    }
    const  colname = this.getHavingColname(column) ;

    let colType = column.column_type;

    switch (this.setFilterType(filterObject.filter_type)) {
      case 0:
        if (filterObject.filter_type === '!=') { filterObject.filter_type = '<>' }
        if (filterObject.filter_type === 'like') {
          return `${colname}  ${'ilike'} '%${filterObject.filter_elements[0].value1}%' `;
        }
        if (filterObject.filter_type === 'not_like') {
          filterObject.filter_type = 'not like'
          return `${colname}  ${filterObject.filter_type} '%${filterObject.filter_elements[0].value1}%' `;
        }
        if (colType === 'date') {
          const dateFilter = this.dateFilterToString(filterObject, colname, colType);
          if (dateFilter !== undefined) return dateFilter;
        }
        return `${colname}  ${filterObject.filter_type} ${this.processFilter(filterObject.filter_elements[0].value1, colType)} `;
      case 1:
        if (filterObject.filter_type === 'not_in') { filterObject.filter_type = 'not in' }
        if (colType === 'date') {
          const dateFilter = this.dateFilterToString(filterObject, colname, colType);
          if (dateFilter !== undefined) return dateFilter;
        }
        return `${colname}  ${filterObject.filter_type} (${this.processFilter(filterObject.filter_elements[0].value1, colType)}) `;
      case 2:
        if (filterObject.filter_type === 'not_between') { filterObject.filter_type = 'not between' }
        return `${colname}  ${filterObject.filter_type}
                        ${this.processFilter(filterObject.filter_elements[0].value1, colType)} and ${this.processFilterEndRange(filterObject.filter_elements[1].value2, colType)}`;
      case 3:
        return `${colname} is not null`;
      case 5:
        return colType === 'text'
          ? `(${colname} is not null and ${colname} != '')`
          : `${colname} is not null`;
      case 6:
        return colType === 'text'
          ? `(${colname} is null or ${colname} = '')`
          : `${colname} is null`;
    }
  }


  /**
   * 
   * @param filter  filter element
   * @param columnType  column  type
   * @returns firght side of the filter
   */

  public processFilter(filter: any, columnType: string) {
    filter = filter.map(elem => {
      if (elem === null || elem === undefined) return 'ihatenulos';
      else return elem;
    });
    if (!Array.isArray(filter)) {
      switch (columnType) {
        case 'text': return `'${filter}'`;
        case 'html': return `'${filter}'`;
        case 'numeric': return filter;
        case 'dynamic': return filter;
        case 'date': return `to_date('${filter}','YYYY-MM-DD')`
      }
    } else {
      let str = '';
      filter.forEach(value => {
        const tail = columnType === 'date'
          ? `to_date('${value}','YYYY-MM-DD')`
          : ['numeric', 'dynamic'].includes(columnType) ? value : `'${String(value).replace(/'/g, "''")}'`;
        str = str + tail + ','
      });

      // En el cas dels filtres de seguretat si l'usuari no pot veure res....
      filter.forEach(f => {
        if(f == '(x => None)'){
          switch (columnType) {
            case 'text': str = `'(x => None)'  `;   break; 
            case 'html': str = `'(x => None)'  `;   break; 
            case 'numeric': str =  'null  ';   break; 
            case 'date': str =  `to_date('4092-01-01','YYYY-MM-DD')  `;   break; 
          }
        }
      });
      
      return str.substring(0, str.length - 1);
    }
  }


  
    /** this funciton is done to get the end of a date time range 2010-01-01 23:59:59 */
    public processFilterEndRange(filter: any, columnType: string) {
    filter = filter.map(elem => {
      if (elem === null || elem === undefined) return 'ihatenulos';
      else return elem;
    });
    if (!Array.isArray(filter)) {
      switch (columnType) {
        case 'text': return `'${filter}'`;
        case 'html': return `'${filter}'`;
        case 'numeric': return filter;
        case 'date': return `to_timestamp('${filter} 23:59:59','YYYY-MM-DD  HH24:MI:SS')`
      }
    } else {
      let str = '';
      filter.forEach(value => {
        const tail = columnType === 'date'
          ? `to_timestamp('${value} 23:59:59','YYYY-MM-DD  HH24:MI:SS')`
          : columnType === 'numeric' ? value : `'${String(value).replace(/'/g, "''")}'`;
        str = str + tail + ','
      });
      return str.substring(0, str.length - 1);
    }
  }



  buildPermissionJoin(origin: string, joinStrings: string[], permissions: any[], schema?: string) {
    if (schema) {
      origin = `${schema}.${origin}`;
    }
    let joinString = `( SELECT ${origin}.* from ${origin} `;
    joinString += joinStrings.join(' ') + ' where ';
    permissions.forEach(permission => {
      joinString += ` ${this.filterToString(permission )} and `
    });
    return `${joinString.slice(0, joinString.lastIndexOf(' and '))} )  `;
  }


  sqlQuery(query: string, filters: any[], filterMarks: string[]): string {
    //Get cols present in filters
    const colsInFilters = [];

    filters.forEach((filter, i) => {
      // Prefer the column name carried by the formatted filter; fall back to parsing the SQL fragment.
      let col = filter.col;
      if (!col) {
        const firstToken = (filter.string || '').trim().split(/\s+/)[0] || '';
        col = firstToken.slice(firstToken.lastIndexOf('.') + 1).replace(/[`"\[\]]/g, '');
      }
      colsInFilters.push({ col: col, index: i });
    });

    filterMarks.forEach((mark, i) => {

      let subs = mark.split('').slice(filterMarks[0].indexOf('{') + 1, mark.indexOf('}') - mark.indexOf('$')).join('');
      let col = subs.slice(subs.indexOf('.') + 1);
      let arr = [];

      if (!colsInFilters.map(f => f.col.toUpperCase().trim()).includes(col.toUpperCase().trim())) {
        arr.push(`${subs}::varchar ilike '%'`);

      } else {
        const index = colsInFilters.filter(f => f.col.toUpperCase().trim() === col.toUpperCase().trim()).map(f => f.index)[0];
        arr = filters[index].string.split(' ');
        arr[0] = subs;
      }
      query = query.replace(mark, arr.join(' '));
    });

    return query;
  }

  parseSchema(tables: string[], schema: string) {
    const output = [];
    const reg = new RegExp(/[".\[\]]/, "g");
    tables.forEach(table => {
      table = table.replace(schema, '')
      table = table.replace(reg, '')
      output.push(table);

    });
    return output;
  }

  /** Quotes the alias of a model view "(SELECT ...) as name" (double quotes). Unrecognized text is returned unchanged. */
  private cleanViewString(query: string) {
    const view = this.parseViewQuery(query);
    return view ? `${view.body} as "${view.alias}" ` : query;
  }
}


