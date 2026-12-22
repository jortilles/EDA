import { NextFunction, Request, Response } from 'express'
import { HttpException } from '../global/model/index'
import ManagerConnectionService from '../../services/connection/manager-connection.service'
import Dashboard, { IDashboard } from './model/dashboard.model'
import DataSource from '../datasource/model/datasource.model'
import User from '../admin/users/model/user.model'
import Group from '../admin/groups/model/group.model'
import formatDate from '../../services/date-format/date-format.service'
import { CachedQueryService } from '../../services/cache-service/cached-query.service'
import { ArimaService } from '../../services/prediction/arima.service'
import { TensorflowService } from '../../services/prediction/tensorflow.service'
import { TimeFormatService } from '../../services/time-format/time-format.service'
import { insertServerLog } from '../../services/server-log/server-log.service'
import { recordVersion, listVersions, getVersionById } from '../../services/dashboard-version-log/dashboard-version-log.service'
import mongoose, { QueryOptions } from 'mongoose'
import ServerLogService from '../../services/server-log/server-log.service'
import { ImportConflictService } from '../../services/object-transfer/import-conflict.service'
import { DateUtil } from '../../utils/date.util'
import { QueryModeUtil } from '../../utils/query-mode.util'
import { SqlGuardUtil } from '../../utils/sql-guard.util'
import _ from 'lodash'
import { getDbErrorMessage, resolveDbLang } from './DbErrorMessages'
import { formatDbError } from '../../services/connection/db-error-format'
import { ObjectTransferService } from '../../services/object-transfer/object-transfer.service'
const cache_config = require('../../../config/cache.config')
const eda_api_config = require('../../../config/eda_api_config');
export class DashboardController {


  /**
   * Retrieves all dashboards available to the current user, classifying them as private, group, open, and common.
   * Nomenclatura unificada: los 4 valores válidos de config.visible y de esta respuesta son
   * siempre 'open' | 'common' | 'group' | 'private'. Nada de 'public'/'shared'/'dashboards' aquí.
   * @param req Express Request with user information
   * @param res Express Response to send the result
   * @param next NextFunction for error handling
   */
  static async getDashboards(req: Request, res: Response, next: NextFunction) {
    try {
      const dataSources = await DataSource.find(  {},  'ds.metadata ds.connection.type' ).exec();
      let privateDashboards, group, openDashboards, commonDashboards = [];
      const groups = await Group.find({ users: { $in: req.user._id } }).exec();
      const isAdmin = groups.filter(g => g.role === 'EDA_ADMIN_ROLE').length > 0;
      const isDataSourceCreator = groups.filter(g => g.name === 'EDA_DATASOURCE_CREATOR').length > 0;


      if (isAdmin) {
        [openDashboards, privateDashboards, group, commonDashboards] = await DashboardController.getAllDashboardToAdmin(req, dataSources)
      } else {
        // Un único fetch sin filtro, compartido por common/open, en vez de que cada uno lo repita
        const allDashboards = await DashboardController.findAllDashboardsWithMeta();
        [privateDashboards, group, commonDashboards, openDashboards] = await Promise.all([
          DashboardController.getPrivateDashboards(req, dataSources),
          DashboardController.getGroupsDashboards(req, dataSources, groups),
          DashboardController.getCommonDashboards(req, dataSources, allDashboards),
          DashboardController.getOpenDashboards(req, dataSources, allDashboards, isAdmin),
        ])
      }

      // Modificación de fecha y adición de autor si no lo tiene (informes viejos)
      await setDasboardsAuthorDate([openDashboards, commonDashboards, group, privateDashboards]);


      // Asegurarse de que la información del grupo esté incluida para dashboards de tipo "group"
      // (la ruta admin ya la resuelve dentro de getAllDashboardToAdmin)
      if (!isAdmin) {
        group = await DashboardController.addGroupInfo(group);
      }

      return res.status(200).json({
        ok: true,
        private: privateDashboards,
        group,
        open: openDashboards,
        common: commonDashboards,
        isAdmin,
        isDataSourceCreator,
      });
    } catch (err) {
      console.log(err);
      next(new HttpException(400, 'Some error occurred loading dashboards'));
    }
  }
  /**
   * Adds group information to dashboards of type group.
   * @param dashboards List of dashboards to process
   * @returns Dashboards with group information added
   */
  static async addGroupInfo(dashboards) {
    const allGroupIds = new Set<string>();
    for (const dashboard of dashboards) {
      if (dashboard.group && Array.isArray(dashboard.group)) {
        dashboard.group.forEach(id => id && allGroupIds.add(id.toString()));
      }
    }

    if (allGroupIds.size === 0) return dashboards;

    const groupDocs = await Group.find({ _id: { $in: Array.from(allGroupIds) } }, 'name').exec();
    const groupsById = new Map(groupDocs.map(g => [g._id.toString(), g]));

    for (const dashboard of dashboards) {
      if (dashboard.group && Array.isArray(dashboard.group)) {
        dashboard.group = dashboard.group
          .map(id => id && groupsById.get(id.toString()))
          .filter(Boolean);
      }
    }
    return dashboards;
  }
  /**
   * Retrieves the private dashboards of the current user, filtering by tags if specified.
   * @param req Express Request with user information and possible tags
   * @returns List of private dashboards
   */
  static async getPrivateDashboards(req: Request, dss:any) {
    try {
      // Sin 'visible' (undefined/null/'') es el valor legacy que normalizeVisibility trata como
      // 'private' por defecto — se incluye en la query para no perder dashboards antiguos sin ese campo.
      const dashboards = await DashboardController.findAllDashboardsWithMeta({
        user: req.user._id,
        $or: [{ 'config.visible': 'private' }, { 'config.visible': null }, { 'config.visible': '' }]
      })
      const privateDashboards = []
      for (const dashboard of dashboards) {
        // Normalize legacy visibility values
        DashboardController.normalizeVisibility(dashboard);

        const ds = dss.find( e=> e._id.toString() == dashboard.config.ds._id.toString() );
         if( ds ){
              // Obtain the name of the data source
               dashboard.config.ds.name = ds.ds?.metadata?.model_name ?? 'N/A';
              dashboard.config.ds.type = ds.ds?.connection?.type ?? 'N/A';
              if (this.iCanSeeTheDashboard(req, ds) == true) {
                privateDashboards.push(dashboard);
              }
          }else{
           // console.log('Unable to show the dashboard because i cant find the dataource' + dashboard )
          }
      }

      let tags: Array<any> = req.qs.tags;

      if (_.isEmpty(tags)) {
        return privateDashboards;

      } else {
        tags = req.qs.tags.split(',');
        const privateDashboardsTags = []
        tags.forEach(tag => {
          privateDashboards.forEach(dbs => {
            if (dbs.config.tag != undefined && Array.isArray(dbs.config.tag) && dbs.config.tag.includes(tag)) {
              dbs.config.tag.forEach(t => {
                if (t === tag) {
                  privateDashboardsTags.push(dbs)
                }
              })
            }
          }
          )
        })
        return privateDashboardsTags;
      }


    } catch (err) {
      console.log(err);
      throw new HttpException(400, 'Error loading private dashboards')
    }
  }
  /**
   * Retrieves the dashboards of the groups the user belongs to, filtering by tags if specified.
   * @param req Express Request with user information and possible tags
   * @returns List of group dashboards
   */
  static async getGroupsDashboards(req: Request, dss:any, userGroups: any[]) {
    try {
      const dashboards = await DashboardController.findAllDashboardsWithMeta({ group: { $in: userGroups.map(g => g._id) } });
      const groupDashboards = []
      for (let i = 0, n = dashboards.length; i < n; i += 1) {
        const dashboard = dashboards[i]
        // Normalize legacy visibility values
        DashboardController.normalizeVisibility(dashboard);
        if( dashboard.config.visible === 'group' && dashboard.group ){
          for (const dashboardGroup of dashboard.group) {
            for (const userGroup of userGroups) {
              if ( userGroup._id.equals(dashboardGroup) ) {
                  const ds = dss.find( e=> e._id.toString() == dashboard.config.ds._id.toString() );
                  if( ds ){
                        dashboard.config.ds.name = ds.ds?.metadata?.model_name ?? 'N/A';
                        dashboard.config.ds.type = ds.ds?.connection?.type ?? 'N/A';
                        if (this.iCanSeeTheDashboard(req, ds) == true) {
                          groupDashboards.push(dashboard)
                        }else{
                         //console.log('No pudo ver el informe ' +  dashboard);
                        }
                    }else{
                      console.log('Unable to show the dashboard because i cant find the dataource' + dashboard )
                    }

                
              }
            }
          }
        }
      }

      let tags: Array<any> = req.qs.tags;

      if (_.isEmpty(tags)) {
        return groupDashboards;

      } else {
        tags = req.qs.tags.split(',');
        const groupDashboardsTags = []
        tags.forEach(tag => {
          groupDashboards.forEach(dbs => {
            if (dbs.config.tag != undefined && Array.isArray(dbs.config.tag) && dbs.config.tag.includes(tag)) {
              dbs.config.tag.forEach(t => {
                if (t === tag) {
                  groupDashboardsTags.push(dbs)
                }
              })
            }
          }
          )
        })
        return groupDashboardsTags;
      }


    } catch (err) {
      console.log(err);
      throw new HttpException(400, 'Error loading groups dashboards');
    }
  }





  /**
   * Retrieves the "open" (público) dashboards the user has access to, filtering by tags if specified.
   * @param req Express Request with user information and possible tags
   * @param dss List of available datasources
   * @returns List of open dashboards
   */
  static async getOpenDashboards(req: Request, dss: any[], dashboards: any[], isAdmin: boolean = false) {
    try {
      if (!isAdmin && !eda_api_config.custom_behaviour?.ALLOW_NON_ADMIN_MANAGE_PUBLIC_REPORTS) {
        return [];
      }
      const openDashboards = []
      for (const dashboard of dashboards) {
        // Normalize legacy visibility values ('shared' -> 'open')
        DashboardController.normalizeVisibility(dashboard);
        if (dashboard.config.visible !== 'open') {
          continue;
        }
        const ds = dss.find(e => e._id == dashboard.config.ds._id);
        if( ds ){
            dashboard.config.ds.name = ds.ds?.metadata?.model_name ?? 'N/A';
            dashboard.config.ds.type = ds.ds?.connection?.type ?? 'N/A';
            if (this.iCanSeeTheDashboard(req, ds) == true) {
               openDashboards.push(dashboard);
            }else{
               //console.log('No puedo ver el informe ' + dashboard            )
            }
        }else{
          console.log('Unable to show the dashboard because i cant find the dataource' + dashboard )
        }
      }

      let tags: Array<any> = req.qs.tags;

      if (_.isEmpty(tags)) {
        return openDashboards;

      } else {
        tags = req.qs.tags.split(',');
        const openDashboardsTags = []
        tags.forEach(tag => {
          openDashboards.forEach(dbs => {
            if (dbs.config.tag != undefined && Array.isArray(dbs.config.tag) && dbs.config.tag.includes(tag)) {
              dbs.config.tag.forEach(t => {
                if (t === tag) {
                  openDashboardsTags.push(dbs)
                }
              })
            }
          }
          )
        })
        return openDashboardsTags;
      }

    } catch (err) {
      console.log(err);
      throw new HttpException(400, 'Error loading open dashboards')
    }
  }
  /**
   * Retrieves the "common" (común) dashboards, filtering by tags if specified.
   * @param req Express Request with possible tags
   * @returns List of common dashboards
   */
  static async getCommonDashboards(req: Request, dss:any, dashboards: any[]) {
    try {
      const commonDashboards = []
      for (const dashboard of dashboards) {
        // Normalize legacy visibility values ('public' -> 'common')
        DashboardController.normalizeVisibility(dashboard);
        if (dashboard.config.visible !== 'common') {
          continue;
        }
        const ds = dss.find( e=> e._id.toString() == dashboard.config.ds?._id?.toString() );
        if( ds ){
            // Obtain the name of the data source
            dashboard.config.ds.name = ds.ds?.metadata?.model_name ?? 'N/A';
            dashboard.config.ds.type = ds.ds?.connection?.type ?? 'N/A';
            if (this.iCanSeeTheDashboard(req, ds) == true) {
              commonDashboards.push(dashboard);
            }
        }else{
          console.log('Unable to show the dashboard because i cant find the dataource' + dashboard )
        }
      }

      let tags: Array<any> = req.qs.tags;

      if (_.isEmpty(tags)) {
        return commonDashboards;

      } else {
        tags = req.qs.tags.split(',');
        const commonDashboardsTags = []
        tags.forEach(tag => {
          commonDashboards.forEach(dbs => {
            if (dbs.config.tag != undefined && Array.isArray(dbs.config.tag) && dbs.config.tag.includes(tag)) {
              dbs.config.tag.forEach(t => {
                if (t === tag) {
                  commonDashboardsTags.push(dbs)
                }
              })
            }
          }
          )
        })
        return commonDashboardsTags;
      }
    } catch (err) {
      console.log(err);
      throw new HttpException(400, 'Error loading common dashboards')
    }
  }

  
  /**
   * Get dashboards metadata.
   * By default, dashboards with config.active === false are excluded.
   * Pass includeInactive: true to include them (used by admin listing).
   * @param filter filter to apply
   * @param options.includeInactive include inactive dashboards (default false)
   */
  private static async findAllDashboardsWithMeta(
    filter: Record<string, any> = {},
    options: { includeInactive?: boolean } = {}
  ) {
    if (!options.includeInactive) {
      filter['config.active'] = { $ne: false };
    }
    return Dashboard.find(
      filter,
      'config.title config.visible config.tag config.onlyIcanEdit config.author config.createdAt config.modifiedAt config.description config.createdAt config.modifiedAt config.active config.ds user group config.external'
    ).populate('user', 'name').exec();
  }



  /**
   * Determines if the user can view the dashboard according to the datasource permissions.
   * @param req Express Request with user information
   * @param ds Datasource object to check
   * @returns true if the user can view the dashboard, false otherwise
   */
  static iCanSeeTheDashboard(req: Request, ds: any): boolean {

    let result = false;
    if (ds.ds.metadata.model_granted_roles.length == 0) { // si no hay permisos puedo verlo.
      result = true;
    }
    if (result == false) {
      const user = req.user;
      ds.ds.metadata.model_granted_roles.forEach(e => {
      
        if (e.table == 'fullModel') {
          if (e.users?.indexOf(user._id) >= 0) { // el usuario puede ver el modelo
            result = true;
          }
          if (e.type == 'anyoneCanSee') { // Todos pueden ver el modelo.
            result = true;
          }
          if (e.groups?.length > 0) { // si el rol puede verlo lo ve
            user.role.forEach(r => {
              if (e.groups.indexOf(r) >= 0) {
                result = true;
              }
            })
          }

        } else {  // si  veo algo.
          if (e.permission == true) {
            if (e.users?.indexOf(user._id) >= 0) { // el usuario puede ver el algo de alguna tabla
              result = true;
            }
            if (e.groups?.length > 0) { // si el rol puede ver algo de alguna tabla 
              user.role.forEach(r => {
                if (e.groups.indexOf(r) >= 0) {
                  result = true;
                }
              })
            }

          }
        }
      });
    }
    return result;
  }


