import { Injectable } from '@angular/core';
import { ChartUtilsService, FilterType } from '@eda/services/utils/chart-utils.service';
import { FileUtiles } from '@eda/services/utils/file-utils.service';
import * as _ from 'lodash';
interface FilterOptions {
    obj: any;
    table: string;
    column: string;
    column_type: string;
    type: string;
    selectedRange: string;
    valueListSource?: {};
    autorelation?: boolean;
    joins?: any[];
    filterBeforeGrouping?: boolean;
    aggregation_type?: string;
    data?: any;
    computed_column?: string;
    SQLexpression?: string;
}
@Injectable()
export class ColumnUtilsService {
    constructor(private fileUtiles: FileUtiles, private chartUtils: ChartUtilsService) { }

    /**
     * @deprecated The method should not be used. Use setFilter(options: FilterOptions) instead
    */
    public addFilter(obj: any, table: string, column: string, column_type: string, type: string, selectedRange:string, valueListSource?:{}): object {
        const values = Object.keys(obj).map((key) => {
            if (!_.isNil(Object.values(obj[key]))) {
                //transform single values to array _-(··)-_  
                if(!Array.isArray( obj[key])){
                    obj[key] = [obj[key]];
                }
                return { [key]: obj[key] };
            }
        });


        if (typeof valueListSource !== 'undefined') {
            return {
                filter_id: this.fileUtiles.generateUUID(),
                filter_table: table,
                filter_column: column,
                filter_column_type: column_type,
                filter_type: type,
                filter_elements: values,
                selectedRange:selectedRange,
                valueListSource: valueListSource ,
                isGlobal : false
            };
        }


        return {
            filter_id: this.fileUtiles.generateUUID(),
            filter_table: table,
            filter_column: column,
            filter_column_type: column_type,
            filter_type: type,
            filter_elements: values,
            selectedRange:selectedRange,
            isGlobal : false
        };
    }
    
    public setFilter(options: FilterOptions): object {    
        const { obj, table, column, column_type, type, selectedRange, valueListSource, autorelation, joins, filterBeforeGrouping, aggregation_type, data, computed_column, SQLexpression } = options;    
        const values = Object.keys(obj).map((key) => {
            if (!_.isNil(obj[key])) {
                return { [key]: Array.isArray(obj[key]) ? obj[key] : [obj[key]] };
            }
        }).filter(Boolean);
    
        let valuesIds
        // Adding the values Codes
        // Only map selected values to internal IDs for value-list columns.
        // Regular columns keep their selected values because they have no internal IDs.
        if (valueListSource && data.length !== 0) {
            valuesIds = [{value1: _.cloneDeep(values)[0].value1.map((e: any) => data.find((d: any) => d.value === e)?.id ?? e)}];
        } else {
            valuesIds = _.cloneDeep(values);
        }

        // The backend never learned to treat a value1/value2 pair as an "in"/"not_in" clause —
        // it only ever reads value1, silently dropping the range's end. A dynamic in/not_in
        // range must be sent as between/not_between so the backend actually ranges over it.
        const wireFilterType = (column_type === 'date' && selectedRange && ['in', 'not_in'].includes(type))
            ? (type === 'in' ? 'between' : 'not_between')
            : type;

        const filterObject = {
            isGlobal: false,
            filter_id: this.fileUtiles.generateUUID(),
            filter_table: table,
            filter_column: column,
            filter_column_type: column_type,
            filter_type: wireFilterType,
            // The operator the user actually picked (e.g. 'in') — filter_type may have been
            // remapped above for the backend's sake and no longer matches what was selected.
            // Stored as its display label/symbol (e.g. '!=' -> '≠') so filter tags can render it directly.
            display_filter_type: this.chartUtils.filterTypesLabels.find(f => f.value === type)?.label || type,
            filter_elements: values,
            filter_codes: valuesIds,
            selectedRange: selectedRange,
            autorelation, 
            joins,
            filterBeforeGrouping,
            aggregation_type,
            computed_column,
            SQLexpression
        };
    
        if (valueListSource) {
            filterObject['valueListSource'] = valueListSource;
        }
    
        return filterObject;
    }

    
    public handleInputTypes(type: string) {
        let inputType;
        switch (type) {
            case 'text':
                inputType = 'text';
                break;
            case 'numeric':
                inputType = 'number';
                break;
            case 'html':
                inputType = 'html';
                break;
            case 'date':
                inputType = 'date';
                break;
            case 'date-time':
                inputType = 'datetime-local';
                break;
            default:
                inputType = 'text';
                break;
        }

        return inputType;
    }

    public handleFilterChange(filter: FilterType) {
        let between = false;
        let value = false;
        let switchBtn = false;
        let limitFields = 1;

        if ( !_.isNil(filter) ) {
            limitFields = this.handleLimitSelectFields(filter.value);
            between = _.isEqual(filter.value, 'between');
            value = filter.value === 'not_null' || filter.value === 'not_null_nor_empty' || filter.value === 'null_or_empty' ? false : true;
            switchBtn = ['in', 'not_in', '=', '!='].includes(filter.value);
        }

        return {between, value, limitFields, switchBtn};
    }

    public handleValidForm(event: any, filterValue: any, validators: any) {
        let button = true;
        // Validem els valors introduits per l'usuari
        if (Object.keys(event)[0] === 'value1') {
            filterValue.value1 = event.value1 !== '' ? event.value1 : null;
        }
        if (Object.keys(event)[0] === 'value2') {
            filterValue.value2 = event.value2 !== '' ? event.value2 : null;
        }

        // Check that we have the selected filter
        if (!_.isNil(validators.selected)) {
            if (!!validators.between) {
                // Validation if a filter is applied between two values
                if (!_.isNil(filterValue.value1) && !_.isNil(filterValue.value2)) {
                    button = false;
                } else {
                    button = true;
                }
            } else if (!validators.between) {
                // Validation with a single-value filter
                if (!validators.value) {
                    button = false;
                } else {
                    button = _.isNil(filterValue.value1);
                }
            }
        }
        return button;
    }

    // Function that should return the sorting
    public handleOrdenation() {

    }

    private handleLimitSelectFields(filter) {
        if (_.startsWith(filter, 'not_in')  ||
            _.startsWith(filter, 'in')) {
            return 2;
        } else {
            return 1;
        }
    }

}
