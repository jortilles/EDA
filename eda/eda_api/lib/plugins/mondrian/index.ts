import { IEDAPlugin } from '../plugin.interface';
import MondrianRouter from './mondrian.router';

/**
 * Imports Pentaho Mondrian 3.x schemas (XML) as new EDA datasources.
 * Feature plugin: it only adds the /mondrian routes; the datasources it creates use the standard SQL connectors.
 */
export const MondrianPlugin: IEDAPlugin = {
    kind: 'feature',
    type: 'mondrian',
    router: MondrianRouter,
    routerPath: '/mondrian'
};