  /**
   * Retrieves all dashboards for the administrator, allowing filtering by external properties and tags.
   * @param req Express Request with possible filters
   * @returns Lists of dashboards classified by visibility
   */
  static async getAllDashboardToAdmin(req: Request, dss: any[]) {
    let external;
    if (req.qs.external) {
      external = JSON.parse(req.qs.external);
    }
    // Creamos un objeto de filtro dinámico
    let filter = {};
    // Recorremos las claves del objeto externalObject y las añadimos al filtro
    for (let key in external) {
      filter[`config.external.${key}`] = external[key];
    }
    filter = Object.entries(filter).reduce((acc, [clave, valor]) => {
      acc[clave] = valor;
      return acc;
    }, {});
    try {
      //si no lleva filtro, pasamos directamente a recuperarlos todos
      const dashboards = JSON.stringify(filter) !== '{}' ?
        await DashboardController.findAllDashboardsWithMeta({ $or: Object.entries(filter).map(([clave, valor]) => ({ [clave]: valor })) }, { includeInactive: true }) :
        await DashboardController.findAllDashboardsWithMeta({}, { includeInactive: true });
      const openDashboards = [];
      const privateDashboards = [];
      const groupDashboards = [];
      const commonDashboards = [];





      for (const dashboard of dashboards) {
        // Normalize legacy visibility values
        DashboardController.normalizeVisibility(dashboard);
        const ds = dss.find( e=> e._id.toString() == dashboard.config.ds._id.toString() ); 
        if( ds ){
            // Obtain the name of the data source
            dashboard.config.ds.name = ds.ds?.metadata?.model_name ?? 'N/A';
              dashboard.config.ds.type = ds.ds?.connection?.type ?? 'N/A';
         }else{
            dashboard.config.ds.name = ds?.ds?.metadata?.model_name ?? 'N/A';
              dashboard.config.ds.type = ds?.ds?.connection?.type ?? 'N/A';
          }


        switch (dashboard.config.visible) {
          case 'open':
            openDashboards.push(dashboard)
            break
          case 'private':
            privateDashboards.push(dashboard)
            break
          case 'group':
            groupDashboards.push(dashboard)
            break
          case 'common':
            commonDashboards.push(dashboard)
            break
        }
      }

      // Resolver los grupos de todos los dashboards de tipo 'group' en una única query, en vez de una por dashboard
      if (groupDashboards.length > 0) {
        const allGroupIds = new Set<string>();
        groupDashboards.forEach(dashboard => {
          const ids: any[] = Array.isArray(dashboard.group) ? dashboard.group : [dashboard.group];
          ids.forEach(id => id && allGroupIds.add(id.toString()));
        });
        const groupDocs = await Group.find({ _id: { $in: Array.from(allGroupIds) } }).exec();
        const groupsById = new Map(groupDocs.map(g => [g._id.toString(), g]));
        groupDashboards.forEach(dashboard => {
          const ids: any[] = Array.isArray(dashboard.group) ? dashboard.group : [dashboard.group];
          dashboard.group = ids.map(id => id && groupsById.get(id.toString())).filter(Boolean);
        });
      }

      //apliquem filtrat per tags desde URL
      let tags: Array<any> = req.qs.tags;

      if (_.isEmpty(tags)) {
        return [openDashboards, privateDashboards, groupDashboards, commonDashboards];
      } else {
        tags = req.qs.tags.split(',');
        const openDashboardsTags = []
        const privateDashboardsTags = []
        const groupDashboardsTags = []
        const commonDashboardsTags = []

        tags.forEach(tag => {
          openDashboards.forEach(dbs => {
            if (dbs.config.tag != undefined && Array.isArray(dbs.config.tag) && dbs.config.tag.includes(tag)) {
              dbs.config.tag.forEach(t => {
                if (t === tag) {
                  openDashboardsTags.push(dbs)
                }
              })
            }
          })
          privateDashboards.forEach(dbs => {
            if (dbs.config.tag != undefined && Array.isArray(dbs.config.tag) && dbs.config.tag.includes(tag)) {
              dbs.config.tag.forEach(t => {
                if (t === tag) {
                  privateDashboardsTags.push(dbs)
                }
              })
            }
          })
          groupDashboards.forEach(dbs => {
            if (dbs.config.tag != undefined && Array.isArray(dbs.config.tag) && dbs.config.tag.includes(tag)) {
              dbs.config.tag.forEach(t => {
                if (t === tag) {
                  groupDashboardsTags.push(dbs)
                }
              })
            }
          })
          commonDashboards.forEach(dbs => {
            if (dbs.config.tag != undefined && Array.isArray(dbs.config.tag) && dbs.config.tag.includes(tag)) {
              dbs.config.tag.forEach(t => {
                if (t === tag) {
                  commonDashboardsTags.push(dbs)
                }
              })
            }
          })
        })

        return [openDashboardsTags, privateDashboardsTags, groupDashboardsTags, commonDashboardsTags];
      }



    } catch (err) {
      console.log(err);
      throw new HttpException(400, 'Error loading dashboards for admin')
    }
  }
  /**
   * Recupera un datasource por id y le aplica el filtrado de seguridad del modelo (tablas y
   * columnas prohibidas según los permisos del usuario de la petición). Usado tanto por
   * getDashboard como por getDataSourceModel para no duplicar la lógica de seguridad.
   */
  static async getSecuredDataSource(datasourceId: string, req: Request) {
    const datasource = await DataSource.findById(datasourceId);
    if (!datasource) {
      return null;
    }

    // Convertir a objeto JSON
    const toJson = JSON.parse(JSON.stringify(datasource));

    const userGroups = req.user.role;
    const includesAdmin = req.user.role.includes("135792467811111111111110");
    // Anonymous user opens public links (#/public/:id): skips forbidden tables/columns only when ANONYMOUS_USER_VISIBILITY_RESTRICTED is false
    const isAnonymous = DashboardController.isUnrestrictedAnonymousUser(req.user);

    // Filtrar tablas y columnas prohibidas
    const uniquesForbiddenTables = isAnonymous ? [] : DashboardController.getForbiddenTables(toJson, userGroups, req.user._id);
    const uniquesForbiddenColumns = isAnonymous ? [] : DashboardController.getForbiddenColumns(toJson, userGroups, req.user._id);

    if (!includesAdmin && !isAnonymous) {
      // Ocultar tablas prohibidas
      if (uniquesForbiddenTables.length > 0 && toJson.ds.model.tables) {
        toJson.ds.model.tables.forEach(table => {
          if (uniquesForbiddenTables.includes(table.table_name)) {
            table.visible = false;
          }
        });
      }
    }

    // Inicializar relaciones de tablas
    toJson.ds.model.tables.forEach(table => {
      table.relations.forEach(r => {
        r.autorelation ??= false;
        r.bridge ??= false;
      });
    });

    // Ocultar columnas prohibidas en modelo
    uniquesForbiddenColumns.forEach(fc => {
      const table = toJson.ds.model.tables.find(t => t.table_name === fc.table);
      const column = table?.columns.find(c => c.column_name === fc.column);
      if (column) column.visible = false;
    });

    const ds = {
      _id: datasource._id,
      model: toJson.ds.model,
      name: toJson.ds.metadata.model_name
    };

    return { datasource, toJson, ds, uniquesForbiddenTables, includesAdmin };
  }

  /**
   * Retrieves a specific dashboard by ID and user permissions.
   * @param req Express Request with dashboard ID and user
   * @param res Express Response to send the result
   * @param next NextFunction for error handling
   */
  static async getDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req['user']._id
      const userGroups = req['user'].role
      const userRoles = (
        await Group.find({ _id: { $in: userGroups } }).exec()
      ).map(group => group.name)
      const userGroupDashboards = (
        await Dashboard.find(
          { group: { $in: userGroups } },
          'config.title config.visible group'
        ).exec()
      )
        .map(dashboard => dashboard._id)
        .filter(id => id.toString() === req.params.id)

