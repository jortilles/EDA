/** Whether any panel of the dashboard uses a table or column that is not in the given model tables. */
export function hasMissingFields(dashboard: any, tables: any[]): boolean {
    return (dashboard?.config?.panel ?? []).some(panel => {
        const query = panel.content?.query?.query;
        // The fields of a SQL panel are the result columns of its query, not model columns
        if (!query?.fields || query.modeSQL || query.queryMode === 'SQL') return false;
        return query.fields.some(field => isMissing(field, tables));
    });
}

function isMissing(field: any, tables: any[]): boolean {
    // In tree modes the table_id carries the join path: table.column.id
    const tableName = String(field.table_id ?? '').split('.')[0];
    const table = tables.find(t => t.table_name === tableName);
    if (!table) return true;
    // Computed columns may be defined only in the panel
    if (field.computed_column === 'computed') return false;
    return !table.columns.some(c => c.column_name === field.column_name);
}
