import { EdaQueryParams, QueryBuilderService } from '../query-builder.service';
import * as _ from 'lodash';


export class ClickHouseBuilderService extends QueryBuilderService {

      /** esto se usa para las consultas que hacemos a bbdd para generar el modelo */
      public simpleQuery(columns: string[], origin: string, view: boolean) {
    
        const schema = this.dataModel.ds.connection.schema;
        if (schema && !view) {
            origin = `\`${schema}\`.\`${origin}\``;
        }
        return `SELECT DISTINCT ${columns.join(', ')} \nFROM ${origin}`;
    }

  public analizedQuery(params: EdaQueryParams) {
    const { fields, tables, origin, dest, joinTree, filters, joinType, valueListJoins } = params;

    const fromTable = tables.filter(t => t.name === origin).map(t => t.query ? this.cleanViewString(t.query) : t.name)[0];

    const generateQuery = () => {
      let myQuery = `FROM \`${fromTable}\``;

      let joinString: any[];
      let alias: any;
      if (this.queryTODO.joined) {
        const responseJoins = this.setJoins(joinTree, joinType, '', valueListJoins);
        joinString = responseJoins.joinString;
        alias = responseJoins.aliasTables;
      } else {
        joinString = this.getJoins(joinTree, dest, tables, joinType, valueListJoins, '');
      }

      joinString.forEach(x => { myQuery = myQuery + '\n' + x; });
      myQuery += this.getFilters(filters);

      if (alias) {
        for (const key in alias) {
          myQuery = myQuery.split(key).join(`\`${alias[key]}\``);
        }
      }
      return myQuery;
    };

    const countTablesInSQL = (query: string) => {
      const upper = query.toUpperCase();
      return (upper.match(/\bFROM\b/g) || []).length + (upper.match(/\bJOIN\b/g) || []).length;
    };

    const querys: any = {};
    const fromQuery = generateQuery();

    querys['general'] = [`SELECT '${countTablesInSQL(fromQuery)}' AS "count_tables"`];

    for (const col of fields) {
      const displayName = col.display_name;
      const table_column = `\`${col.table_id}\`.\`${col.column_name}\``;
      const mainQuery = `(SELECT ${table_column} ${fromQuery}) AS main`;

      querys[displayName] = [];

      // Source Table
      querys[displayName].push(`SELECT '${col.table_id}' AS source_table`);
      // COUNT
      querys[displayName].push(`SELECT COUNT(*) AS "count_rows" FROM \`${col.table_id}\``);

      if (col.column_type === 'text' || col.column_type === 'html') {
        // COUNT NULLS
        querys[displayName].push(`SELECT SUM(if(isNull(main.\`${col.column_name}\`), 1, 0)) AS "count_nulls" FROM ${mainQuery}`);
        // COUNT EMPTY
        querys[displayName].push(`SELECT SUM(if(main.\`${col.column_name}\` = '', 1, 0)) AS "count_empty" FROM ${mainQuery}`);
        // COUNT DISTINCT
        querys[displayName].push(`SELECT COUNT(DISTINCT main.\`${col.column_name}\`) AS "count_distinct" FROM ${mainQuery}`);
        // MostDuplicated
        querys[displayName].push(`
          SELECT arrayStringConcat(groupArray(label_count), ', ') AS most_duplicated
          FROM (
            SELECT concat(toString(main.\`${col.column_name}\`), ' (', toString(COUNT(main.\`${col.column_name}\`)), ')') AS label_count
            FROM ${mainQuery}
            GROUP BY main.\`${col.column_name}\`
            ORDER BY COUNT(main.\`${col.column_name}\`) DESC
            LIMIT 5
          ) sub
        `);
        // LeastDuplicated
        querys[displayName].push(`
          SELECT arrayStringConcat(groupArray(label_count), ', ') AS least_duplicated
          FROM (
            SELECT concat(toString(main.\`${col.column_name}\`), ' (', toString(COUNT(main.\`${col.column_name}\`)), ')') AS label_count
            FROM ${mainQuery}
            GROUP BY main.\`${col.column_name}\`
            ORDER BY COUNT(main.\`${col.column_name}\`) ASC
            LIMIT 5
          ) sub
        `);
      } else if (col.column_type === 'numeric') {
        // COUNT NULLS
        querys[displayName].push(`SELECT SUM(if(isNull(main.\`${col.column_name}\`), 1, 0)) AS "count_nulls" FROM ${mainQuery}`);
        // MAX
        querys[displayName].push(`SELECT MAX(main.\`${col.column_name}\`) AS "max" FROM ${mainQuery}`);
        // MIN
        querys[displayName].push(`SELECT MIN(main.\`${col.column_name}\`) AS "min" FROM ${mainQuery}`);
        // MODE
        querys[displayName].push(`
          WITH moda_counts AS (
            SELECT main.\`${col.column_name}\` AS mode_value, COUNT(*) AS frequency
            FROM ${mainQuery}
            GROUP BY main.\`${col.column_name}\`
            ORDER BY frequency DESC
            LIMIT 1
          )
          SELECT concat(toString(mode_value), ' (total: ', toString(frequency), ')') AS "mode"
          FROM moda_counts
        `);
        // AVG
        querys[displayName].push(`SELECT round(AVG(main.\`${col.column_name}\`), 3) AS "avg" FROM ${mainQuery}`);
        // MEDIAN
        querys[displayName].push(`SELECT quantile(0.5)(main.\`${col.column_name}\`) AS "median" FROM ${mainQuery}`);

      } else if (col.column_type === 'date') {
        // COUNT NULLS
        querys[displayName].push(`SELECT SUM(if(isNull(main.\`${col.column_name}\`), 1, 0)) AS "count_nulls" FROM ${mainQuery}`);
        // MAX
        querys[displayName].push(`SELECT formatDateTime(MAX(main.\`${col.column_name}\`), '%Y-%m-%d') AS "max" FROM ${mainQuery}`);
        // MIN
        querys[displayName].push(`SELECT formatDateTime(MIN(main.\`${col.column_name}\`), '%Y-%m-%d') AS "min" FROM ${mainQuery}`);

        const queryMonth = `
          WITH monthly_counts AS (
            SELECT formatDateTime(main.\`${col.column_name}\`, '%Y-%m') AS vmonth, COUNT(*) AS total
            FROM ${mainQuery}
            GROUP BY vmonth
          )
        `;
        // MEDIAN count by month
        querys[displayName].push(`${queryMonth} SELECT quantile(0.5)(total) AS median_count_bymonth FROM monthly_counts`);
        // MAX by month
        querys[displayName].push(`${queryMonth} SELECT concat(vmonth, ' (total: ', toString(total), ')') AS "max_bymonth" FROM monthly_counts ORDER BY total DESC LIMIT 1`);
        // MIN by month
        querys[displayName].push(`${queryMonth} SELECT concat(vmonth, ' (total: ', toString(total), ')') AS "min_bymonth" FROM monthly_counts ORDER BY total ASC LIMIT 1`);
      }
    }

    return querys;
  }