      try {
        // Obtener el dashboard
        const dashboard = await Dashboard.findById(req.params.id);
        if (!dashboard) {
          return next(new HttpException(500, 'Dashboard not found with this id'));
        }

        // Normalize legacy visibility values
        DashboardController.normalizeVisibility(dashboard);

        // The anonymous user opens public links (#/public/:id)
        const isAnonymous = DashboardController.isAnonymousUser(req.user);
        if (DashboardController.isPublicVisibility(dashboard.config.visible) && !isAnonymous && !DashboardController.canManagePublicDashboards(req)) {
          return next(new HttpException(403, 'Only an administrator can view public dashboards'));
        }
        // The anonymous user may only open public ("open") dashboards, never "common" or private ones
        if (isAnonymous && !DashboardController.isPublicVisibility(dashboard.config.visible)) {
          return next(new HttpException(403, "You don't have permission"));
        }

        await DashboardController.initDashboardPanels(dashboard);

        const visibilityCheck = !['open', 'common'].includes(dashboard.config.visible);
        const roleCheck =
          !userRoles.includes('EDA_ADMIN') &&
          userGroupDashboards.length === 0 &&
          dashboard.user.toString() !== user;

        if (visibilityCheck && roleCheck) {
          return next(new HttpException(500, "You don't have permission"));
        }

        if (dashboard.config.active === false && !userRoles.includes('EDA_ADMIN')) {
          return next(new HttpException(403, 'This dashboard is currently inactive'));
        }

        // Obtener el datasource asociado, ya filtrado según los permisos del usuario
        const securedDataSource = await DashboardController.getSecuredDataSource(dashboard.config.ds._id, req);
        if (!securedDataSource) {
          return next(new HttpException(400, 'Datasource not found with id'));
        }
        const { ds, uniquesForbiddenTables, includesAdmin } = securedDataSource;

        // Ocultar columnas prohibidas en paneles
        if (!includesAdmin && uniquesForbiddenTables.length > 0) {
          dashboard.config.panel?.forEach(panel => {
            if (panel.content?.query?.query?.fields) {
              panel.content.query.query.fields = panel.content.query.query.fields.filter(
                field => !uniquesForbiddenTables.includes(field.table_id)
              );
            }
          });
        }

        insertServerLog(req, 'info', 'DashboardAccessed', req.user.name, dashboard._id + '--' + dashboard.config.title);

        return res.status(200).json({ ok: true, dashboard, datasource: ds });

      } catch (err) {
        console.log(err);
        return next(new HttpException(500, 'Error processing dashboard'));
      }

    } catch (err) {
      console.log(err);
      next(err)
    }
  }

  static async getDataSourceModel(req: Request, res: Response, next: NextFunction) {
    try {
      const securedDataSource = await DashboardController.getSecuredDataSource(req.params.id, req);

      if (!securedDataSource) {
        return next(new HttpException(404, "Datasource not found with id"));
      }

      return res.status(200).json(securedDataSource.ds);

    } catch (err) {
      console.error(err);
      next(new HttpException(500, "Error searching the DataSource"));
    }
  }

  static async getIsPublic(req: Request, res: Response, next: NextFunction) {
    try {
      const dashboard = await Dashboard.findById(req.params.id, 'config.visible').exec();
      if (!dashboard) return next(new HttpException(404, 'Dashboard not found'));
      // Normalize legacy visibility values before comparing (raw legacy 'shared' means today's 'open')
      DashboardController.normalizeVisibility(dashboard);
      const isAccessible = dashboard.config.visible === 'open';
      return res.status(200).json({ isAccessible });
    } catch (err) {
      console.log(err);
      return next(new HttpException(500, 'Error checking dashboard visibility'));
    }
  }

  /**
   * Lightweight (no snapshot) change history for a single dashboard, for its sidebar's
   * "Gestor de versiones". Entries survive the dashboard's own deletion.
   */
  static async getDashboardVersions(req: Request, res: Response, next: NextFunction) {
    try {
      const qs: any = req.qs || {};
      const versions = await listVersions({
        dashboardId: req.params.id,
        date: qs.date,
        startDate: qs.startDate,
        endDate: qs.endDate,
      });
      return res.status(200).json(versions);
    } catch (err) {
      console.log(err);
      return next(new HttpException(500, 'Error loading dashboard version history'));
    }
  }

  /**
   * Full version document (including the stored snapshot) for the floating viewer. Shared by
   * the per-dashboard "Gestor de versiones" and the admin "Gestión de logs" tab.
   */
  static async getDashboardVersionDetail(req: Request, res: Response, next: NextFunction) {
    try {
      const version = await getVersionById(req.params.versionId);
      if (!version) {
        return next(new HttpException(404, 'Dashboard version not found'));
      }
      return res.status(200).json(version);
    } catch (err) {
      console.log(err);
      return next(new HttpException(500, 'Error loading dashboard version'));
    }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body

      if (DashboardController.isPublicVisibility(body.config?.visible) && !DashboardController.canManagePublicDashboards(req)) {
        return next(new HttpException(403, 'Only an administrator can create public dashboards'));
      }

      body.config.author = req.user.name;
      body.config.createdAt = new Date().toISOString();
      body.config.modifiedAt = new Date().toISOString();
      const dashboard: IDashboard = new Dashboard({
        config: body.config,
        user: req.user._id
      })

      if (body.config.visible === 'group') {
        dashboard.group = body.group
      }

      /**avoid dashboards without name */
      if (dashboard.config.title === null) { dashboard.config.title = '-' };
      //Save dashboard in db
      const dashboardCreated = await dashboard.save();

      insertServerLog(req, 'info', 'DashboardCreated', req.user.name, buildDashboardLogType(dashboard?._id, dashboard?.config?.title, 'created'))
      await recordVersion({
        dashboardId: dashboardCreated._id,
        dashboardTitle: dashboardCreated.config?.title,
        action: 'created',
        author: req.user.name,
        snapshot: { config: dashboardCreated.config, group: dashboardCreated.group },
      });

      return res.status(201).json({ ok: true, dashboard })
    } catch (err) {
      console.log(err);
      return next(new HttpException(400, 'Some error ocurred while creating the dashboard'))
    }
  }

  /**
   * Imports a dashboard keeping its _id (JSON import or a dashboard sent from another Edalitics instance).
   * - Groups are matched by name in this instance (groupsName labels); unknown groups are dropped,
   *   which never opens the dashboard because groups only grant access.
   * - New dashboard: owned by the user with the same email (userEmail label) or by the importing user.
   * - Existing dashboard: config and groups are overwritten, the owner is kept.
   */
  static async importDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body;
      if (!body?.config) {
        return next(new HttpException(400, 'Dashboard config is required'));
      }
      // Files exported by Mongo tools may contain { $oid }; files without _id get a new one
      let id = (typeof body._id === 'object' ? body._id?.$oid : body._id) || String(new mongoose.Types.ObjectId());
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(new HttpException(400, 'Invalid dashboard _id'));
      }

      // Same id or same title as an existing dashboard: ask, overwrite it or create a renamed copy
      const action = ImportConflictService.parseAction(req.qs.onConflict);
      if (action === 'rename') {
        const newName = String(req.qs.name || '').trim();
        if (!newName) return next(new HttpException(400, 'The new name of the dashboard is required'));
        body.config.title = newName;
        id = String(new mongoose.Types.ObjectId());
      }
      if (action) {
        const existing = (action !== 'rename' ? await Dashboard.findById(id) : null)
          || await ImportConflictService.findDashboardByName(body.config.title);
        if (existing && action !== 'overwrite') {
          return ImportConflictService.sendConflict(res, { _id: String(existing._id), name: existing.config?.title });
        }
        if (existing) id = String(existing._id);
      }

      const { group, ownerId, report } = await ObjectTransferService.resolveDashboardReferences(body);
      if (body.config.title === null || body.config.title === undefined) body.config.title = '-';

      let dashboard = await Dashboard.findById(id);
      const created = !dashboard;
      if (created) {
        dashboard = new Dashboard({ _id: id, config: body.config, user: ownerId || req.user._id, group });
      } else {
        dashboard.config = body.config;
        dashboard.group = group as any;
        dashboard.markModified('config');
      }
      await dashboard.save();

      // Warn when the data model used by the dashboard does not exist in this instance
      const dsId = body.config?.ds?._id;
      const dataSourceMissing = dsId && mongoose.Types.ObjectId.isValid(dsId) ? !(await DataSource.exists({ _id: dsId })) : !!dsId;

      return res.status(created ? 201 : 200).json({
        ok: true,
        created,
        _id: id,
        ownerMatched: created ? !!ownerId : undefined,
        dataSourceMissing,
        permissions: report
      });
    } catch (err) {
      console.log(err);
      return next(new HttpException(500, 'Error importing dashboard'));
    }
  }

  /** Returns a dashboard ready to be exported or sent to another instance, labelled with group and owner names. */
  static async exportDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const dashboard = await ObjectTransferService.buildDashboardExport(req.params.id);
      if (!dashboard) return next(new HttpException(404, 'Dashboard not found'));
      return res.status(200).json({ ok: true, dashboard });
    } catch (err) {
      console.log(err);
      return next(new HttpException(500, 'Error exporting dashboard'));
    }
  }

  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body;

      try {
        const dashboard = await Dashboard.findById(req.params.id)
        if (!dashboard) {
          return next(
            new HttpException(400, 'Dashboard not exist with this id')
          )
        }

        if (!DashboardController.canManagePublicDashboards(req)) {
          if (DashboardController.isPublicVisibility(body.config?.visible)) {
            return next(new HttpException(403, 'Only an administrator can make a dashboard public'));
          }
          if (DashboardController.isPublicVisibility(dashboard.config.visible)) {
            return next(new HttpException(403, 'You do not have permission to modify a public dashboard'));
          }
        }

        const previousTitle = dashboard.config?.title || '-'
        const previousVisibility = dashboard.config?.visible || '-'

        dashboard.config = body.config
        dashboard.group = body.group
        /**avoid dashboards without name */
        if (dashboard.config.title === null) { dashboard.config.title = '-' };

        // Normalize tags to always be an array of strings
        if (dashboard.config.tag) {
          const rawTags: any = dashboard.config.tag;
          if (!Array.isArray(rawTags)) {
            // If it's not an array, convert it to an array
            dashboard.config.tag = [typeof rawTags === 'string' ? rawTags : (rawTags.value || rawTags.label || String(rawTags))];
          } else {
            // Ensure all elements are strings
            dashboard.config.tag = rawTags.map((tag: any) =>
              typeof tag === 'string' ? tag : (tag.value || tag.label || String(tag))
            );
          }
        }

        try {
          const dashboardToUpdate = await dashboard.save();

          const updatedTitle = dashboard?.config?.title || '-'
          const updatedVisibility = dashboard?.config?.visible || '-'
          insertServerLog(req, 'info', 'DashboardUpdated', req.user.name, buildDashboardLogType(dashboard?._id, updatedTitle, 'updated'))
          await recordVersion({
            dashboardId: dashboardToUpdate._id,
            dashboardTitle: updatedTitle,
            action: 'updated',
            author: req.user.name,
            snapshot: { config: dashboardToUpdate.config, group: dashboardToUpdate.group },
          });
          if (previousTitle !== updatedTitle) {
            insertServerLog(req, 'info', 'DashboardRenamed', req.user.name, buildDashboardLogType(dashboard?._id, updatedTitle, `renamed_from:${previousTitle}`))
          }
          if (previousVisibility !== updatedVisibility) {
            insertServerLog(req, 'info', 'DashboardVisibilityChanged', req.user.name, buildDashboardLogType(dashboard?._id, updatedTitle, `visibility:${previousVisibility}->${updatedVisibility}`))
          }

          return res.status(200).json({ ok: true, dashboard })
        } catch (err) {
          return next(new HttpException(500, 'Error updating dashboard'))
        }
      } catch (error) {
        console.log(error);
        return next(new HttpException(500, 'Error searching the dashboard'))
      }

    } catch (error) {
      console.log(error);
      return next(new HttpException(500, 'Error updating dashboard'))
    }
  }

  /**
   * Updates a specific field of a dashboard.
   * 
   * @param {Request} req - Express request object
   * @param {Response} res - Express response object
   * @param {NextFunction} next - Express next middleware function
   * 
   * @description
   * Expects 'id' in req.params and 'data' (containing 'key' and 'newValue') in req.body.
   * If 'config.visible' is updated to a value other than 'group', 'group' is set to an empty array.
   * 
   * @throws {HttpException} 400 for update errors, 404 if dashboard not found
   */
  static async updateSpecific(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { data } = req.body;
      const { key, newValue } = data;

      const previousDashboard = await Dashboard.findById(id).exec();
      const previousTitle = previousDashboard?.config?.title || '-';
      const previousVisibility = previousDashboard?.config?.visible || '-';

      let updateObj: any = { [key]: newValue };

      if (key === 'config.visible' && newValue !== 'group') {
        updateObj = {
          ...updateObj,
          group: []
        };
      }

      if (!DashboardController.canManagePublicDashboards(req)) {
        if (key === 'config.visible' && DashboardController.isPublicVisibility(newValue)) {
          return next(new HttpException(403, 'Only an administrator can make a dashboard public'));
        }
        const current = await Dashboard.findById(id, 'config.visible').exec();
        if (DashboardController.isPublicVisibility(current?.config?.visible)) {
          return next(new HttpException(403, 'You do not have permission to modify a public dashboard'));
        }
      }

      const dashboard = await Dashboard.findByIdAndUpdate(
        id,
        { $set: updateObj },
        { new: true, runValidators: true }
      );

      if (!dashboard) {
        return next(
          new HttpException(404, 'Dashboard not found with this id')
        );
      }

      const updatedTitle = dashboard?.config?.title || '-';
      const updatedVisibility = dashboard?.config?.visible || '-';
      if (key === 'config.title' && previousTitle !== updatedTitle) {
        insertServerLog(req, 'info', 'DashboardRenamed', req.user.name, buildDashboardLogType(dashboard?._id, updatedTitle, `renamed_from:${previousTitle}`));
      }
      if (key === 'config.visible' && previousVisibility !== updatedVisibility) {
        insertServerLog(req, 'info', 'DashboardVisibilityChanged', req.user.name, buildDashboardLogType(dashboard?._id, updatedTitle, `visibility:${previousVisibility}->${updatedVisibility}`));
      }

      return res.status(200).json({ ok: true, dashboard });

    } catch (err) {
      console.log(err);
      return next(
        new HttpException(
          400,
          'Some error occurred while updating the dashboard'
        )
      );
    }

  }

  static async delete(req: Request, res: Response, next: NextFunction) {
    try {
      if (!DashboardController.canManagePublicDashboards(req)) {
        const current = await Dashboard.findById(req.params.id, 'config.visible').exec();
        if (DashboardController.isPublicVisibility(current?.config?.visible)) {
          return next(new HttpException(403, 'You do not have permission to delete a public dashboard'));
        }
      }

      const dashboard = await Dashboard.findByIdAndDelete(req.params.id);

      if (!dashboard) {
        return next(
          new HttpException(400, 'Dashboard with this id does not exist')
        );
      }

      insertServerLog(req, 'info', 'DashboardDeleted', req.user.name, buildDashboardLogType(dashboard?._id, dashboard?.config?.title, `deleted--id:${dashboard?._id}`))
      await recordVersion({
        dashboardId: dashboard._id,
        dashboardTitle: dashboard?.config?.title,
        action: 'deleted',
        author: req.user.name,
      });

      return res.status(200).json({ ok: true, dashboard });

    } catch (err) {
      console.log(err);
      return next(new HttpException(500, 'Error removing dashboard'));
    }
  }


  static async initDashboardPanels(dashboard: any) {
    const panels = dashboard.config.panel || [];

    if (!panels.length) return;

    // Map panel.id -> referenced dashboard ID
    const importedPanelMap: Record<string, string> = {};

    for (const panel of panels) {
      const panelDashboardId = panel.dashboard?._id;
      if (panelDashboardId && panelDashboardId !== dashboard._id) {
        importedPanelMap[panel.id] = panelDashboardId;
      }
    }

    const referencedDashboardIds = [...new Set(Object.values(importedPanelMap))];

    if (!referencedDashboardIds.length) return;

    // Fetch all referenced dashboards in a single query
    const dashboards = await Dashboard.find({
      _id: { $in: referencedDashboardIds }
    });

    const dashboardsById = dashboards.reduce((acc, dash) => {
      acc[dash._id.toString()] = dash;
      return acc;
    }, {} as Record<string, any>);

    for (const panel of panels) {
      const referencedDashboardId = importedPanelMap[panel.id];
      if (!referencedDashboardId) continue;

      const referencedDashboard = dashboardsById[referencedDashboardId];
      if (!referencedDashboard) continue;

      // Buscar el panel que tenga el mismo ID que este dentro del dashboard importado
      const matchedPanel = referencedDashboard.config?.panel?.find(
        (p: any) => p.id === panel.id
      );

      if (matchedPanel?.content) {
        panel.content = matchedPanel.content;
      }
    }
  }


  /**
   *  Filtra tablas prohibidas en un modelo de datos. Devuelve el listado de tablas prohibidas para un usuario.
   */
  static getForbiddenTables(
    dataModelObject: any,
    userGroups: Array<String>,
    user: string
  ) {
    let forbiddenTables = [];
    if (dataModelObject.ds.metadata.model_granted_roles.length > 0) { /** SI HAY PERMISOS DEFINIDOS. SI NO, NO HAY SEGURIDAD */
      if (dataModelObject.ds.metadata.model_granted_roles.filter(r => r.type == "anyoneCanSee" && r.permission == true).length > 0) {
        // En el caso de que cualquier usuario pueda ver el modelo y tengamos un esquema benevolente
        forbiddenTables = this.getForbiddenTablesOpen(dataModelObject, userGroups, user);
      } else {
        // En el caso de que tan sólo pueda ver las tablas para las que tengo permiso explicito
        forbiddenTables = this.getForbiddenTablesClose(dataModelObject, userGroups, user);
      }
    }
    return forbiddenTables;
  }


  /**
   *  Filtra columnas  prohibidas en un modelo de datos. Devuelve el listado de columnas prohibidas para un usuario.
   */
  static getForbiddenColumns(
    dataModelObject: any,
    userGroups: Array<String>,
    user: string
  ) {
    let forbiddenColumns = [];
    // Check if model have open or closed security
    let open =  (dataModelObject.ds.metadata.model_granted_roles.filter(r => r.type == "anyoneCanSee" && r.permission == true).length > 0)  


    if (dataModelObject.ds.metadata.model_granted_roles.length > 0) { /** SI HAY PERMISOS DEFINIDOS. SI NO, NO HAY SEGURIDAD */
      
      /** SI TENGO LA COLUMNA PROHIVIDA.... */
      if (dataModelObject.ds.metadata.model_granted_roles.filter(r => r.none == true).length > 0) {
        dataModelObject.ds.metadata.model_granted_roles.filter(r => r.none == true).forEach(c => {
          if (c.users?.includes(user)) {
            forbiddenColumns.push(c);
          }
          userGroups.forEach(g => {
            if (c.groups?.includes(g)) {
              forbiddenColumns.push(c);
            }
          });
        });
      }
    }

    let allowedColumns = [];
    // puede ser que me den permiso sobre una columna.
    // entonces tengo prohivida toda la tabla excepto esa columna en el caso de un modelo cerrado.
    if ((eda_api_config.custom_behaviour?.RESTRICT_TABLE_TO_GRANTED_COLUMN ?? true) &&
      dataModelObject.ds.metadata.model_granted_roles.length > 0) { /** SI HAY PERMISOS DEFINIDOS. SI NO, NO HAY SEGURIDAD */
      if ( open != true &&  // si el modelo es cerrado.
        dataModelObject.ds.metadata.model_granted_roles.filter(r => r.global == false && r.none == false).length > 0) {
        dataModelObject.ds.metadata.model_granted_roles.filter(r => r.global == false && r.none == false  ).forEach(c => {
         // para dada columna que digo que puedes ver.  
         // dejas de poder ver el resto de la tabla.
         // todo o algun valor
         
          if (c.users?.includes(user)) {
            allowedColumns.push(c);
          }
          userGroups.forEach(g => {
            if (c.groups?.includes(g)) {
              allowedColumns.push(c);
            }
          });
        });
      }
    }
    // para todas las columnas permitidas de una tabla. El resto estan prohividas.
    allowedColumns.forEach(c => {
      let table = dataModelObject.ds.model.tables.filter(t => t.table_name == c.table)[0] // me da un array de un elemento
      let columns = table.columns.filter(col => col.column_name != c.column);
      columns = this.convertColumnToForbiddenColumn(columns, c);
      forbiddenColumns = forbiddenColumns.concat(columns);
    });

    // si tengo permiso de mas de una columna de una tabla debo quitarla de forbiden columns.
    allowedColumns.forEach(a => {
      forbiddenColumns = forbiddenColumns.filter( c=> !( c.table == a.table  && c.column == a.column ) )
    });

    const unique = (value, index, self) => {
      return self.indexOf(value) === index
    }
    let uniquesForbiddenColumns= forbiddenColumns.filter(unique);


    return uniquesForbiddenColumns;
  }


/**
 * En los filtros. Si dejo visibilidad sobre una columna. El resto de columnas de la tabla
 * se convierten en prohividas. Pero tengo columnas normales y no columnas de filtros
 * Por eso hay que convertirlas al formato de columna de filtro.
 */
