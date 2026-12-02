import { IPlugin } from './plugin.interface';
import { MondrianImportComponent } from './mondrian-import/mondrian-import.component';

/**
 * Central registry for plugins.
 * Add new plugins here — each entry must match one of the typed interfaces in plugin.interface.ts.
 *
 * Example:
 *   { 
 *      type: 'page', 
 *      key: 'my-page', 
 *      label: 'My Page', 
 *      component: MyPageComponent,
 *      route: 'custom/my-page', 
 *      menuIcon: 'pi pi-star', 
 *      menuSection: 'main' 
 *   }
 */

export const PLUGINS: IPlugin[] = [
    {
        type: 'action',
        context: 'model-import',
        key: 'mondrian-import',
        label: $localize`:@@mondrianTitle:Importar modelos de datos de Mondrian`,
        description: $localize`:@@mondrianSubtitle:Traduce un esquema OLAP de Mondrian (Pentaho) a una nueva fuente de datos de Edalitics`,
        component: MondrianImportComponent,
        icon: 'import'
    }
];