  public normalQuery(
    columns: string[], origin: string, dest: any[], joinTree: any[], grouping: any[],
    filters: any[], havingFilters: any[], tables: Array<any>, limit: number,
    joinType: string, groupByEnabled: boolean, valueListJoins: Array<any>,
    _schema: string, _database: string, forSelector: any, sortedFilters?: any[]
  ) {
    let o = tables.filter(t => t.name === origin).map(t => t.query ? this.cleanViewString(t.query) : t.name)[0];
    let vista = tables.filter(table => table.name === origin).map(table => { return table.query ? true: false })[0];
    let myQuery = `SELECT ${columns.join(', ')} \n`;

    if (vista) {
      myQuery += `FROM ${o}`;
    } else {
      myQuery += `FROM \`${o}\``;
    }

    /** SI ES UN SELECT PARA UN SELECTOR  VOLDRÉ VALORS ÚNICS */
    if (forSelector === true) {
      if (vista) {
        myQuery = `SELECT DISTINCT ${columns.join(', ')} \nFROM ${o}`;
      } else {
        myQuery = `SELECT DISTINCT ${columns.join(', ')} \nFROM \`${o}\``;
      }
    }

    // JOINS
    let joinString: any[];
    let alias: any;
    if (this.queryTODO.joined) {
      const responseJoins = this.setJoins(joinTree, joinType, '', valueListJoins);
      joinString = responseJoins.joinString;
      alias = responseJoins.aliasTables;
    } else {
      joinString = this.getJoins(joinTree, dest, tables, joinType, valueListJoins, '');
    }

    joinString.forEach(x => { myQuery = myQuery + '\n' + x; });

    // WHERE
    if (Array.isArray(sortedFilters) && sortedFilters.length !== 0) {
      myQuery += this.getSortedFilters(sortedFilters, filters);
    } else {
      myQuery += this.getFilters(filters);
    }

    // Compute resultSortingColumns before GROUP BY
    const sortingCols: any[] = this.queryTODO.resultSortingColumns ?? [];

    // GROUP BY — sorting columns first, then regular grouping (no duplicates)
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
        tc = `\`${col.table_id}\`.\`${col.column_name}\``;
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
      myQuery += '\nGROUP BY ' + effectiveGrouping.join(', ');
    }

    // HAVING
    myQuery += this.getHavingFilters(havingFilters);