static  convertColumnToForbiddenColumn(columns: any[], sample: any): any[] {
  return columns.map(col => ({ ...sample, column: col.column_name , none: true, value: ['(x => None)'] }));
}


  /**
   *  Filtra tablas prohividas en un modelo de datos. Devuelve el listado de tablas prohividas para un usuario. 
   *  SUPONIENDO QUE PUEDE VER TODAS EN LAS QUE NO HAY SEGURIDAD Y LAS SUYAS FILTRADAS. 
   *  TAN SÓLO NO VE AQUELLAS EN LAS QUE SE LE HA NEGADO EL ACCESO.
   */
  static getForbiddenTablesOpen(
    dataModelObject: any,
    userGroups: Array<String>,
    user: string
  ) {
    let forbiddenTables = [];
    const allTables = [];
    let allowedTablesBySecurityForOthers = []; // Si otros lo ven. Yo no lo puedo ver (en modelos exclusivos)
    let allowedTablesBySecurityForMe = [];
    dataModelObject.ds.model.tables.forEach(e => {
      allTables.push(e.table_name)
    })
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      for (
        var i = 0; i < dataModelObject.ds.metadata.model_granted_roles.length; i++) {
        if (
          /** Si NO puedo ver la tabla */
          dataModelObject.ds.metadata.model_granted_roles[i].column === 'fullTable' &&
          dataModelObject.ds.metadata.model_granted_roles[i].permission === false
        ) {
          if (dataModelObject.ds.metadata.model_granted_roles[i].users !== undefined) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].users.length; j++) {
              if (
                dataModelObject.ds.metadata.model_granted_roles[i].users[j] == user
              ) {
                forbiddenTables.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              }
            }
          }
        }
      }
    }

    /** TAULES OCULTES PER EL GRUP */
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      for (
        var i = 0;
        i < dataModelObject.ds.metadata.model_granted_roles.length;
        i++
      ) {
        if (
          dataModelObject.ds.metadata.model_granted_roles[i].column === 'fullTable' &&
          dataModelObject.ds.metadata.model_granted_roles[i].permission === false
        ) {
          if (
            dataModelObject.ds.metadata.model_granted_roles[i].groups !==
            undefined
          ) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].groups.length; j++) {
              if (userGroups.includes(dataModelObject.ds.metadata.model_granted_roles[i].groups[j])) {
                forbiddenTables.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              }
            }
          }
        }
      }
    }
    //console.log('Tablas prohividas para el grupo');
    //console.log(forbiddenTables);


    /** allowed tables by security */
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      for (var i = 0; i < dataModelObject.ds.metadata.model_granted_roles.length; i++) {
        if (
          dataModelObject.ds.metadata.model_granted_roles[i].column === 'fullTable' &&
          dataModelObject.ds.metadata.model_granted_roles[i].permission === true
        ) {
          if (
            dataModelObject.ds.metadata.model_granted_roles[i].users !== undefined) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].users.length; j++) {
              if (dataModelObject.ds.metadata.model_granted_roles[i].users[j] != user) {
                allowedTablesBySecurityForOthers.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              } else {
                allowedTablesBySecurityForMe.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              }
            }
          }
        }
      }
    }

    //console.log('Tablas permitidas para otros');
    //console.log(allowedTablesBySecurityForOthers);
    //console.log('Tablas permitidas para mi');
    //console.log(allowedTablesBySecurityForMe);

    /** puedo ver la tabla porque puedo ver datos de una columna */
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      for (var i = 0; i < dataModelObject.ds.metadata.model_granted_roles.length; i++) {
        if ( /** puedo ver valores de una columna de la tabla */
          dataModelObject.ds.metadata.model_granted_roles[i].global === false &&
          dataModelObject.ds.metadata.model_granted_roles[i].none === false &&
          dataModelObject.ds.metadata.model_granted_roles[i].value.length > 0
        ) {
          if (
            dataModelObject.ds.metadata.model_granted_roles[i].users !== undefined) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].users.length; j++) {
              if (dataModelObject.ds.metadata.model_granted_roles[i].users[j] != user) {
                allowedTablesBySecurityForOthers.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              } else {
                allowedTablesBySecurityForMe.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              }
            }
          }
        }
      }
    }

    //console.log('Tablas permitidas para otros');
    //console.log(allowedTablesBySecurityForOthers);
    //console.log('Tablas permitidas para mi');
    //console.log(allowedTablesBySecurityForMe);

    /** TAULES PERMESES PER EL GRUP */
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      for (var i = 0; i < dataModelObject.ds.metadata.model_granted_roles.length; i++) {
        if (dataModelObject.ds.metadata.model_granted_roles[i].column === 'fullTable' &&
          dataModelObject.ds.metadata.model_granted_roles[i].permission === true) {
          if (dataModelObject.ds.metadata.model_granted_roles[i].groups !== undefined) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].groups.length; j++) {
              if (!userGroups.includes(dataModelObject.ds.metadata.model_granted_roles[i].groups[j])) {
                allowedTablesBySecurityForOthers.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              } else {
                allowedTablesBySecurityForMe.push(dataModelObject.ds.metadata.model_granted_roles[i].table)
              }
            }
          }
        }
      }
    }

    const unique = (value, index, self) => {
      return self.indexOf(value) === index
    }

    let uniquesForbiddenTables = forbiddenTables.filter(unique);


    allowedTablesBySecurityForOthers = allowedTablesBySecurityForOthers.filter(unique)
    allowedTablesBySecurityForMe = allowedTablesBySecurityForMe.filter(unique)

    //console.log('Tablas permitidas para otros por grupo');
    //console.log(allowedTablesBySecurityForOthers);
    //console.log('Tablas permitidas para mi');
    //console.log(allowedTablesBySecurityForMe);

    allowedTablesBySecurityForMe.forEach(e => {
      allowedTablesBySecurityForOthers = allowedTablesBySecurityForOthers.filter(
        item => item != e
      )
    })
    uniquesForbiddenTables = uniquesForbiddenTables.concat(allowedTablesBySecurityForOthers);
    uniquesForbiddenTables = uniquesForbiddenTables.filter(unique);

    return uniquesForbiddenTables;
  }



  /**
   *  Filtra tablas prohividas en un modelo de datos. Devuelve el listado de tablas prohividas para un usuario. 
   *  SUPONIENDO QUE PUEDE VER SOLO AQUELLAS TABLAS PARA LAS QUE TIENE PERMISO EXPLICITO.
   */
  static getForbiddenTablesClose(
    dataModelObject: any,
    userGroups: Array<String>,
    user: string
  ) {

    /**
     * Lógica del proceso: cojo todas las tablas .
     * Recupero las tablas que puedo ver explicitamente y quto las que por algún motivo no  puedo ver.
     * Las tablas prohividas son las que están en el listado todas las tablas y no están permitidas explicitamente 
     * 
     * puedo ver todas las tablas menos las que tengo explicitamente prohibida
     * 
     * 
     */

    const allTables = [];
    let allowedTablesBySecurityForMe = [];
    let forbiddenTables = [];
    dataModelObject.ds.model.tables.forEach(e => {
      allTables.push(e.table_name)
    })

    // Aqui marco las tablas que si que puedo ver. El resto están prohividas
    /** allowed tables by security */
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      // Si el usuario puede ver todo el modelo.
      if (dataModelObject.ds.metadata.model_granted_roles.filter(r => r.table == 'fullModel'
        && r.column == 'fullModel'
        && r.permission == true
        && r.users?.includes(user)
      ).length > 0) {
        // El usuairo puede ver todo.
        allowedTablesBySecurityForMe = _.cloneDeep(allTables);
      }
      // Excepto lo que le prohibo  explicitamente.                                                         
      dataModelObject.ds.metadata.model_granted_roles.forEach(r => {
        if (r.column == 'fullTable' && r.users?.includes(user) && r.permission == false) {
          forbiddenTables.push(r.table);
        }
      });;

      // Si el grupo puede ver todo el modelo.
      let groupCan = 0;
      userGroups?.forEach(
        group => {
          if (dataModelObject.ds.metadata.model_granted_roles.filter(r => r.table == 'fullModel'
            && r.permission == true
            && r.groups?.includes(group)
          ).length > 0) {
            // El grupo  puede ver todo.
            groupCan = 1;
          }
        }
      );
      if (groupCan == 1) {
        allowedTablesBySecurityForMe = _.cloneDeep(allTables);
      }


      // Excepto lo que le prohibo  explicitamente al grupo
      userGroups?.forEach(
        group => {
          const forbidden = dataModelObject.ds.metadata.model_granted_roles.filter(r => r.column == 'fullTable'
            && r.permission == false
            && r.groups?.includes(group)
          )
          if (forbidden.length > 0) {
            forbidden.forEach(r => forbiddenTables.push(r.table));
          }
        }
      );



      // esto es para los usuarios.
      for (var i = 0; i < dataModelObject.ds.metadata.model_granted_roles.length; i++) {
        if (
          dataModelObject.ds.metadata.model_granted_roles[i].column === 'fullTable' &&
          dataModelObject.ds.metadata.model_granted_roles[i].permission === true
        ) {
          if (
            dataModelObject.ds.metadata.model_granted_roles[i].users !== undefined) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].users.length; j++) {
              if (dataModelObject.ds.metadata.model_granted_roles[i].users[j] == user) {
                allowedTablesBySecurityForMe.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              }
            }
          }
        }
      }
    }
    //console.log('Tablas que el usuario puede ver', allowedTablesBySecurityForMe );

    /** puedo ver la tabla porque puedo ver datos de una columna */
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      for (var i = 0; i < dataModelObject.ds.metadata.model_granted_roles.length; i++) {
        if ( /** puedo ver valores de una columna de la tabla */
          dataModelObject.ds.metadata.model_granted_roles[i].global === false &&
          dataModelObject.ds.metadata.model_granted_roles[i].none === false &&
          dataModelObject.ds.metadata.model_granted_roles[i].value.length > 0
        ) {
          if (dataModelObject.ds.metadata.model_granted_roles[i].users !== undefined) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].users.length; j++) {
              if (dataModelObject.ds.metadata.model_granted_roles[i].users[j] == user) {
                allowedTablesBySecurityForMe.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              }
            }
          }
        }
      }
    }
    //console.log('Tablas PERMITIDAS   para el usuario porque pueden ver una columna',allowedTablesBySecurityForMe );


    /** TAULES PERMESES PER EL GRUP */
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      for (var i = 0; i < dataModelObject.ds.metadata.model_granted_roles.length; i++) {
        if (dataModelObject.ds.metadata.model_granted_roles[i].column === 'fullTable' &&
          dataModelObject.ds.metadata.model_granted_roles[i].permission === true) {
          if (dataModelObject.ds.metadata.model_granted_roles[i].groups !== undefined) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].groups.length; j++) {
              if (userGroups.includes(dataModelObject.ds.metadata.model_granted_roles[i].groups[j])) {
                allowedTablesBySecurityForMe.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              }
            }
          }
        }
      }
    }

    // Check if the user has permission to view the table based on column visibility
    if (dataModelObject.ds.metadata.model_granted_roles !== undefined) {
      for (var i = 0; i < dataModelObject.ds.metadata.model_granted_roles.length; i++) {
        // Verify if the user has access to at least one column in the table
        if (
          dataModelObject.ds.metadata.model_granted_roles[i].global === false &&
          dataModelObject.ds.metadata.model_granted_roles[i].none === false &&
          dataModelObject.ds.metadata.model_granted_roles[i].value.length > 0
        ) {
          if (dataModelObject.ds.metadata.model_granted_roles[i].groups !== undefined) {
            for (var j = 0; j < dataModelObject.ds.metadata.model_granted_roles[i].groups.length; j++) {
              if (userGroups.includes(dataModelObject.ds.metadata.model_granted_roles[i].groups[j])) {
                allowedTablesBySecurityForMe.push(dataModelObject.ds.metadata.model_granted_roles[i].table);
              }
            }
          }
        }
      }
    }
    // puedo ver todas las tablas menos las que tengo explicitamente prohibidas
    allowedTablesBySecurityForMe = allowedTablesBySecurityForMe.filter(t => !forbiddenTables.includes(t));
    forbiddenTables = allTables.filter(t => !allowedTablesBySecurityForMe.includes(t));
    return forbiddenTables;
  }


  /**
   * Executa una consulta EDA per un dashboard
   */
  static async execQuery(req: Request, res: Response, next: NextFunction) {
    let builtQuery = ''

    try {
      const anonymousDenied = await DashboardController.checkAnonymousQueryScope(req);
      if (anonymousDenied) return next(new HttpException(403, anonymousDenied));
      const ddlKeyword = SqlGuardUtil.findDdlInQuery(req.body.query);
      if (ddlKeyword) return next(new HttpException(400, `DDL and data-modifying statements are not allowed in queries (${ddlKeyword})`));

      let connectionProps: any;
      if (req.body.dashboard?.connectionProperties !== undefined) connectionProps = req.body.dashboard.connectionProperties;
      const connection = await ManagerConnectionService.getConnection(req.body.model_id, connectionProps);
      const dataModel = await connection.getDataSource(req.body.model_id, req.qs.properties)
      /**--------------------------------------------------------------------------------------------------------- */
      /**Security check */
      const allowed = DashboardController.securityCheck(dataModel, req.user)
      if (!allowed) {
        return next(
          new HttpException(
            500,
            `Sorry, this DataModel has security activated: you are not allowed here, contact your administrator`
          )
        )
      }




      const dataModelObject = JSON.parse(JSON.stringify(dataModel));

      const edaQueryResult = await DashboardController.buildEdaQuery(req.body.query, dataModelObject, req.user, connection);
      if ('forbidden' in edaQueryResult) {
        if (edaQueryResult.forbidden === 'noDataAllowed') {
          console.log('you cannot see any data');
          return res.status(200).json([['noDataAllowed'], [[]]]);
        } else {
          console.log('you are not allowed to user this filters');
          return res.status(200).json([['noFilterAllowed'], [[]]]);
        }
      }
      const { query, myQuery, mylabels } = edaQueryResult;

      if (!myQuery.forSelector) {
        const mandatoryFilterMissing = await DashboardController.isMandatoryFilterMissing(
          req.body.dashboard?.dashboard_id,
          req.body.dashboard?.panel_id,
          myQuery.filters,
          req.body.dashboard?.liveFilters
        );
        if (mandatoryFilterMissing) {
          console.log('a mandatory global filter has no value, query blocked');
          return res.status(200).json([['mandatoryFilterMissing'], [[]]]);
        }
      }

      builtQuery = query;

      /**---------------------------------------------------------------------------------------------------------*/

      console.log(
        '\x1b[32m%s\x1b[0m',
        `QUERY for user ${req.user.name}, with ID: ${req.user._id
        },  at: ${formatDate(new Date())}  for Dashboard:${req.body.dashboard?.dashboard_id
        } and Panel:${req.body.dashboard?.panel_id}  `
      )
      console.log(query)
      console.log('\n-------------------------------------------------------------------------------\n');

      /**cached query */
      let cacheEnabled =
        dataModelObject.ds.metadata.cache_config &&
        dataModelObject.ds.metadata.cache_config.enabled

      const cachedQuery = cacheEnabled
        ? await CachedQueryService.checkQuery(req.body.model_id, query, 'EDA')
        : null

        
      


      let output;

  if (!cachedQuery) {
    // Conexión y consulta
    connection.client = await connection.getclient();
    const getResults = await connection.execQuery(query);

    let numerics: string[] = [];

    // Normalización de números si es Oracle o MySQL
    if (dataModel.ds.connection.type == 'oracle' || dataModel.ds.connection.type == 'mysql') {
      req.body.query.fields.forEach((e, i) => {
        numerics.push(e.column_type === 'numeric' ? 'true' : 'false');
      });
    }

    let results: any[] = [];

    for (let i = 0, n = getResults.length; i < n; i++) {
      const r = getResults[i];
      const outputRow = Object.keys(r).map((key, ind) => {
        if (dataModel.ds.connection.type == 'oracle' || dataModel.ds.connection.type == 'mysql') {
          if (numerics[ind] === 'true') {
            const res = parseFloat(r[key]);
            return isNaN(res) ? eda_api_config.null_value : res;
          } else {
            return r[key] === null ? eda_api_config.null_value : r[key];
          }
        } else {
          // Otros DB
          if (numerics[ind] !== 'true' && r[key] === null) {
            return eda_api_config.null_value;
          } else {
            return r[key];
          }
        }
      });
      results.push(outputRow);
    }

    output = [mylabels, results];

    // Guardar en caché si aplica
    if (output[1].length < cache_config.MAX_STORED_ROWS && cacheEnabled) {
      CachedQueryService.storeQuery(req.body.model_id, query, output, 'EDA');
    }

  } else {
    console.log('\x1b[36m%s\x1b[0m', '💾 Cached query 💾');
    output = cachedQuery.cachedQuery.response;
  }

  // ------------------ Procesamiento común ------------------

  // Suma acumulativa
  DashboardController.cumulativeSum(output, req.body.query);

  // Revisar si hay predicción y el tipo
  if(req.body.query?.prediction && req.body.query?.prediction !== 'None' && ['line','area','table'].includes(req.body.output?.config?.chartType)) {
    await DashboardController.setupPrediction(output, req.body, myQuery, connection, dataModelObject, req.user)
  }

  console.log(
    '\x1b[32m%s\x1b[0m',
    `Date: ${formatDate(new Date())} Dashboard:${req.body.dashboard?.dashboard_id
    } Panel:${req.body.dashboard?.panel_id} DONE\n`
  );

  return res.status(200).json(output);

    } catch (err) {
      console.error(formatDbError(err, `dashboard=${req.body?.dashboard?.dashboard_id} panel=${req.body?.dashboard?.panel_id} mode=EDA`))
      insertServerLog(req, 'error', 'PanelQueryFailed', req.user?.name, await buildPanelQueryErrorType(req.body?.dashboard, err, 'EDA', builtQuery));
      next(new HttpException(500, await DashboardController.buildDbErrorMessageForRequest(err, req)))
    }
  }


  static async setupPrediction(output: any, body: any, myQuery: any, connection?: any, dataModelObject?: any, user?: any){
    // Leer configuración de predicción del body
    const predictionConfig = body.query?.predictionConfig || {};
    const steps = predictionConfig.steps || 3;

    // Buscamos campo de la fecha — sin él no podemos generar fechas futuras
    const dateField = myQuery.fields.find(field => field.column_type === 'date');
    if (!dateField){
      return;
    }

    const timeFormat = dateField.format;
    const lastDate = output[1][output[1].length - 1][0];

    // Generamos las próximas fechas en el mismo formato que las existentes (mes, semana, día...)
    const nextLabels = TimeFormatService.nextInSequenceGeneric( timeFormat, lastDate, steps );

    const rows = output[1];
    const lastIndex = rows.length - 1;

    let predictions: number[] = [];

    const isTable = body.output?.config?.chartType === 'table';

    // Determinar índice de la columna objetivo (común a ambos métodos)
    const targetColumnSpec = predictionConfig.targetColumn;
    let targetIndex = 1; // por defecto: primera columna numérica tras la fecha
    if (targetColumnSpec) {
      const idx = myQuery.fields.findIndex(f =>
        f.column_name === targetColumnSpec.column_name && f.table_id === targetColumnSpec.table_id
      );
      if (idx >= 0) targetIndex = idx;
    }

    switch(body.query?.prediction){
        case 'Arima': {
          const originalDataset = rows.map(row => row[targetIndex]).filter(val => Number.isFinite(val));
          const setup = {steps, rows, lastIndex, nextLabels, isTable, labels: output[0]};
          // arimaParams puede ser undefined (usará configs automáticas) o {p,d,q} manual
          DashboardController.applyArimaPredicction(
            predictions, originalDataset, setup, predictionConfig.arimaParams, targetIndex);
          break;
        }
        case 'Tensorflow': {
          // Dataset objetivo
          const originalDataset = rows.map(row => row[targetIndex]).filter(val => Number.isFinite(val));

          // Extraer referenceDatasets directamente de las filas del resultado (todas las columnas numéricas excepto la objetivo)
          const referenceDatasets: number[][] = [];
          for (let i = 0; i < myQuery.fields.length; i++) {
            if (i === targetIndex) continue;
            if (myQuery.fields[i].column_type === 'numeric') {
              const refData = rows.map(row => row[i]).filter((val): val is number => Number.isFinite(val));
              if (refData.length >= 4) {
                referenceDatasets.push(refData);
              }
            }
          }

          const setup = {steps, rows, lastIndex, nextLabels, isTable, labels: output[0]};
          // tfParams puede ser undefined o {epochs, lookback, learningRate}
          await DashboardController.applyTensorflowPredicction(
            predictions, originalDataset, setup, predictionConfig.tensorflowParams, referenceDatasets, targetIndex);
          break;
        }
      }
  }

  // encontrar los datasets de las columnas de referencia para la predicción multivariante con TensorFlow. Cada dataset es un array de números alineado con el campo de fecha.
  static async fetchReferenceDatasets(referenceColumns: {table_name: string, column_name: string}[],
    dateField: any, myQuery: any, connection: any, dataModelObject: any, user: any, queryLimit?: number ): Promise<number[][]> {
    const referenceDatasets: number[][] = [];

    for (const refCol of referenceColumns) {
      // Encontrar tablas
      const table = dataModelObject.ds?.model?.tables?.find(t => t.table_name === refCol.table_name);
      if (!table) {
        console.warn(`[Prediction] Reference table not found: ${refCol.table_name}`);
        continue;
      }
      // Encontrar columnas
      const colDef = table.columns?.find(c => c.column_name === refCol.column_name);
      if (!colDef) {
        console.warn(`[Prediction] Reference column not found: ${refCol.column_name} in ${refCol.table_name}`);
        continue;
      }

      // Build a query with the same date field + this reference column
      const refQuery = {
        fields: [
          { ...dateField },  // Same date field as main query for alignment
          {
            column_name: colDef.column_name,
            column_type: colDef.column_type || 'numeric',
            table_id: refCol.table_name,
            display_name: colDef.display_name?.default || colDef.column_name,
            order: 0,
            aggregation_type: 'sum',
          }
        ],
        filters: myQuery.filters || [],
        queryMode: myQuery.queryMode || 'EDA',
        simple: myQuery.simple,
        joinType: myQuery.joinType || 'inner',
      };

      try {
        const refQueryBuilt = await connection.getQueryBuilded(refQuery, dataModelObject, user, queryLimit);
        connection.client = await connection.getclient();
        const refResults = await connection.execQuery(refQueryBuilt);

        // Extract numeric values from results (column index 1 = the reference column)
        let dataset: number[];
        if (Array.isArray(refResults) && refResults.length > 0) {
          if (Array.isArray(refResults[0])) {
            // MongoDB format: already arrays
            dataset = refResults.map(row => row[1]).filter(val => Number.isFinite(val));
          } else {
            // SQL format: objects
            const keys = Object.keys(refResults[0]);
            const valueKey = keys[1]; // Second column is the numeric value
            dataset = refResults.map(row => {
              const val = parseFloat(row[valueKey]);
              return isNaN(val) ? null : val;
            }).filter(val => val !== null && Number.isFinite(val));
          }
        }

        if (dataset && dataset.length > 0) {
          referenceDatasets.push(dataset);
        } else {
          console.warn(`[Prediction] No data for reference column ${refCol.table_name}.${refCol.column_name}`);
        }
      } catch (err) {
        console.warn(`[Prediction] Failed to fetch reference column ${refCol.table_name}.${refCol.column_name}:`, err.message);
      }
    }

    return referenceDatasets;
  }

  // Formula de arima
  static applyArimaPredicction(predictions: number[], originalDataset: any, setup: {steps,rows,lastIndex,nextLabels:any[],isTable?:boolean,labels?:any[]}, arimaParams?: {p: number, d: number, q: number}, targetIndex: number = 1) {
    try {
      predictions = ArimaService.forecast(originalDataset, setup.steps, arimaParams);
    } catch (err) {
      console.error('Error ARIMA:', err);
      return;
    }

    if (setup.isTable) {
      // Para tablas: añadir columna extra "Predicción" (histórico = 0, predichos = valor real)
      setup.rows.forEach((row: any[]) => {
        row.push(0);
      });
      if (setup.labels) setup.labels.push('Predicción');
      const numColsWithPred = setup.rows[0].length;
      setup.nextLabels.forEach((label, index) => {
        const newRow = new Array(numColsWithPred).fill(null);
        newRow[0] = label;
        newRow[numColsWithPred - 1] = predictions[index] ?? null;
        setup.rows.push(newRow);
      });
    } else {
      const numCols = setup.rows[0].length;
      // Para gráficos: añadir columna extra de predicción para serie visual separada
      // Solo el último punto real tiene valor para conectar visualmente ambas líneas
      setup.rows.forEach((row, index) => {
        row.push(index === setup.lastIndex ? row[targetIndex] : null);
      });

      const numColsWithPred = numCols + 1;
      setup.nextLabels.forEach((label, index) => {
        const newRow = new Array(numColsWithPred).fill(null);
        newRow[0] = label;
        newRow[numColsWithPred - 1] = predictions[index] ?? null;
        setup.rows.push(newRow);
      });
    }
  }

  // Predicción con TensorFlow
  static async applyTensorflowPredicction(predictions: number[], originalDataset: any, setup: {steps,rows,lastIndex,nextLabels:any[],isTable?:boolean,labels?:any[]}, tfParams?: any, referenceDatasets?: number[][], targetIndex: number = 1) {
    try {
      predictions = await TensorflowService.forecast(originalDataset, setup.steps, tfParams, referenceDatasets);
    } catch (err) {
      console.error('Error TensorFlow:', err);
      return;
    }

    const numCols = setup.rows[0].length;

    if (setup.isTable) {
      // Para tablas: añadir columna extra "Predicción" (histórico = 0, predichos = valor real)
      setup.rows.forEach(row => {
        row.push(0);
      });
      if (setup.labels) setup.labels.push('Predicción');
      const numColsWithPred = setup.rows[0].length;
      setup.nextLabels.forEach((label, index) => {
        const newRow = new Array(numColsWithPred).fill(null);
        newRow[0] = label;
        newRow[numColsWithPred - 1] = predictions[index] ?? null;
        setup.rows.push(newRow);
      });
    } else {
      // Para gráficos: añadir columna extra de predicción para serie visual separada
      // Solo el último punto real tiene valor para conectar visualmente ambas líneas
      setup.rows.forEach((row, index) => {
        row.push(index === setup.lastIndex ? row[targetIndex] : null);
      });

      const numColsWithPred = setup.rows[0].length;
      setup.nextLabels.forEach((label, index) => {
        const newRow = new Array(numColsWithPred).fill(null);
        newRow[0] = label;
        newRow[numColsWithPred - 1] = predictions[index] ?? null;
        setup.rows.push(newRow);
      });
    }
  }

  /**
   * Tells whether a SQL expression references a table. The name is matched as a whole identifier
   * (not as a substring): with indexOf, a forbidden table "orders" blocked "v_orders", and tables
   * named "a" or "b" blocked any query containing those letters.
   */
  static sqlReferencesTable(sql: string, table: string): boolean {
    if (!sql || !table) return false;
    const escaped = table.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![A-Za-z0-9_$])${escaped}(?![A-Za-z0-9_$])`, 'i').test(sql);
  }

  /**
   * Executa una consulta SQL  per un dashboard
   */
  static async execSqlQuery(req: Request, res: Response, next: NextFunction) {
    let builtQuery = ''
    try {
      const anonymousDenied = await DashboardController.checkAnonymousQueryScope(req, { sqlMode: true });
      if (anonymousDenied) return next(new HttpException(403, anonymousDenied));
      const ddlKeyword = SqlGuardUtil.findDdlInQuery(req.body.query);
      if (ddlKeyword) return next(new HttpException(400, `DDL and data-modifying statements are not allowed in queries (${ddlKeyword})`));

      let connectionProps: any;
      if (req.body.dashboard?.connectionProperties !== undefined) connectionProps = req.body.dashboard.connectionProperties;

      const connection = await ManagerConnectionService.getConnection(req.body.model_id, connectionProps);
      const dataModel = await connection.getDataSource(req.body.model_id)

      /**Security check */
      const allowed = DashboardController.securityCheck(dataModel, req.user)
      if (!allowed) {
        return next(
          new HttpException(
            500,
            `Sorry, you are not allowed here, contact your administrator`
          )
        )
      }

      const dataModelObject = JSON.parse(JSON.stringify(dataModel))

      /** Forbidden tables  */
      let uniquesForbiddenTables = DashboardController.getForbiddenTables(
        dataModelObject,
        req['user'].role,
        req.user._id
      )

      const includesAdmin = req['user'].role.includes("135792467811111111111110")
      if (includesAdmin || DashboardController.isUnrestrictedAnonymousUser(req.user)) {
        // admin sees everything; the anonymous user (public reports) too, only when ANONYMOUS_USER_VISIBILITY_RESTRICTED is false
        uniquesForbiddenTables = [];
      }

      const notAllowedQuery = uniquesForbiddenTables.some(table =>
        DashboardController.sqlReferencesTable(req.body.query.SQLexpression, table)
      )
      if (notAllowedQuery) {
        console.log('Not allowed table in query')
        return res.status(200).json([['noDataAllowed'], [[]]])
      }

      if (!req.body.query?.forSelector) {
        const mandatoryFilterMissing = await DashboardController.isMandatoryFilterMissing(
          req.body.dashboard?.dashboard_id,
          req.body.dashboard?.panel_id,
          req.body.query?.filters,
          req.body.dashboard?.liveFilters
        );
        if (mandatoryFilterMissing) {
          console.log('a mandatory global filter has no value, query blocked')
          return res.status(200).json([['mandatoryFilterMissing'], [[]]])
        }
      }

      const query = connection.BuildSqlQuery(
        req.body.query,
        dataModelObject,
        req.user
      )
      builtQuery = query

      /**If query is in format select foo from a, b queryBuilder returns null */
      if (!query) {
        return next(new HttpException(500, 'Queries in format "select x from A, B" are not suported'));
      }

      console.log('\x1b[32m%s\x1b[0m', `QUERY for user ${req.user.name}, with ID: ${req.user._id},  at: ${formatDate(new Date())} `);
      console.log(query)
      console.log('\n-------------------------------------------------------------------------------\n');

      /**cached query */
      let cacheEnabled =
        dataModelObject.ds.metadata.cache_config &&
        dataModelObject.ds.metadata.cache_config.enabled
      const cachedQuery = cacheEnabled && !req.body.cleanCache
        ? await CachedQueryService.checkQuery(req.body.model_id, query, 'SQL')
        : null;

      if (!cachedQuery) {
        connection.client = await connection.getclient()
        const getResults = await connection.execSqlQuery(query);
        let results = [];
        const resultsRollback = [];
        const oracleDataTypes = [];
        let oracleEval: Boolean = true;
        let labels: Array<string>
        if (getResults.length > 0) {
          labels = Object.keys(getResults[0]).map(i => i)
        } else {
          labels = ['NoData']
        }
        // Normalize data

        for (let i = 0, n = getResults.length; i < n; i++) {
          const r = getResults[i];
          /** si es oracle  o alguns mysql haig de fer una merda per tornar els numeros normals. */
          /** poso els resultats al resultat i faig una matriu de tipus de numero. també faig una copia de seguretat */
          if (
            dataModel.ds.connection.type == 'oracle' ||
            dataModel.ds.connection.type == 'mysql'
          ) {
            const output = Object.keys(r).map(i => r[i])
            resultsRollback.push([...output])
            const tmpArray = []

            output.forEach((val, index) => {

              if (DashboardController.isNotNumeric(val)) {
                tmpArray.push('NaN');
                if (val === null) {
                  output[index] = eda_api_config.null_value;  // los valores nulos  les canvio per un espai en blanc pero que si no tinc problemes
                  resultsRollback[i][index] = eda_api_config.null_value; // los valores nulos  les canvio per un espai en blanc pero que si no tinc problemes
                }
              } else {
                tmpArray.push('int')
                if (val !== null) {
                  output[index] = parseFloat(val);
                } else {
                  output[index] = eda_api_config.null_value;
                  resultsRollback[i][index] = eda_api_config.null_value;
                  //output[index] = null;
                }

              }
            })
            oracleDataTypes.push(tmpArray)
            results.push(output)
          } else {
            const output = Object.keys(r).map(i => r[i]);
            // resultsRollback receives this same array below, so it also gets the null replacement
            output.forEach((val, index) => {
              if (val === null) {
                output[index] = eda_api_config.null_value;// los valores nulos les canvio per un espai en blanc pero que si no tinc problemes
              }
            })
            results.push(output)
            resultsRollback.push(output)
          }
        }


        /** si tinc resultats de oracle evaluo la matriu de tipus de numero per verure si tinc enters i textos barrejats.
         * miro cada  valor amb el seguent per baix de la matriu. */
        if (oracleDataTypes.length > 1) {
          for (var i = 0; i < oracleDataTypes.length - 1; i++) {
            for (var j = 0; j < oracleDataTypes[i].length; j++) {
              if (oracleDataTypes[0][j] === 'int' && oracleDataTypes[i][j] !== oracleDataTypes[i + 1][j]) {
                oracleEval = false;
              }
            }
          }
        }

        /** si tinc numeros barrejats. Poso el rollback */
        if (!oracleEval) {
          results = resultsRollback;
        } else {
          // pongo a nulo los numeros nulos
          for (var i = 0; i < results.length; i++) {
            for (var j = 0; j < results[i].length; j++) {
              const t = oracleDataTypes?.[0]?.[j];  // <-- changed
              if( t === 'int' && results[i][j] === eda_api_config.null_value){
                  results[i][j] = null;
              }
            }
          }
        }

        const output = [labels, results];
        if (cacheEnabled && !req.body.cleanCache && output[1].length < cache_config.MAX_STORED_ROWS) {
          await CachedQueryService.storeQuery(req.body.model_id, query, output, 'SQL');
        }

        console.log(
          '\x1b[32m%s\x1b[0m',
          `Date: ${formatDate(new Date())} Dashboard:${req.body.dashboard?.dashboard_id
          } Panel:${req.body.dashboard?.panel_id} DONE\n`
        )
        //console.log('Query output');
        //console.log(output);
        return res.status(200).json(output)
      } else {
        console.log('\x1b[36m%s\x1b[0m', '💾 Cached query 💾')
        console.log(
          '\x1b[32m%s\x1b[0m',
          `Date: ${formatDate(new Date())} Dashboard:${req.body.dashboard?.dashboard_id
          } Panel:${req.body.dashboard?.panel_id} DONE\n`
        )
        return res.status(200).json(cachedQuery.cachedQuery.response)
      }

    } catch (err) {
      console.error(formatDbError(err, `dashboard=${req.body?.dashboard?.dashboard_id} panel=${req.body?.dashboard?.panel_id} mode=SQL`))
      insertServerLog(req, 'error', 'PanelQueryFailed', req.user?.name, await buildPanelQueryErrorType(req.body?.dashboard, err, 'SQL', builtQuery));
      next(new HttpException(500, await DashboardController.buildDbErrorMessageForRequest(err, req)))
    }
  }


  /**
   * "Mostrar campos de origen": builds and executes a `SELECT * FROM ... [WHERE ...]` version
   * of the panel's current query (no selected columns, grouping, having, order or limit), so
   * the user can see every field of the source table(s). The build step is delegated to each
   * connection's own query-builder service — currently only implemented for PostgreSQL, other
   * engines fall through to QueryBuilderService's default "not supported" error.
   */
  static async getSourceFieldsData(req: Request, res: Response, next: NextFunction) {
    try {
      const anonymousDenied = await DashboardController.checkAnonymousQueryScope(req);
      if (anonymousDenied) return next(new HttpException(403, anonymousDenied));
      const ddlKeyword = SqlGuardUtil.findDdlInQuery(req.body.query);
      if (ddlKeyword) return next(new HttpException(400, `DDL and data-modifying statements are not allowed in queries (${ddlKeyword})`));

      let connectionProps: any;
      if (req.body.dashboard?.connectionProperties !== undefined) connectionProps = req.body.dashboard.connectionProperties;

      const connection = await ManagerConnectionService.getConnection(req.body.model_id, connectionProps);
      const dataModel = await connection.getDataSource(req.body.model_id)

      /**Security check */
      const allowed = DashboardController.securityCheck(dataModel, req.user)
      if (!allowed) {
        return next(
          new HttpException(
            500,
            `Sorry, you are not allowed here, contact your administrator`
          )
        )
      }

      const dataModelObject = JSON.parse(JSON.stringify(dataModel));

      const includesAdmin = req['user'].role.includes("135792467811111111111110");
      const isAnonymous = DashboardController.isUnrestrictedAnonymousUser(req.user);

      /** Oculta columnas prohibidas para que sourceFieldsQuery() no las incluya en el SELECT. */
      if (!includesAdmin && !isAnonymous) {
        const forbiddenColumns = DashboardController.getForbiddenColumns(dataModelObject, req['user'].role, req.user._id);
        forbiddenColumns.forEach(fc => {
          const table = dataModelObject.ds.model.tables.find((t) => t.table_name === fc.table);
          const column = table?.columns.find((c) => c.column_name === fc.column);
          if (column) column.visible = false;
        });
      }

      /** por compatibilidad. Si no tengo el tipo de columna en el filtro lo añado */
      /** por compatibilidad. Si no tengo el el tipo de agregación en el filtro.....*/
      if (req.body.query.filters) {
        for (const filter of req.body.query.filters) {
          if (!filter.filter_column_type) {
            const filterTable = dataModelObject.ds.model.tables.find((t) => t.table_name == filter.filter_table.split('.')[0]);
            if (filterTable) {
              const filterColumn = filterTable.columns.find((c) => c.column_name == filter.filter_column);
              filter.filter_column_type = filterColumn?.column_type || 'text';
            }
          }
          if (!filter.hasOwnProperty('filterBeforeGrouping')) {
            filter.filterBeforeGrouping = true;
          }
        }
      }

      const query = await connection.getQueryBuilded(
        { ...req.body.query, sourceFields: true },
        dataModelObject,
        req.user
      )

      /** Sin columnas visibles: sourceFieldsQuery() devuelve '' en vez de un SELECT inválido. */
      if (!query) {
        console.log('No visible columns for this user in source fields query')
        return res.status(200).json("[['noDataAllowed'],[]]")
      }

      /** Forbidden tables: block the whole query if it touches a table the user can't see */
      let uniquesForbiddenTables = DashboardController.getForbiddenTables(
        dataModelObject,
        req['user'].role,
        req.user._id
      )
      if (includesAdmin || isAnonymous) uniquesForbiddenTables = [];

      const notAllowedQuery = uniquesForbiddenTables.some(table => query.indexOf(table) >= 0);
      if (notAllowedQuery) {
        console.log('Not allowed table in query')
        return res.status(200).json("[['noDataAllowed'],[]]")
      }

      console.log('\x1b[32m%s\x1b[0m', `SOURCE FIELDS QUERY for user ${req.user.name}, with ID: ${req.user._id}, at: ${formatDate(new Date())} `);
      console.log(query)
      console.log('\n-------------------------------------------------------------------------------\n');

      connection.client = await connection.getclient()
      const getResults = await connection.execSqlQuery(query);

      const labels = getResults.length > 0 ? Object.keys(getResults[0]) : ['NoData'];
      const results = getResults.map(r => Object.keys(r).map(k => r[k] === null ? eda_api_config.null_value : r[k]));

      // `query` is the SQL already built (and just executed) above — sent back only so the
      // client can display it, not to run anything again.
      return res.status(200).json([labels, results, query])
    } catch (err) {
      console.log(err)
      next(new HttpException(500, DashboardController.parseQueryError(err, req)))
    }
  }

  /**
   * "Subtotales agrupados": for a table configured to group by N columns (in order) and
   * total a single numeric column, runs one plain GROUP BY + aggregate query per nesting
   * level (level 0 = grouped by the first column only, level 1 = first two, etc.) — the exact
   * same query-building path any panel with grouping already uses (see getSeparedColumns in
   * each connection's builder service), just orchestrated here instead of client-side, and
   * requested by field INDEX rather than name so a column added twice at different date
   * granularities (e.g. "Order date" / "Order date mes" — both column_name 'orderdate') is
   * never ambiguous.
   *
   * req.body.query.fields is the panel's full field list; req.body.groupBy =
   * { fieldIndexes: number[], numericFields: { fieldIndex: number, aggregation: string }[] }.
   * Each level's response keeps the [labels, rows] shape any other query already returns.
   */
  static async getGroupedSubtotalsData(req: Request, res: Response, next: NextFunction) {
    try {
      const anonymousDenied = await DashboardController.checkAnonymousQueryScope(req);
      if (anonymousDenied) return next(new HttpException(403, anonymousDenied));
      const ddlKeyword = SqlGuardUtil.findDdlInQuery(req.body.query);
      if (ddlKeyword) return next(new HttpException(400, `DDL and data-modifying statements are not allowed in queries (${ddlKeyword})`));

      let connectionProps: any;
      if (req.body.dashboard?.connectionProperties !== undefined) connectionProps = req.body.dashboard.connectionProperties;

      const connection = await ManagerConnectionService.getConnection(req.body.model_id, connectionProps);
      const dataModel = await connection.getDataSource(req.body.model_id)

      /**Security check */
      const allowed = DashboardController.securityCheck(dataModel, req.user)
      if (!allowed) {
        return next(
          new HttpException(
            500,
            `Sorry, you are not allowed here, contact your administrator`
          )
        )
      }

      const dataModelObject = JSON.parse(JSON.stringify(dataModel));

      if (req.body.query.filters) {
        for (const filter of req.body.query.filters) {
          if (!filter.filter_column_type) {
            const filterTable = dataModelObject.ds.model.tables.find((t) => t.table_name == filter.filter_table.split('.')[0]);
            if (filterTable) {
              const filterColumn = filterTable.columns.find((c) => c.column_name == filter.filter_column);
              filter.filter_column_type = filterColumn?.column_type || 'text';
            }
          }
          if (!filter.hasOwnProperty('filterBeforeGrouping')) {
            filter.filterBeforeGrouping = true;
          }
        }
      }

      let uniquesForbiddenTables = DashboardController.getForbiddenTables(
        dataModelObject,
        req['user'].role,
        req.user._id
      )
      const includesAdmin = req['user'].role.includes("135792467811111111111110")
      if (includesAdmin || DashboardController.isUnrestrictedAnonymousUser(req.user)) uniquesForbiddenTables = [];

      const allFields: any[] = req.body.query.fields || [];
      const groupBy = req.body.groupBy || {};
      const fieldIndexes: number[] = groupBy.fieldIndexes;
      const numericFields: { fieldIndex: number, aggregation: string }[] = groupBy.numericFields;

      if (!Array.isArray(fieldIndexes) || fieldIndexes.length === 0 || !Array.isArray(numericFields) || numericFields.length === 0) {
        return next(new HttpException(400, 'groupBy.fieldIndexes and groupBy.numericFields are required'));
      }
      if (numericFields.some(nf => !allFields[nf.fieldIndex])) {
        return next(new HttpException(400, `groupBy.numericFields contains an out-of-range fieldIndex`));
      }

      const levels: [string[], any[][]][] = [];

      for (let level = 0; level < fieldIndexes.length; level++) {
        // A fresh client per level, not one reused across the whole loop: execQuery() always
        // calls client.end() after running (see pg-connection.ts — every other caller only
        // ever runs one query per request), and a pg Client can't be reconnected once ended —
        // reusing the same client threw "Client was closed and is not queryable" on level 1.
        const dimFields = fieldIndexes.slice(0, level + 1).map((idx: number, i: number) => {
          const original = allFields[idx];
          if (!original) throw new Error(`groupBy.fieldIndexes contains an out-of-range index: ${idx}`);
          return { ...original, aggregation_type: 'none', order: i };
        });
        const aggFields = numericFields.map((nf, i) => ({
          ...allFields[nf.fieldIndex],
          aggregation_type: nf.aggregation,
          order: dimFields.length + i,
        }));

        const levelQueryData = {
          ...req.body.query,
          fields: [...dimFields, ...aggFields],
          groupByEnabled: true,
          sourceFields: false,
        };

        const query = await connection.getQueryBuilded(levelQueryData, dataModelObject, req.user);

        const notAllowedQuery = uniquesForbiddenTables.some(table => query.indexOf(table) >= 0);
        if (notAllowedQuery) {
          console.log('Not allowed table in grouped subtotals query')
          levels.push([['noDataAllowed'], []]);
          continue;
        }

        console.log('\x1b[32m%s\x1b[0m', `GROUPED SUBTOTALS QUERY (level ${level}) for user ${req.user.name}, with ID: ${req.user._id}, at: ${formatDate(new Date())} `);
        console.log(query)
        console.log('\n-------------------------------------------------------------------------------\n');

        connection.client = await connection.getclient();
        const getResults = await connection.execSqlQuery(query);
        const labels = getResults.length > 0 ? Object.keys(getResults[0]) : ['NoData'];
        const rows = getResults.map(r => Object.keys(r).map(k => r[k] === null ? eda_api_config.null_value : r[k]));
        levels.push([labels, rows]);
      }

      return res.status(200).json({ levels })
    } catch (err) {
      console.log(err)
      next(new HttpException(500, DashboardController.parseQueryError(err, req)))
    }
  }

  /**
   * Parses a DB error to produce a descriptive, localized message when a column is not found.
   * Supports PostgreSQL, MySQL, SQL Server, SQLite and Oracle error formats.
   */
  static parseQueryError(err: any, req?: Request): string {
    const errMsg: string = err?.message || String(err);
    const lang = resolveDbLang(req ? DashboardController.resolveDbErrorLangFromRequest(req) : undefined);
    const patterns: RegExp[] = [
      /column ["']?([^"'\s,]+)["']? does not exist/i,          // PostgreSQL
      /Unknown column ['"]?([^'"]+)['"]? in/i,                  // MySQL
      /Invalid column name ['"]?([^'"]+)['"]?/i,                // SQL Server
      /no such column:\s*([^\s,]+)/i,                           // SQLite
      /ORA-00904:\s*(?:"[^"]+"\.)?"([^"]+)"/i,                  // Oracle - skips the "table". qualifier if present
    ];

    for (const pattern of patterns) {
      const match = errMsg.match(pattern);
      if (match) {
        return getDbErrorMessage('unknownColumn', lang, match[1]);
      }
    }
    return getDbErrorMessage('fallback', lang);
  }

  static async isPublicDashboardRequest(req: Request): Promise<boolean> {
    const anonymousUserId = '135792467811111111111112';
    const requestUserId = req?.user?._id;
    const isAnonymous = !req?.user || requestUserId == anonymousUserId;
    let visibility = req?.body?.dashboard?.config?.visible || req?.body?.dashboard?.visible;

    if (!visibility && req?.body?.dashboard?.dashboard_id) {
      try {
        const dashboard = await Dashboard.findById(req.body.dashboard.dashboard_id, 'config.visible').exec();
        visibility = dashboard?.config?.visible;
      } catch (e) {
        visibility = undefined;
      }
    }

    const isPublicDashboard = visibility === 'public' || visibility === 'shared';

    return isAnonymous && isPublicDashboard;
  }

  static async buildDbErrorMessageForRequest(err: any, req: Request): Promise<string> {
    const lang = DashboardController.resolveDbErrorLangFromRequest(req);

    if (await DashboardController.isPublicDashboardRequest(req)) {
      return 'Error';
    }

    return DashboardController.parseDbConnectionError(err, lang);
  }

  static resolveDbErrorLangFromRequest(req: Request): string {
    const supportedLangs = ['es', 'ca', 'en', 'fr', 'pl', 'gl', 'de', 'pt', 'it'];
    const queryLang = (req?.query as any)?.lang;
    const paramLang = (req?.params as any)?.lang;
    const bodyLang = (req?.body as any)?.lang;
    const headerLang = req?.headers?.['x-sda-lang'];
    const explicitLang = [queryLang, paramLang, bodyLang, headerLang].find(value => typeof value === 'string') as string | undefined;

    if (explicitLang) {
      const normalized = explicitLang.toLowerCase();
      return supportedLangs.includes(normalized) ? normalized : 'en';
    }

    const refererLike = String(req?.headers?.referer || req?.headers?.referrer || req?.headers?.origin || '').toLowerCase();
    const match = refererLike.match(/\/(es|ca|en|fr|pl|gl)\//);

    if (match && match[1]) {
      return supportedLangs.includes(match[1]) ? match[1] : 'en';
    }

    return 'en';
  }

  /**
   * Parses a DB error from any connector and returns a localized descriptive message for the user.
   * Some drivers (e.g. the "vertica" npm package) reject with a plain string instead of an Error.
   */
  static parseDbConnectionError(err: any, lang?: string | false): string {
    const msg: string = typeof err === 'string' ? err : (err?.message || '');
    const code: string = typeof err === 'string' ? '' : (err?.code || '');
    const l = resolveDbLang(lang);

    // Error number: 1054; Symbol: ER_BAD_FIELD_ERROR
    if (code === 'ER_BAD_FIELD_ERROR' || err?.errno === 1054) {
      const match = msg.match(/Unknown column '([^']+)'/i);
      return getDbErrorMessage('unknownColumn', l, match ? match[1] : '?');
    }

    // Error number: 1146; Symbol: ER_NO_SUCH_TABLE; SQLSTATE: 42S02
    if (code === 'ER_NO_SUCH_TABLE' || err?.errno === 1146) {
      const match = msg.match(/Table '([^']+)' doesn't exist/i);
      const tableName = match ? match[1].split('.').pop() : '?';
      return getDbErrorMessage('unknownTable', l, tableName);
    }

    // Error number: 1045/1698; Symbol: ER_ACCESS_DENIED_ERROR / ER_ACCESS_DENIED_NO_PASSWORD_ERROR
    if (code === 'ER_ACCESS_DENIED_ERROR' || code === 'ER_ACCESS_DENIED_NO_PASSWORD_ERROR' ||
        err?.errno === 1045 || err?.errno === 1698 || /Access denied for user/i.test(msg)) {
      return getDbErrorMessage('accessDenied', l);
    }

    // Error number: 1064; Symbol: ER_PARSE_ERROR
    if (code === 'ER_PARSE_ERROR' || err?.errno === 1064) {
      return getDbErrorMessage('syntaxError', l);
    }

    // Error number: 1040; Symbol: ER_CON_COUNT_ERROR
    if (code === 'ER_CON_COUNT_ERROR' || err?.errno === 1040) {
      return getDbErrorMessage('tooManyConnections', l);
    }

    // Error number: 1205; Symbol: ER_LOCK_WAIT_TIMEOUT
    if (code === 'ER_LOCK_WAIT_TIMEOUT' || err?.errno === 1205) {
      return getDbErrorMessage('lockTimeout', l);
    }

    // Connection-refused errors across connectors: Node net errors (code), mssql's ESOCKET (code),
    // and drivers with no error code at all (oracledb, vertica) detected via the message text.
    const connRefusedPattern = /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|Cannot connect\.\s*No listener|Failed to connect to/i;
    if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ER_GET_CONNECTION_TIMEOUT' ||
        code === 'ESOCKET' || connRefusedPattern.test(msg)) {
      return getDbErrorMessage('connectionRefused', l);
    }

    // Generic fallback with the original driver message
    if (msg) {
      const truncated = msg.length > 500 ? msg.substring(0, 500) + '...' : msg;
      return getDbErrorMessage('generic', l, truncated);
    }

    return getDbErrorMessage('fallback', l);
  }

  /*
  Check if a value is not numeric
  */
  static isNotNumeric(val) {

    let isNotNumeric = false;
    try {
      if (
        isNaN(val) || val.toString().indexOf('-') > 0 || val.toString().indexOf('/') >= 0 ||
        val.toString().indexOf('|') >= 0 || val.toString().indexOf(':') >= 0 || val.toString().indexOf('T') >= 0 ||
        val.toString().indexOf('Z') >= 0 || val.toString().indexOf('Z') >= 0 || val.toString().replace(/['"]+/g, '').length == 0) {
        isNotNumeric = true;
      }
    } catch (e) {
      // Null values are...NULL
    }

    return isNotNumeric;

  }

  /**Check if an user can or not see a data model. */
  static securityCheck(dataModel: any, user: any) {
    /** un admin  lo ve todo */
    if (user.role.includes('135792467811111111111110')) {
      return true;
    }
    /** the anonymous user (public reports) too, only when ANONYMOUS_USER_VISIBILITY_RESTRICTED is false */
    if (DashboardController.isUnrestrictedAnonymousUser(user)) {
      return true;
    }
    if (dataModel.ds.metadata.model_granted_roles.length > 0) {
      const users = [];
      const roles = [];
      let anyOne = 'false'

      //Get users with permission
      dataModel.ds.metadata.model_granted_roles.forEach(permission => {
        switch (permission.type) {
          case 'anyoneCanSee':
            if (permission.permission === true) {
              anyOne = 'true'
            }
            break
          case 'users':
            permission.users.forEach(u => {
              if (!users.includes(u.toString())) users.push(u.toString());
            })
            break
          case 'groups':
            user.role.forEach(role => {
              if (permission.groups.includes(role)) {
                if (!roles.includes(role.toString())) roles.push(role.toString())
              }
            })
        }
      })
      if (anyOne === 'true') {
        // anyone can see this model.
        return true
      }
      if (!users.includes(user._id) && roles.length < 1) {
        return false
      } else {
        return true
      }
    } else return true
  }

  /**
   * Get builded query
   * @param req
   * @param res
   * @param next
   */
  static async getQuery(req: Request, res: Response, next: NextFunction) {
    try {
      const anonymousDenied = await DashboardController.checkAnonymousQueryScope(req);
      if (anonymousDenied) return next(new HttpException(403, anonymousDenied));

      let connectionProps: any;
      if (req.body.dashboard?.connectionProperties !== undefined) connectionProps = req.body.dashboard.connectionProperties;

      const connection = await ManagerConnectionService.getConnection(req.body.model_id, connectionProps);
      const dataModel = await connection.getDataSource(req.body.model_id)
      const dataModelObject = JSON.parse(JSON.stringify(dataModel));

      /** por compatibilidad. Si no tengo el tipo de columna en el filtro lo añado */
      /** por compatibilidad. Si no tengo el el tipo de agregación en el filtro.....*/
      if(req.body.query.filters){
        for (const filter of req.body.query.filters) {
          if (!filter.filter_column_type) {
            const filterTable = dataModelObject.ds.model.tables.find((t) => t.table_name == filter.filter_table.split('.')[0]);
            if (filterTable) {
              const filterColumn = filterTable.columns.find((c) => c.column_name == filter.filter_column);
              filter.filter_column_type = filterColumn?.column_type || 'text';
            }
          }
          /** por compatibilidad. Si no tengo el el tipo de agregación en el filtro lo pongo en el where*/ 
          if(! filter.hasOwnProperty('filterBeforeGrouping') ){
            filter.filterBeforeGrouping = true;
          }
        }
      }
      const query = await connection.getQueryBuilded(
        req.body.query,
        dataModelObject,
        req.user
      )
      return res.status(200).json(query)
    } catch (err) {
      console.log(err)
      next(new HttpException(500, 'Error getting query'))
    }
  }

  static async execView(req: Request, res: Response, next: NextFunction) {
    try {
      // Raw SQL against the datasource: never for the anonymous user (route also requires roleGuard)
      if (DashboardController.isAnonymousUser(req.user)) {
        return next(new HttpException(403, 'Sorry, you are not allowed here, contact your administrator'));
      }

      let connectionProps: any;
      if (req.body.dashboard?.connectionProperties !== undefined) connectionProps = req.body.dashboard.connectionProperties;

      const connection = await ManagerConnectionService.getConnection(req.body.model_id, connectionProps);
      const query = req.body.query
      const ddlKeyword = SqlGuardUtil.findDdl(query);
      if (ddlKeyword) return next(new HttpException(400, `DDL and data-modifying statements are not allowed in queries (${ddlKeyword})`));
      connection.client = await connection.getclient()
      const getResults = await connection.execQuery(query)
      const results = []
      let labels: Array<string>
      if (getResults.length > 0) {
        labels = Object.keys(getResults[0]).map(i => i)
      } else {
        labels = ['NoData']
      }
      // Normalize data
      for (let i = 0, n = getResults.length; i < n; i++) {
        const r = getResults[i]
        const output = Object.keys(r).map(i => r[i])
        results.push(output)
      }
      const output = [labels, results]
      return res.status(200).json(output)
    } catch (err) {
      console.error(formatDbError(err, `dashboard=${req.body?.dashboard?.dashboard_id} panel=${req.body?.dashboard?.panel_id} mode=VIEW`))
      insertServerLog(req, 'error', 'QueryError', req.user?.name, `${req.body?.dashboard?.dashboard_id}--${req.body?.dashboard?.panel_id}: ${err?.message || err}`);
      next(new HttpException(500, await DashboardController.buildDbErrorMessageForRequest(err, req)))
    }
  }

  static async cumulativeSum(data, query) {
    let shouldCompare = false
    query.fields.forEach(field => {
      if (
        field.column_type === 'date' &&
        ['month', 'week', 'day'].includes(field.format) &&
        !!field.cumulativeSum
      ) {
        shouldCompare = true
      }
    })

    if (shouldCompare) {
      let types = query.fields.map(field => field.column_type)
      let dateIndex = types.indexOf('date')

      let prevValues = query.fields.map(_ => 0)
      let prevDate = 0
      let prevHead = ''
      let newRows = []

      data[1].forEach(row => {
        let currentDate = parseInt(
          row[dateIndex].slice(-2)
        ) /**01, 02, 03 ...etc. */
        let currentHead = row[dateIndex].slice(
          0,
          -2
        ) /** 2020-01, 2020-02 ...etc. */
        let newRow = []

        types.forEach((type, index) => {
          let value = row[index]

          if (
            type === 'numeric' &&
            currentDate >= prevDate &&
            currentHead === prevHead
          ) {
            value = row[index] + prevValues[index]
          }

          prevValues[index] = value
          newRow.push(value)
        })

        prevDate = currentDate
        prevHead = currentHead
        newRows.push(newRow)
      })

      data[1] = newRows
    }
  }

  /**
   * Clones an existing dashboard.
   * 
   * @param req - Express request object containing the dashboard ID to clone
   * @param res - Express response object
   * @param next - Express next function
   * @returns A Promise that resolves with the cloned dashboard or rejects with an error
  */
  static async clone(req: Request, res: Response, next: NextFunction) {
    try {
      const dashboardId = req.params.id;
      console.log('Attempting to clone dashboard with ID:', dashboardId);

      // Find the original dashboard by ID
      const originalDashboard = await Dashboard.findById(dashboardId).exec();

      if (!originalDashboard) {
        console.log('Original dashboard not found');
        return next(new HttpException(404, 'Dashboard not found'));
      }

      if (DashboardController.isPublicVisibility(originalDashboard.config.visible) && !DashboardController.canManagePublicDashboards(req)) {
        return next(new HttpException(403, 'You do not have permission to clone a public dashboard'));
      }

      const dashboards = await Dashboard.find({},
        'config.title config.visible config.tag config.onlyIcanEdit config.author config.createdAt config.modifiedAt'
      ).populate('user', 'name').exec()

      let newName = originalDashboard.config.title + ' copy';
      while (dashboards.find(d => d.config.title === newName)) {
        newName += ' copy';
      }

      // Create a new dashboard object with cloned properties
      const clonedDashboard: IDashboard = new Dashboard({
        config: {
          ...originalDashboard.config,
          title: newName, // Append 'copy' to the title
          createdAt: new Date().toISOString(),
          modifiedAt: new Date().toISOString(),
          author: req.user.name
        },
        user: req.user._id, // Set the current user as the owner of the cloned dashboard
        group: originalDashboard.group // Maintain the same group permissions
      });

      // Save the cloned dashboard to the database
      const savedDashboard = await clonedDashboard.save();
      console.log('Cloned dashboard saved:', savedDashboard);

      // Return the saved cloned dashboard with a 201 (Created) status
      return res.status(201).json({ ok: true, dashboard: savedDashboard });
    } catch (err) {
      console.error('Error cloning dashboard:', err);
      next(new HttpException(500, 'Error cloning dashboard'));
    }
  }


  /**
   * Construye la query EDA final (columnas/tablas prohibidas por rol, defaults de
   * queryMode/rootTable/simple/joinType/forSelector, filtros null/not_null y
   * queryLimit) tal y como se ejecuta y se cachea. Único punto de normalización:
   * lo usan tanto execQuery (para ejecutar) como cleanDashboardCache (para recalcular
   * el hash de caché a borrar), de forma que ambos generan siempre la misma query.
   */
  private static async buildEdaQuery(
    queryData: any, dataModelObject: any, user: any, connection: any
  ): Promise<{ query: any; myQuery: any; mylabels: string[] } | { forbidden: 'noDataAllowed' | 'noFilterAllowed' }> {
    let uniquesForbiddenTables = DashboardController.getForbiddenTables(
      dataModelObject,
      user.role,
      user._id
    );

    const includesAdmin = user.role.includes("135792467811111111111110");
    if (includesAdmin || DashboardController.isUnrestrictedAnonymousUser(user)) {
      // admin sees everything; the anonymous user (public reports) too, only when ANONYMOUS_USER_VISIBILITY_RESTRICTED is false
      uniquesForbiddenTables = [];
    }

    let mylabels = [];
    let myQuery: any;
    if (uniquesForbiddenTables.length > 0) {
      myQuery = { fields: [], filters: [] };
      for (let c = 0; c < queryData.fields.length; c++) {
        if (!uniquesForbiddenTables.includes(queryData.fields[c].table_id.split('.')[0])) {
          mylabels.push(queryData.fields[c].column_name);
          myQuery.fields.push(queryData.fields[c]);
        }
      }
      for (let i = 0; i < myQuery.fields.length; i++) {
        myQuery.fields[i].order = i;
      }
      myQuery.filters = queryData.filters;
      myQuery.sortedFilters = queryData.sortedFilters;
      myQuery.resultSortingColumns = queryData.resultSortingColumns;
    } else {
      myQuery = JSON.parse(JSON.stringify(queryData));
      for (let c = 0; c < queryData.fields.length; c++) {
        mylabels.push(queryData.fields[c].column_name);
      }
    }

    myQuery.queryMode = QueryModeUtil.normalize(queryData.queryMode ? queryData.queryMode : 'EDA');
    myQuery.rootTable = myQuery.queryMode == 'TREE' && queryData.rootTable ? queryData.rootTable : '';
    myQuery.simple = queryData.simple;
    myQuery.queryLimit = queryData.queryLimit;
    myQuery.joinType = queryData.joinType ? queryData.joinType : 'inner';

    if (myQuery.fields.length < queryData.fields.length) {
      return { forbidden: 'noDataAllowed' };
    }
    myQuery.forSelector = queryData.hasOwnProperty('forSelector') && queryData.forSelector === true;

    if (myQuery.filters) {
      for (const filter of myQuery.filters) {
        if (!filter.filter_column_type) {
          const filterTable = dataModelObject.ds.model.tables.find((t) => t.table_name == filter.filter_table.split('.')[0]);
          if (filterTable) {
            const filterColumn = filterTable.columns.find((c) => c.column_name == filter.filter_column);
            filter.filter_column_type = filterColumn?.column_type || 'text';
          }
        }
        if (!filter.hasOwnProperty('filterBeforeGrouping')) {
          filter.filterBeforeGrouping = true;
        }
      }
    }

    const filters = myQuery.filters;
    // Global filter's "Vacío" option (SHOW_EMPTY_VALUE_IN_FILTERS) sends a literal 'emptyString'
    // sentinel among the selected values - turn it into a real null_or_empty filter, same as the
    // null-handling below does for 'null'/'1900-01-01'.
    filters.forEach(a => {
      a.filter_elements.forEach(b => {
        if (b.value1) {
          if (b.value1.includes('emptyString') && b.value1.length == 1) {
            // Only value selected: the whole filter becomes a null-or-empty check.
            a.filter_type = 'null_or_empty';
          } else if (b.value1.includes('emptyString') && b.value1.length > 1) {
            // Combined with other values: split into its own filter, same pattern as the
            // null-handling below.
            const emptyFilter = JSON.parse(JSON.stringify(a));
            emptyFilter.filter_id = 'is_null';
            emptyFilter.filter_type = 'null_or_empty';
            emptyFilter.source_filter_id = a.filter_id;
            emptyFilter.filter_elements = [{ value1: ['null'] }];
            b.value1 = b.value1.filter(c => c != 'emptyString');
            filters.push(emptyFilter);
          }
        }
      });
    });
    filters.forEach(a => {
      a.filter_elements.forEach(b => {
        if (b.value1) {
          if (
            (b.value1.includes('null') || b.value1.includes('1900-01-01'))
            && b.value1.length > 1
            && (a.filter_type == '=' || a.filter_type == 'in' || a.filter_type == 'like' || a.filter_type == 'between')
          ) {
            filters.push({
              filter_id: 'is_null', filter_table: a.filter_table, filter_column: a.filter_column,
              filter_type: 'is_null', filter_elements: [{ value1: ['null'] }],
              filter_column_type: a.filter_column_type, isGlobal: true, applyToAll: false
            });
            b.value1 = b.value1.filter(c => c != 'null');
          } else if (
            (b.value1.includes('null') || b.value1.includes('1900-01-01'))
            && b.value1.length > 1
            && (a.filter_type == '!=' || a.filter_type == 'not_in' || a.filter_type == 'not_like')
          ) {
            filters.push({
              filter_id: 'not_null', filter_table: a.filter_table, filter_column: a.filter_column,
              filter_type: 'not_null', filter_elements: [{ value1: ['null'] }],
              filter_column_type: a.filter_column_type, isGlobal: true, applyToAll: false
            });
            b.value1 = b.value1.filter(c => c != 'null');
          } else if (
            (b.value1.includes('null') || b.value1.includes('1900-01-01'))
            && b.value1.length == 1
            && (a.filter_type == '=' || a.filter_type == 'in' || a.filter_type == 'like' || a.filter_type == 'between')
          ) {
            a.filter_type = 'is_null';
          } else if (
            (b.value1.includes('null') || b.value1.includes('1900-01-01'))
            && b.value1.length == 1
            && (a.filter_type == '!=' || a.filter_type == 'not_in' || a.filter_type == 'not_like')
          ) {
            a.filter_type = 'not_null';
          }
        }
      });
    });

    myQuery.filters = filters;

    if (uniquesForbiddenTables.length > 0) {
      if (myQuery.filters.filter(f => uniquesForbiddenTables.includes(f.filter_table.split('.')[0])).length > 0) {
        return { forbidden: 'noFilterAllowed' };
      }
    }

    const query = await connection.getQueryBuilded(myQuery, dataModelObject, user, queryData.queryLimit);
    return { query, myQuery, mylabels };
  }

  static async cleanDashboardCache(req: Request, res: Response, next: NextFunction) {
    let connectionProps: any;
    if (req.body.dashboard?.connectionProperties !== undefined)
      connectionProps = req.body.dashboard.connectionProperties;

    const connection = await ManagerConnectionService.getConnection(req.body.model_id, connectionProps);
    const dataModel = await connection.getDataSource(req.body.model_id);

    if (!dataModel.ds.metadata.cache_config.enabled) {
      return res.status(200).json({ ok: true });
    }

    /**Security check */
    const allowed = DashboardController.securityCheck(dataModel, req.user)
    if (!allowed) {
      return next(
        new HttpException(
          500,
          `Sorry, you are not allowed here, contact your administrator`
        )
      )
    }

    const dataModelObject = JSON.parse(JSON.stringify(dataModel))

    for (const query of req.body.queries) {
      try {
        if (query.queryMode === 'SQL') {
          // Debe coincidir con el SQL ya construido (filtros/permisos inyectados) que se usó al guardar en caché
          const builtSql = connection.BuildSqlQuery(query, dataModelObject, req.user);
          if (builtSql) {
            const hashedQuery = CachedQueryService.build(req.body.model_id, builtSql, 'SQL');
            await CachedQueryService.deleteQuery(hashedQuery);
          }
        } else {
          const built = await DashboardController.buildEdaQuery(query, dataModelObject, req.user, connection);
          if (!('forbidden' in built)) {
            const hashedQuery = CachedQueryService.build(req.body.model_id, built.query, 'EDA');
            await CachedQueryService.deleteQuery(hashedQuery);
          }
        }
      } catch (err) {
        console.log(`cleanDashboardCache: unable to recompute cache key for a query, skipping: ${err}`);
      }
    }

    return res.status(200).json({ ok: true })
  }

    /**
   * Normalizes legacy visibility values to new values
   * @param dashboard Dashboard to normalize
   */
  private static normalizeVisibility(dashboard: any): void {
    if (!dashboard.config.visible) {
      dashboard.config.visible = 'private';
    } else if (dashboard.config.visible === 'public') {
      dashboard.config.visible = 'common';
    } else if (dashboard.config.visible === 'shared') {
      dashboard.config.visible = 'open';
    }
  }

  /**
   * "open" y su alias legacy "shared" son las visibilidades públicas.
   * @param visible Valor de config.visible a comprobar
   */
  private static isPublicVisibility(visible: any): boolean {
    return ['open', 'shared'].includes(visible);
  }

  /**
   * Un admin siempre puede gestionar dashboards públicos; un no-admin solo si
   * custom_behaviour.ALLOW_NON_ADMIN_MANAGE_PUBLIC_REPORTS está activado.
   * @param req Express Request con la información del usuario
   */
  private static canManagePublicDashboards(req: Request): boolean {
    const isAdmin = req.user.role.includes('135792467811111111111110');
    return isAdmin || !!eda_api_config.custom_behaviour?.ALLOW_NON_ADMIN_MANAGE_PUBLIC_REPORTS;
  }

  /**
   * A global filter marked as mandatory (config.filters[].isMandatory, set from the Global Filter
   * dialog) must always have a value for the panels it applies to. The client already strips empty
   * filters out of the filters array before sending a query, so if a mandatory filter's id isn't
   * present here (or carries no value), it means the user removed it — whether by clearing the chip,
   * a dependent-filter cascade emptying it, or editing the URL of a public report — and the query
   * must be refused rather than silently run unfiltered. Not used for forSelector queries: those are
   * what populate the filter's own value list / dependent filter options, so they must run even
   * while the filter has no value yet.
   *
   * liveFilters: the client's own in-memory report filters (id, isMandatory, panelList) for every
   * filter so an unsaved change is reflected immediately, without a page reload. Falls back to the saved config below.
   */
  private static async isMandatoryFilterMissing(dashboardId: string, panelId: string, filters: any[],
    liveFilters?: { id: string; isMandatory: boolean; panelList: string[] }[]): Promise<boolean> {
    if (!dashboardId) return false;

    let mandatoryFilterIds: string[];
    if (liveFilters) {
      mandatoryFilterIds = liveFilters
        .filter((f) => f.isMandatory === true && (!panelId || (f.panelList || []).includes(panelId)))
        .map((f) => f.id);
    } else {
      const dashboard = await Dashboard.findById(dashboardId, 'config.filters').exec();
      const definedFilters: any[] = (dashboard as any)?.config?.filters || [];
      mandatoryFilterIds = definedFilters
        .filter((f: any) => f.isMandatory === true && (!panelId || (f.panelList || []).includes(panelId)))
        .map((f: any) => f.id);
    }

    if (mandatoryFilterIds.length === 0) return false;

    const noValueDateTypes = ['not_null', 'not_null_nor_empty', 'null_or_empty'];

    return mandatoryFilterIds.some((mfId: string) => {
      const applied = (filters || []).find((f: any) => f.filter_id === mfId);
      if (!applied) return true;
      if (noValueDateTypes.includes(applied.filter_type)) return false;
      return !(applied.filter_elements || []).some((el: any) => el.value1?.length > 0 || el.value2?.length > 0);
    });
  }

  /**
   * Restricts what the anonymous user (public links #/public/:id) may query. Its credentials are
   * public, so the server must not trust the body: the request has to name an existing, active,
   * public dashboard whose datasource is the requested model_id. In SQL mode the SQL text must be
   * the one saved in a panel of that dashboard, so no free SQL can be sent.
   * @returns null when allowed (or the user is not anonymous), otherwise the reason it is denied
   */
  static async checkAnonymousQueryScope(req: Request, options: { sqlMode?: boolean } = {}): Promise<string | null> {
    if (!DashboardController.isAnonymousUser(req.user)) return null;

    const dashboardId = req.body?.dashboard?.dashboard_id;
    if (!dashboardId || !mongoose.Types.ObjectId.isValid(String(dashboardId))) {
      return 'Anonymous queries must belong to a public dashboard';
    }

    const dashboard: any = await Dashboard.findById(dashboardId, 'config.visible config.active config.ds config.panel').lean().exec();
    if (!dashboard || !DashboardController.isPublicVisibility(dashboard.config?.visible) || dashboard.config?.active === false) {
      return 'Anonymous queries must belong to a public dashboard';
    }

    const dashboardModelId = dashboard.config?.ds?._id?.toString();
    if (!dashboardModelId || dashboardModelId !== String(req.body?.model_id)) {
      return 'The requested datasource does not belong to this public dashboard';
    }

    if (options.sqlMode) {
      const normalizeSql = (sql: any) => (typeof sql === 'string' ? sql.replace(/\s+/g, ' ').trim() : '');
      const requestedSql = normalizeSql(req.body?.query?.SQLexpression);
      const panelId = req.body?.dashboard?.panel_id;
      const panels: any[] = (dashboard.config?.panel || []).filter((panel: any) => !panelId || panel?.id === panelId);
      const matchesSavedPanel = !!requestedSql && panels.some(
        (panel: any) => normalizeSql(panel?.content?.query?.query?.SQLexpression) === requestedSql
      );
      if (!matchesSavedPanel) {
        return 'Anonymous users can only run the SQL saved in the public dashboard panels';
      }
    }

    return null;
  }

  /**
   * The anonymous user (edaanonim) is the one that opens public links (#/public/:id).
   * Its credentials are shipped with the frontend, so anyone can get its token.
   * @param user Request user
   */
  private static isAnonymousUser(user: any): boolean {
    return user?._id?.toString() === '135792467811111111111112';
  }

  /**
   * True when the user is the anonymous user and custom_behaviour.ANONYMOUS_USER_VISIBILITY_RESTRICTED is false,
   * i.e. the anonymous user sees the whole model like an admin. Missing setting defaults to restricted (true).
   */
  private static isUnrestrictedAnonymousUser(user: any): boolean {
    const restricted = eda_api_config.custom_behaviour?.ANONYMOUS_USER_VISIBILITY_RESTRICTED !== false;
    return !restricted && DashboardController.isAnonymousUser(user);
  }

}

// Normalize dashboard log payload including report name — parsed by the frontend as id--title--detail
export function buildDashboardLogType(dashboardId: any, dashboardTitle: string, extra?: string) {
  const safeId = (dashboardId || '').toString().replace(/\|,\|/g, ' ')
  const safeTitle = (dashboardTitle || '-').toString().replace(/\|,\|/g, ' ')
  if (!extra) return `${safeId}--${safeTitle}`
  const safeExtra = extra.toString().replace(/\|,\|/g, ' ')
  return `${safeId}--${safeTitle}--${safeExtra}`
}

// Normalize panel query error payload with dashboard and panel identifiers, resolving title/panel name from DB when missing
export async function buildPanelQueryErrorType(dashboard: any, err: any, mode: string, sqlQuery: any) {
  const dashboardId = (dashboard && (dashboard.dashboard_id || dashboard._id || dashboard.id)) || ''
  let dashboardTitle = (dashboard && (dashboard.dashboard_name || dashboard.title || dashboard.name)) || '-'
  const panelId = (dashboard && (dashboard.panel_id || dashboard.panelId)) || '-'
  let panelName = (dashboard && (dashboard.panel_name || dashboard.panelTitle || dashboard.panel_title)) || '-'
  if ((dashboardTitle === '-' || panelName === '-') && dashboardId) {
    try {
      const dashboardDoc: any = await Dashboard.findById(dashboardId).exec()
      if (dashboardDoc && dashboardDoc.config) {
        if (dashboardTitle === '-') dashboardTitle = dashboardDoc.config.title || '-'
        if (panelName === '-' && dashboardDoc.config.panel && panelId) {
          const panel = dashboardDoc.config.panel.find(p => (p && p.id) == panelId)
          if (panel && panel.title) panelName = panel.title
        }
      }
    } catch (lookupErr) {
      // Best-effort enrichment: if the lookup fails (e.g. DB down), keep the
      // default values so the original error log is not lost
      console.error('Error enriching panel query error type:', lookupErr);
    }
  }
  const safeMessage = formatDbError(err).replace(/\|,\|/g, ' ').substring(0, 500)
  const rawSql = (sqlQuery || '').toString()
  const rawSqlTrimmed = rawSql.length > 6000 ? rawSql.substring(0, 6000) : rawSql
  const safeSqlB64 = Buffer.from(rawSqlTrimmed, 'utf8').toString('base64')
  const safeSql = (sqlQuery || '').toString().replace(/\|,\|/g, ' ').replace(/--/g, ' ').replace(/\s+/g, ' ').substring(0, 1000)
  const safePanelName = (panelName || '-').toString().replace(/\|,\|/g, ' ').replace(/--/g, ' ').replace(/\s+/g, ' ').substring(0, 180)
  return buildDashboardLogType(dashboardId, dashboardTitle, `mode:${mode}--panel:${panelId}--panel_name:${safePanelName}--error:${safeMessage}--sql_b64:${safeSqlB64}--sql:${safeSql}`)
}

async function setDasboardsAuthorDate(dashboards: any[]) {
  for (const reportType of dashboards) {
    for (const report of reportType) {

      // Setear la fecha si la tiene, sino, asignarle el día de hoy
      report.config.modifiedAt = await DateUtil.convertDashboardDate(report.config.modifiedAt);

      // Si no tiene autor le asignamos 'Undefined'
      if (!report.config.author)
        report.config.author = 'Undefined';
    }
  }
}