    // ORDER BY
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
            return `\`${matchingField.display_name}\` ${col.ordenation_type}`;
          } else {
            return `\`${col.table_id}\`.\`${col.column_name}\` ${col.ordenation_type}`;
          }
        });
    } else {
      orderColumns = this.queryTODO.fields
        .map((col: any) => {
          if (col.ordenation_type !== 'No' && col.ordenation_type !== undefined) {
            return col.computed_column === 'computed'
              ? `${this.getOrderExpression(col)} ${col.ordenation_type}`
              : `\`${col.display_name}\` ${col.ordenation_type}`;
          }
          return false;
        })
        .filter((e: any) => e !== false) as string[];
    }

    if (orderColumns.length > 0) {
      myQuery += `\nORDER BY ${orderColumns.join(',')}`;
    }
    if (limit) myQuery += `\nLIMIT ${limit}`;

    if (alias) {
      for (const key in alias) {
        myQuery = myQuery.split(key).join(`\`${alias[key]}\``);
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
        .forEach((c: any) => columns.push(`\`${qualifier}\`.\`${c.column_name}\``));
    });
    return columns;
  }

  /** SELECT de columnas visibles FROM origin [JOINS] [WHERE], para "Mostrar campos de origen". */
  public sourceFieldsQuery(origin: string, dest: any[], joinTree: any[], filters: any[], tables: Array<any>,
    joinType: string, valueListJoins: Array<any>, _schema: string, _database: string, sortedFilters?: any[]): string {
    let o = tables.filter(t => t.name === origin).map(t => t.query ? this.cleanViewString(t.query) : t.name)[0];
    let vista = tables.filter(table => table.name === origin).map(table => { return table.query ? true : false })[0];

    const selectColumns = this.getSourceFieldsColumns([origin, ...dest]);
    if (selectColumns.length === 0) return '';

    let myQuery = `SELECT ${selectColumns.join(', ')} \n`;

    if (vista) {
      myQuery += `FROM ${o}`;
    } else {
      myQuery += `FROM \`${o}\``;
    }

    // JOINS
    let joinString: any[];
    let alias: any;
    if (this.queryTODO.joined) {
      const responseJoins = this.setJoins(joinTree, joinType, '', valueListJoins);
      joinString = responseJoins.joinString;
      alias = responseJoins.aliasTables;
    } else {
      joinString = this.getJoins(joinTree, dest, tables, joinType, valueListJoins, '');
    }

    joinString.forEach(x => { myQuery = myQuery + '\n' + x; });

    // WHERE
    if (Array.isArray(sortedFilters) && sortedFilters.length !== 0) {
      myQuery += this.getSortedFilters(sortedFilters, filters);
    } else {
      myQuery += this.getFilters(filters);
    }

    myQuery += `\nLIMIT ${ClickHouseBuilderService.SOURCE_FIELDS_ROW_LIMIT}`;

    if (alias) {
      for (const key in alias) {
        myQuery = myQuery.split(key).join(`\`${alias[key]}\``);
      }
    }

    return myQuery;
  }

  public getSortedFilters(sortedFilters: any[], filters: any[]): any {

    if (filters.length === 0) { return ''; }

    if (this.permissions.length > 0) {
      this.permissions.forEach(permission => { filters.push(permission); });
    }

    filters.forEach((filter: any) => {
      if (filter.valueListSource !== undefined && filter.valueListSource !== null && filter.filter_id !== 'is_null') {
        const sf = sortedFilters.find((e: any) => e.filter_id === filter.filter_id);
        if (sf) sf.valueListSource = filter.valueListSource;
      }
    });

    sortedFilters.sort((a: any, b: any) => a.y - b.y);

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
            sf.sqlOptional += `\`${filter.filter_table}\`.\`${filter.filter_column}\` is null or \`${filter.filter_table}\`.\`${filter.filter_column}\` = '' or`;
            sf.filter_elements[0].value1 = sf.filter_elements[0].value1.filter((e: any) => e !== 'emptyString');
          } else {
            sf.sqlOptional += `\`${filter.valueListSource.target_table}\`.\`${filter.valueListSource.target_id_column}\` is null or \`${filter.valueListSource.target_table}\`.\`${filter.valueListSource.target_id_column}\` = '' or`;
            sf.filter_elements[0].value1 = sf.filter_elements[0].value1.filter((e: any) => e !== 'emptyString');
          }
        }
      }
    });

    filters.forEach(filter => {
      if (filter.computed_column === 'computed') {
        const match = sortedFilters.find(s => s.filter_id === filter.filter_id);
        if (match) { match.computed_column = 'computed'; match.SQLexpression = filter.SQLexpression; }
      }
    });

    let stringQuery = '\nWHERE ';

    function cadenaRecursiva(item: any) {
      const { y, x, filter_table, filter_column, filter_type, filter_column_type, filter_elements, valueListSource, sqlOptional, computed_column, SQLexpression } = item;

      let filter_type_value = filter_type === 'not_in' ? 'NOT IN' : filter_type === 'not_like' ? 'NOT ILIKE' : filter_type === 'like' ? 'ILIKE' : filter_type;

      let filter_elements_value = '';
      if (filter_elements.length === 0) {
        if (filter_type === 'not_null') filter_type_value = 'IS NOT NULL';
        if (filter_type === 'not_null_nor_empty') filter_type_value = 'IS NOT NULL AND';
        if (filter_type === 'null_or_empty') filter_type_value = 'IS NULL OR';
      } else {
        if (filter_elements[0].value1.length === 1) {
          if (filter_column_type === 'text') {
            filter_elements_value = (filter_type === 'in' || filter_type === 'not_in')
              ? `('${filter_elements[0].value1[0]}')`
              : `'${filter_type === 'like' || filter_type === 'not_like' ? '%' : ''}${filter_elements[0].value1[0]}${filter_type === 'like' || filter_type === 'not_like' ? '%' : ''}'`;
          }
          if (filter_column_type === 'numeric') {
            filter_elements_value = filter_type === 'between'
              ? ` ${Number(filter_elements[0].value1[0])} AND ${Number(filter_elements[1]?.value2?.[0])}`
              : (filter_type === 'in' || filter_type === 'not_in') ? `(${filter_elements[0].value1[0]})` : `${filter_elements[0].value1[0]}`;
          }
          if (filter_column_type === 'date') {
            filter_elements_value = filter_type === 'between'
              ? ` toDate('${filter_elements[0].value1[0]}') AND toDateTime('${filter_elements[1]?.value2?.[0]} 23:59:59')`
              : (filter_type === 'in' || filter_type === 'not_in') ? `(toDate('${filter_elements[0].value1[0]}'))` : `toDate('${filter_elements[0].value1[0]}')`;
          }
        } else {
          filter_elements_value = '(';
          const vals = filter_elements[0].value1;
          if (filter_column_type === 'text' || filter_column_type === undefined) {
            vals.forEach((e: any, i: number) => { filter_elements_value += `'${e}'${i === vals.length - 1 ? ')' : ','}`; });
          } else if (filter_column_type === 'numeric') {
            vals.forEach((e: any, i: number) => { filter_elements_value += `${e}${i === vals.length - 1 ? ')' : ','}`; });
          } else if (filter_column_type === 'date') {
            vals.forEach((e: any, i: number) => { filter_elements_value += `toDate('${e}')${i === vals.length - 1 ? ')' : ','}`; });
          }
        }
      }

      const validador = (valueListSource !== undefined && valueListSource !== null);
      const tbl = validador ? valueListSource.target_table : filter_table;
      const col = validador ? valueListSource.target_description_column : filter_column;

      let resultado = computed_column === 'computed'
        ? `${['null_or_empty', 'not_null_nor_empty'].includes(filter_type) || (filter_type === 'in' && sqlOptional !== undefined) ? ' (' : ''} ${sqlOptional ?? ''} (${SQLexpression}) ${filter_type_value}${filter_elements_value}`
        : `${['null_or_empty', 'not_null_nor_empty'].includes(filter_type) || (filter_type === 'in' && sqlOptional !== undefined) ? ' (' : ''} ${sqlOptional ?? ''} \`${tbl}\`.\`${col}\` ${filter_type_value}${filter_elements_value}`;

      if (filter_type === 'not_null_nor_empty') {
        resultado += computed_column === 'computed' ? ` (${SQLexpression}) != '')` : ` \`${tbl}\`.\`${col}\` != '')`;
      }
      if (filter_type === 'null_or_empty') {
        resultado += computed_column === 'computed' ? ` (${SQLexpression}) = '')` : ` \`${tbl}\`.\`${col}\` = '')`;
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

  public getFilters(filters) {
    if (this.permissions.length > 0) {
      this.permissions.forEach(permission => { filters.push(permission); });
    }
    if (filters.length) {
      let equalfilters = this.getEqualFilters(filters);
      filters = filters.filter(f => !equalfilters.toRemove.includes(f.filter_id));
      let filtersString = `\nWHERE 1 = 1 `;

      filters.forEach(f => {
        const column = this.findColumn(f.filter_table, f.filter_column);
        const colname = this.getFilterColname(column);
        // These filter types carry no values (filter_elements may be empty)
        if (['not_null', 'not_null_nor_empty', 'null_or_empty'].includes(f.filter_type)) {
          filtersString += '\nAND ' + this.filterToString(f);
        } else {
          const nullValueIndex = f.filter_elements[0].value1.indexOf(null);
          if (nullValueIndex !== -1) {
            if (f.filter_elements[0].value1.length === 1) {
              filtersString += f.filter_type === '='
                ? `\nAND isNull(${colname}) `
                : `\nAND isNotNull(${colname}) `;
            } else {
              filtersString += f.filter_type === '='
                ? `\nAND (${this.filterToString(f)} OR isNull(${colname})) `
                : `\nAND (${this.filterToString(f)} OR isNotNull(${colname})) `;
            }
          } else {
            filtersString += '\nAND ' + this.filterToString(f);
          }
        }
      });

      filtersString = this.mergeFilterStrings(filtersString, equalfilters);
      return filtersString;
    } else {
      return '';
    }
  }

  public getJoins(joinTree: any[], dest: any[], tables: Array<any>, joinType: string, valueListJoins: Array<any>, _schema: string) {
    const joins = [];
    const joined = [];
    const joinString = [];
    let myJoin = joinType;

    for (let i = 0; i < dest.length; i++) {
      const elem = joinTree.find(n => n.name === dest[i]);
      const tmp = [];
      elem.path.forEach(parent => { tmp.push(parent); });
      tmp.push(elem.name);
      joins.push(tmp);
    }

    joins.forEach(e => {
      for (let i = 0; i < e.length - 1; i++) {
        const j = i + 1;
        if (!joined.includes(e[j])) {
          const joinColumns = this.findJoinColumns(e[j], e[i]);
          const t = tables.filter(table => table.name === e[j]).map(table => table.query ? this.cleanViewString(table.query) : table.name)[0];

          myJoin = valueListJoins.includes(e[j]) ? 'LEFT' : joinType;

          if (typeof joinColumns[0] === 'string') {
            if (joinColumns[2] && joinColumns[2] === 'source') {
              joinString.push(` ${myJoin} JOIN \`${t}\` ON ${joinColumns[1]} = \`${e[i]}\`.\`${joinColumns[0]}\``);
            } else if (joinColumns[2] && joinColumns[2] === 'target') {
              joinString.push(` ${myJoin} JOIN \`${t}\` ON \`${e[j]}\`.\`${joinColumns[1]}\` = ${joinColumns[0]} `);
            } else {
              joinString.push(` ${myJoin} JOIN \`${t}\` ON \`${e[j]}\`.\`${joinColumns[1]}\` = \`${e[i]}\`.\`${joinColumns[0]}\``);
            }
          } else {
            let join = ` ${myJoin} JOIN \`${t}\` ON`;
            joinColumns[0].forEach((_: any, x: number) => {
              if (joinColumns[2] && joinColumns[2] === 'source') {
                join += ` ${joinColumns[1][x]} = \`${e[i]}\`.\`${joinColumns[0][x]}\` AND`;
              } else if (joinColumns[2] && joinColumns[2] === 'target') {
                join += ` \`${e[j]}\`.\`${joinColumns[1][x]}\` = ${joinColumns[0][x]} AND`;
              } else {
                join += ` \`${e[j]}\`.\`${joinColumns[1][x]}\` = \`${e[i]}\`.\`${joinColumns[0][x]}\` AND`;
              }
            });
            join = join.slice(0, join.length - ' AND'.length);
            joinString.push(join);
          }
          joined.push(e[j]);
        }
      }
    });

    return joinString;
  }

  public setJoins(joinTree: any[], joinType: string, _schema: string, valueListJoins: string[]) {
    const joinExists = new Set();
    const aliasTables = {};
    const joinString = [];
    const targetTableJoin = [];

    for (const join of joinTree) {
      const sourceLastDotInx = join[0].lastIndexOf('.');
      const sourceTable = join[0].substring(0, sourceLastDotInx);
      const sourceColumn = join[0].substring(sourceLastDotInx + 1);
      const [targetTable, targetColumn] = join[1].split('.');

      let sourceJoin = `\`${sourceTable}\`.\`${sourceColumn}\``;
      let targetJoin = `\`${targetTable}\`.\`${targetColumn}\``;

      if (!joinExists.has(`${sourceJoin}=${targetJoin}`)) {
        joinExists.add(`${sourceJoin}=${targetJoin}`);

        let aliasSource: string;
        if (sourceJoin.split('.')[0] === targetJoin.split('.')[0]) {
          aliasSource = `\`${sourceTable}.${sourceColumn}\``;
        }

        let alias = `\`${targetTable}.${targetColumn}.${sourceColumn}\``;
        if (aliasSource) alias = aliasSource;

        aliasTables[alias] = targetTable;

        let aliasTargetTable: string;
        if (targetTableJoin.includes(targetTable) || targetTable === sourceTable) {
          aliasTargetTable = `${targetTable}${sourceColumn}`;
          aliasTables[alias] = aliasTargetTable;
        }

        joinType = valueListJoins.includes(targetTable) ? 'LEFT' : joinType;

        let joinStr: string;
        if (aliasTargetTable) {
          targetJoin = `\`${aliasTargetTable}\`.\`${targetColumn}\``;
          joinStr = `${joinType} JOIN \`${targetTable}\` AS \`${aliasTargetTable}\` ON ${sourceJoin} = ${targetJoin}`;
        } else {
          joinStr = `${joinType} JOIN \`${targetTable}\` ON ${sourceJoin} = ${targetJoin}`;
        }

        if (!joinString.includes(joinStr)) {
          targetTableJoin.push(aliasTargetTable || targetTable);
          joinString.push(joinStr);
        }
      }
    }

    return { joinString, aliasTables };
  }

  private getDateFormat(SQLexpression: string, format: string): string {
    switch (format) {
      case 'year':            return `toString(toYear(${SQLexpression}))`;
      case 'quarter':         return `concat(toString(toYear(${SQLexpression})), '-Q', toString(toQuarter(${SQLexpression})))`;
      case 'month':           return `formatDateTime(${SQLexpression}, '%Y-%m')`;
      case 'week':            return `formatDateTime(toMonday(${SQLexpression}), '%Y-%V')`;
      case 'day':             return `formatDateTime(${SQLexpression}, '%Y-%m-%d')`;
      case 'week_day':        return `toDayOfWeek(${SQLexpression})`;
      case 'day_hour':        return `formatDateTime(${SQLexpression}, '%Y-%m-%d %H')`;
      case 'day_hour_minute': return `formatDateTime(${SQLexpression}, '%Y-%m-%d %H:%M')`;
      case 'timestamp':       return `formatDateTime(${SQLexpression}, '%Y-%m-%d %H:%M:%S')`;
      default:                return `formatDateTime(${SQLexpression}, '%Y-%m-%d')`;
    }
  }

  public getSeparedColumns(origin: string, dest: string[]) {
    const columns = [];
    const grouping = [];

    this.queryTODO.fields.forEach(el => {
      el.order !== 0 && el.table_id !== origin && !dest.includes(el.table_id) ? dest.push(el.table_id) : false;

      let table_column: string;
      if (el.autorelation && !el.valueListSource && !this.queryTODO.forSelector) {
        table_column = `\`${el.joins[el.joins.length - 1][0]}\`.\`${el.column_name}\``;
      } else {
        table_column = `\`${el.table_id}\`.\`${el.column_name}\``;
      }

      let whatIfExpression = '';
      if (el.whatif_column) whatIfExpression = `${el.whatif.operator} ${el.whatif.value}`;

      el.minimumFractionDigits = el.minimumFractionDigits || 0;

      if (el.computed_column === 'computed') {
        if (el.column_type === 'text' || el.column_type === 'html') {
          if (el.aggregation_type === 'none') {
            columns.push(` ${el.SQLexpression} AS \`${el.display_name}\``);
          } else if (el.aggregation_type === 'count_distinct') {
            columns.push(` count(distinct ${el.SQLexpression}) AS \`${el.display_name}\``);
          } else {
            columns.push(` ${el.aggregation_type}(${el.SQLexpression}) AS \`${el.display_name}\``);
          }
        } else if (el.column_type === 'numeric') {
          if (el.aggregation_type === 'none') {
            columns.push(` toFloat64(${el.SQLexpression} ${whatIfExpression}) AS \`${el.display_name}\``);
          } else if (el.aggregation_type === 'count_distinct') {
            columns.push(` toFloat64(count(distinct(${el.SQLexpression} ${whatIfExpression}))) AS \`${el.display_name}\``);
          } else {
            columns.push(` toFloat64(${el.aggregation_type}(${el.SQLexpression} ${whatIfExpression})) AS \`${el.display_name}\``);
          }
        } else if (el.column_type === 'date') {
          if (el.aggregation_type === 'none') {
            columns.push(` ${this.getDateFormat(el.SQLexpression, el.format)} AS \`${el.display_name}\``);
          } else if (el.aggregation_type === 'count_distinct') {
            columns.push(` count(distinct ${this.getDateFormat(el.SQLexpression, el.format)}) AS \`${el.display_name}\``);
          } else {
            columns.push(` ${el.aggregation_type}(${this.getDateFormat(el.SQLexpression, el.format)}) AS \`${el.display_name}\``);
          }
        } else if (el.column_type === 'coordinate') {
          if (el.aggregation_type === 'none') {
            columns.push(` ${el.SQLexpression} AS \`${el.display_name}\``);
          } else if (el.aggregation_type === 'count_distinct') {
            columns.push(` count(distinct ${el.SQLexpression}) AS \`${el.display_name}\``);
          } else {
            columns.push(` ${el.aggregation_type}(${el.SQLexpression}) AS \`${el.display_name}\``);
          }
        }
        // GROUP BY for computed columns
        if (el.column_type === 'date') {
          grouping.push(this.getDateFormat(el.SQLexpression, el.format));
        } else {
          if (el.aggregation_type === 'none' && el.column_type !== 'numeric') {
            grouping.push(` (${el.SQLexpression}) `);
          }
        }
      } else {
        if (el.aggregation_type !== 'none') {
          if (el.aggregation_type === 'count_distinct') {
            columns.push(`toFloat64(round(toFloat64(count(distinct ${table_column})) ${whatIfExpression}, ${el.minimumFractionDigits})) AS \`${el.display_name}\``);
          } else {
            columns.push(`toFloat64(round(${el.aggregation_type}(${table_column}) ${whatIfExpression}, ${el.minimumFractionDigits})) AS \`${el.display_name}\``);
          }
        } else {
          if (el.column_type === 'numeric') {
            columns.push(`toFloat64(round(toFloat64(${table_column}), ${el.minimumFractionDigits})) ${whatIfExpression} AS \`${el.display_name}\``);
          } else if (el.column_type === 'date') {
            columns.push(this.getDateFormat(table_column, el.format) + ` AS \`${el.display_name}\``);
          } else {
            columns.push(`${table_column} AS \`${el.display_name}\``);
          }
          // GROUP BY
          if (el.column_type === 'date') {
            grouping.push(this.getDateFormat(table_column, el.format));
          } else {
            if (
              this.queryTODO.fields.length > 1 ||
              el.column_type !== 'numeric' ||
              (el.column_type === 'numeric' && el.aggregation_type === 'none')
            ) {
              grouping.push(`${table_column}`);
            }
          }
        }
      }
    });

    return [columns, grouping];
  }

  public filterToString(filterObject: any) {
    const column = this.findColumn(filterObject.filter_table, filterObject.filter_column);
    if (!column.hasOwnProperty('minimumFractionDigits')) {
      column.minimumFractionDigits = 0;
    }
    const colname = this.getFilterColname(column);
    let colType = column.column_type;

    if (filterObject.filter_dynamic == true) {
      colType = 'dynamic';
    }

    switch (this.setFilterType(filterObject.filter_type)) {
      case 0:
        if (filterObject.filter_type === '!=') filterObject.filter_type = '<>';
        if (filterObject.filter_type === 'like') {
          return `${colname} ILIKE '%${filterObject.filter_elements[0].value1}%' `;
        }
        if (filterObject.filter_type === 'not_like') {
          return `${colname} NOT ILIKE '%${filterObject.filter_elements[0].value1}%' `;
        }
        if (colType === 'date') {
          const dateFilter = this.dateFilterToString(filterObject, colname, colType);
          if (dateFilter !== undefined) return dateFilter;
        }
        return `${colname} ${filterObject.filter_type} ${this.processFilter(filterObject.filter_elements[0].value1, colType)} `;
      case 1:
        if (filterObject.filter_type === 'not_in') filterObject.filter_type = 'NOT IN';
        if (colType === 'date') {
          const dateFilter = this.dateFilterToString(filterObject, colname, colType);
          if (dateFilter !== undefined) return dateFilter;
        }
        return `${colname} ${filterObject.filter_type} (${this.processFilter(filterObject.filter_elements[0].value1, colType)}) `;
      case 2:
        if (filterObject.filter_type === 'not_between') { filterObject.filter_type = 'not between' }
        return `${colname} ${filterObject.filter_type}
                ${this.processFilter(filterObject.filter_elements[0].value1, colType)} AND ${this.processFilterEndRange(filterObject.filter_elements[1].value2, colType)}`;
      case 3:
        return `isNotNull(${colname})`;
      case 5:
        // Empty string only makes sense for text columns
        return colType === 'text'
          ? `(isNotNull(${colname}) AND ${colname} != '')`
          : `isNotNull(${colname})`;
      case 6:
        return colType === 'text'
          ? `(isNull(${colname}) OR ${colname} = '')`
          : `isNull(${colname})`;
    }
  }

  public getFilterColname(column: any): string {
    if (column.computed_column === 'no' || !column.hasOwnProperty('computed_column')) {
      return `\`${column.table_id}\`.\`${column.column_name}\``;
    } else {
      if (column.column_type === 'numeric') {
        return `round(toFloat64(${column.SQLexpression}), ${column.minimumFractionDigits})`;
      } else {
        return ` ${column.SQLexpression} `;
      }
    }
  }

  public getHavingFilters(filters) {
    if (filters.length) {
      let filtersString = `\nHAVING 1=1 `;
      filters.forEach(f => {
        const column = this.findHavingColumn(f);
        const colname = this.getHavingColname(column);
        if (f.filter_type === 'not_null') {
          filtersString += `\nAND isNotNull(${colname}) `;
        } else {
          const nullValueIndex = f.filter_elements[0].value1.indexOf(null);
          if (nullValueIndex !== -1) {
            if (f.filter_elements[0].value1.length === 1) {
              filtersString += f.filter_type === '='
                ? `\nAND isNull(${colname}) `
                : `\nAND isNotNull(${colname}) `;
            } else {
              filtersString += f.filter_type === '='
                ? `\nAND (${this.havingToString(f)} OR isNull(${colname})) `
                : `\nAND (${this.havingToString(f)} OR isNotNull(${colname})) `;
            }
          } else {
            filtersString += '\nAND ' + this.havingToString(f);
          }
        }
      });
      return filtersString;
    } else {
      return '';
    }
  }

  public getHavingColname(column: any): string {
    if (column.computed_column === 'no' || !column.hasOwnProperty('computed_column')) {
      // A HAVING filter on a column outside the query's own aggregated fields carries no
      // aggregation_type; wrapping it in an aggregate round() would emit "round(undefined(...))".
      if (!column.aggregation_type || column.aggregation_type === 'none') {
        return `\`${column.table_id}\`.\`${column.column_name}\``;
      }
      return `toFloat64(round(${column.aggregation_type}(\`${column.table_id}\`.\`${column.column_name}\`), ${column.minimumFractionDigits}))`;
    } else {
      if (column.column_type === 'numeric') {
        return `round(toFloat64(${column.SQLexpression}), ${column.minimumFractionDigits})`;
      } else {
        return ` ${column.SQLexpression} `;
      }
    }
  }

  public havingToString(filterObject: any) {
    const column = this.findHavingColumn(filterObject);
    if (!column.hasOwnProperty('minimumFractionDigits')) {
      column.minimumFractionDigits = 0;
    }
    const colname = this.getHavingColname(column);
    const colType = column.column_type;

    switch (this.setFilterType(filterObject.filter_type)) {
      case 0:
        if (filterObject.filter_type === '!=') filterObject.filter_type = '<>';
        if (filterObject.filter_type === 'like') {
          return `${colname} ILIKE '%${filterObject.filter_elements[0].value1}%' `;
        }
        if (filterObject.filter_type === 'not_like') {
          return `${colname} NOT ILIKE '%${filterObject.filter_elements[0].value1}%' `;
        }
        if (colType === 'date') {
          const dateFilter = this.dateFilterToString(filterObject, colname, colType);
          if (dateFilter !== undefined) return dateFilter;
        }
        return `${colname} ${filterObject.filter_type} ${this.processFilter(filterObject.filter_elements[0].value1, colType)} `;
      case 1:
        if (filterObject.filter_type === 'not_in') filterObject.filter_type = 'NOT IN';
        if (colType === 'date') {
          const dateFilter = this.dateFilterToString(filterObject, colname, colType);
          if (dateFilter !== undefined) return dateFilter;
        }
        return `${colname} ${filterObject.filter_type} (${this.processFilter(filterObject.filter_elements[0].value1, colType)}) `;
      case 2:
        if (filterObject.filter_type === 'not_between') { filterObject.filter_type = 'not between' }
        return `${colname} ${filterObject.filter_type}
                ${this.processFilter(filterObject.filter_elements[0].value1, colType)} AND ${this.processFilterEndRange(filterObject.filter_elements[1].value2, colType)}`;
      case 3:
        return `isNotNull(${colname})`;
    }
  }

  public processFilter(filter: any, columnType: string) {
    filter = filter.map(elem => (elem === null || elem === undefined) ? 'ihatenulos' : elem);

    if (!Array.isArray(filter)) {
      switch (columnType) {
        case 'text':    return `'${filter}'`;
        case 'html':    return `'${filter}'`;
        case 'numeric': return filter;
        case 'dynamic': return filter;
        case 'date':    return `toDate('${filter}')`;
      }
    } else {
      let str = '';
      filter.forEach(value => {
        const tail = columnType === 'date'
          ? `toDate('${value}')`
          : ['numeric', 'dynamic'].includes(columnType) ? value : `'${String(value).replace(/'/g, "''")}'`;
        str = str + tail + ',';
      });

      filter.forEach(f => {
        if (f === '(x => None)') {
          switch (columnType) {
            case 'text':    str = `'(x => None)'`; break;
            case 'html':    str = `'(x => None)'`; break;
            case 'numeric': str = 'null';          break;
            case 'date':    str = `toDate('4092-01-01')`; break;
          }
        }
      });

      return str.substring(0, str.length - 1);
    }
  }

  public processFilterEndRange(filter: any, columnType: string) {
    filter = filter.map(elem => (elem === null || elem === undefined) ? 'ihatenulos' : elem);

    if (!Array.isArray(filter)) {
      switch (columnType) {
        case 'text':    return `'${filter}'`;
        case 'html':    return `'${filter}'`;
        case 'numeric': return filter;
        case 'date':    return `toDateTime('${filter} 23:59:59')`;
      }
    } else {
      let str = '';
      filter.forEach(value => {
        const tail = columnType === 'date'
          ? `toDateTime('${value} 23:59:59')`
          : columnType === 'numeric' ? value : `'${String(value).replace(/'/g, "''")}'`;
        str = str + tail + ',';
      });
      return str.substring(0, str.length - 1);
    }
  }

  buildPermissionJoin(origin: string, joinStrings: string[], permissions: any[], _schema?: string) {
    const originRef = `\`${origin}\``;
    let joinString = `( SELECT ${originRef}.* FROM ${originRef} `;
    joinString += joinStrings.join(' ') + ' WHERE ';
    permissions.forEach(permission => {
      joinString += ` ${this.filterToString(permission)} AND `;
    });
    return `${joinString.slice(0, joinString.lastIndexOf(' AND '))} ) `;
  }

  sqlQuery(query: string, filters: any[], filterMarks: string[]): string {
    const colsInFilters = [];
    filters.forEach((filter, i) => {
      // Prefer the column name carried by the formatted filter; fall back to parsing the SQL fragment.
      let col = filter.col;
      if (!col) {
        const firstToken = (filter.string || '').trim().split(/\s+/)[0] || '';
        col = firstToken.slice(firstToken.lastIndexOf('.') + 1).replace(/[`"\[\]]/g, '');
      }
      colsInFilters.push({ col, index: i });
    });

    filterMarks.forEach((mark) => {
      let subs = mark.split('').slice(filterMarks[0].indexOf('{') + 1, mark.indexOf('}') - mark.indexOf('$')).join('');
      let col = subs.slice(subs.indexOf('.') + 1);
      let arr = [];

      if (!colsInFilters.map(f => f.col.toUpperCase().trim()).includes(col.toUpperCase().trim())) {
        arr.push(`toString(${subs}) LIKE '%'`);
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
    const reg = new RegExp(/[`.\[\]]/, 'g');
    return tables.map(table => {
      table = table.replace(schema, '');
      table = table.replace(reg, '');
      return table;
    });
  }

  /** Quotes the alias of a model view "(SELECT ...) as name" (backticks). Unrecognized text is returned unchanged. */
  private cleanViewString(query: string) {
    const view = this.parseViewQuery(query);
    return view ? `${view.body} AS \`${view.alias}\` ` : query;
  }
}
