import * as  express from 'express';
import { authGuard } from '../../guards/auth-guard';
import { roleGuard } from '../../guards/role-guard';
import { DashboardController } from './dashboard.controller';

const router = express.Router();

/**
 * @openapi
 * /dashboard/:
 *   get:
 *     description: get all dashboards
 *     parameters:
 *     - in: query
 *       name: token
 *       required: true 
 *       description: authorization token
 *     - in: query
 *       name: tags
 *       type: string
 *       required: false
 *       description: dashboard tags
 *     - in: query
 *       name: external
 *       type: object
 *       required: false
 *       description: dashboard external tags
 *     responses:
 *       200:
 *         description: returns all dashboards
 *       400:
 *         description: returns error to load dashboards
 *     tags:
 *       - Dashboard Routes
 */
router.get('', authGuard, DashboardController.getDashboards);

router.post('/clean-refresh', authGuard, DashboardController.cleanDashboardCache);

router.get('/datasource/:id', authGuard, DashboardController.getDataSourceModel);

/**
 * @openapi
 * /dashboard/{id}:
 *   get:
 *     description: returns dashboard by parameter
 *     parameters:
 *     - in: query
 *       name: token
 *       required: true 
 *       description: authorization token
 *     - in: path
 *       name: id
 *       required: true 
 *       description: dashboard id
 *     - in: query
 *       name: cnproperties
 *       type: object
 *       required: false
 *       description: Properties to be pushed to the database connection
 *     - in: query
 *       name: hideWheel
 *       type: boolean
 *       required: false
 *       description: booolean (true/false) to inform to hide the control wheel
 *     - in: query
 *       name: panelMode
 *       type: boolean
 *       required: false
 *       description: booolean (true/false) to inform show only panels
 *     - in: query
 *       name: cnproperties
 *       type: object
 *       required: false
 *       description: Properties to be pushed to the database connection
 *     responses:
 *       200:
 *         description: returns dashboard
 *       500:
 *         description: returns error on load dashboard, being by permit or not existing 
 *     tags:
 *       - Dashboard Routes
 */
router.get('/:id', authGuard, DashboardController.getDashboard);

/**
 * @openapi
 * /dashboard/:
 *   post:
 *     description: create new dashboard
 *     parameters:
 *     - in: query
 *       name: token
 *       required: true 
 *       description: authorization token
 *     - in: body
 *       name: new dashboard
 *       description: introduce body for new dashboard
 *       schema:
 *         type: object
 *         properties:
 *           config: 
 *             type: object
 *             properties:
 *               ds: 
 *                 type: object
 *                 properties:
 *                   _id:
 *                     type: string
 *                     example: "INTRODUCE VALID DATASOURCE _id"
 *               external:
 *                 type: object
 *                 example: {}
 *               refreshTime:
 *                 type: number
 *                 example: null
 *               styles:
 *                 type: object
 *                 properties:
 *                   backgroundColor:
 *                     type: string
 *                     example: "#f1f0f0"    
 *                   customCss:
 *                     type: string
 *                     example: ""     
 *                   filters:
 *                     type: object
 *                     properties:
 *                       fontColor: 
 *                         type: string
 *                         example: "#455a64"
 *                       fontSize: 
 *                         type: number
 *                         example: 0
 *                       fontFamily: 
 *                         type: string
 *                         example: "Questrial" 
 *                   panelColor:
 *                     type: string
 *                     example: "#ffffff"
 *                   panelContent:
 *                     type: object
 *                     properties:
 *                       fontColor: 
 *                         type: string
 *                         example: "#455a64"
 *                       fontSize: 
 *                         type: number
 *                         example: 0
 *                       fontFamily: 
 *                         type: string
 *                         example: "Questrial"    
 *                   panelTitle:
 *                     type: object
 *                     properties:
 *                       fontColor: 
 *                         type: string
 *                         example: "#455a64"
 *                       fontSize: 
 *                         type: number
 *                         example: 0
 *                       fontFamily: 
 *                         type: string
 *                         example: "Questrial"  
 *                   panelTitleAlign:
 *                     type: string
 *                     example: "left"
 *                   titleAlign:
 *                     type: string
 *                     example: "center"
 *                   title:
 *                     type: object
 *                     properties:
 *                       fontColor: 
 *                         type: string
 *                         example: "#455a64"
 *                       fontSize: 
 *                         type: number
 *                         example: 0
 *                       fontFamily: 
 *                         type: string
 *                         example: "Questrial"  
 *               title:
 *                 type: string
 *                 example: "new_dashboard"
 *               visible:
 *                 type: string
 *                 example: "private" 
 *     responses:
 *       201:
 *         description: returns ok and creates dashboard
 *       400:
 *         description: returns error at creating dashboard
 *     tags:
 *       - Dashboard Routes
 */
router.post('', authGuard, DashboardController.create);

/**
* @openapi
* /dashboard/query:
*   post:
*     description: execute the query of the panel
*     parameters: 
*       - name: token
*         in: query
*         description: Authentication token
*         type: string 
*       - name: query
*         in: body
*         required: true
*         type: object
*         description: Query configuration
*     responses:
*       200:
*         description: returns ok 
*       500:
*         description: returns error at querying by permisos o by consult error      
*     tags:
*       - Dashboard Routes
*/
router.post('/query', authGuard, DashboardController.execQuery);

/**
 * @openapi
 * /dashboard/getQuey:
 *   post:
 *     description: returns the panel query  
 *     parameters: 
 *       - name: token
 *         in: query
 *         description: Authentication token
 *         type: string 
 *       - name: query
 *         in: body
 *         required: true
 *         type: object
 *         description: Query configuration
 *     responses:
 *       200:
 *         description: returns ok 
 *       500:
 *         description: returns error by permisos or query error      
 *     tags:
 *       - Dashboard Routes
 */
router.post('/getQuery', authGuard, DashboardController.getQuery);

/**
 * @openapi
 * /dashboard/sql-query:
 *   post:
 *     description: executes a query from SQL mode 
 *     parameters: 
 *       - name: token
 *         in: query
 *         description: Authentication token
 *         type: string 
 *       - name: query
 *         in: body
 *         required: true
 *         type: object
 *         description: Query configuration
 *     responses:
 *       200:
 *         description: returns ok 
 *       500:
 *         description: returns error by permisos or query error
 *     tags:
 *       - Dashboard Routes
 */     
router.post('/sql-query', authGuard, DashboardController.execSqlQuery);

/**
 * @openapi
 * /dashboard/source-fields-query:
 *   post:
 *     description: builds and executes a `SELECT * FROM ... [WHERE ...]` version of the panel's query, for "Mostrar campos de origen"
 *     parameters:
 *       - name: token
 *         in: query
 *         description: Authentication token
 *         type: string
 *       - name: query
 *         in: body
 *         required: true
 *         type: object
 *         description: Query configuration
 *     responses:
 *       200:
 *         description: returns ok
 *       500:
 *         description: returns error by permisos, query error, or unsupported connection type
 *     tags:
 *       - Dashboard Routes
 */
router.post('/source-fields-query', authGuard, DashboardController.getSourceFieldsData);

/**
 * @openapi
 * /dashboard/grouped-subtotals-query:
 *   post:
 *     description: runs one GROUP BY + aggregate query per nesting level for a table's "subtotales agrupados" (grouping columns identified by index into query.fields, not by name)
 *     parameters:
 *       - name: token
 *         in: query
 *         description: Authentication token
 *         type: string
 *       - name: query
 *         in: body
 *         required: true
 *         type: object
 *         description: "Query configuration plus a groupBy object ({ fieldIndexes, numericFields: [{fieldIndex, aggregation}] })"
 *     responses:
 *       200:
 *         description: returns ok
 *       500:
 *         description: returns error by permisos, query error, or unsupported connection type
 *     tags:
 *       - Dashboard Routes
 */
router.post('/grouped-subtotals-query', authGuard, DashboardController.getGroupedSubtotalsData);

/**
 * @openapi
 * /dashboard/view-query:
 *   post:
 *     description: creates the SQL query from panel
 *     parameters: 
 *       - name: token
 *         in: query
 *         description: Authentication token
 *         type: string 
 *       - name: query
 *         in: body
 *         required: true
 *         type: object
 *         description: Query configuration
 *     responses:
 *       200:
 *         description: returns ok 
 *       500:
 *         description: returns error  by permisos or query error
 *     tags:
 *       - Dashboard Routes
 */
router.post('/view-query', authGuard, roleGuard, DashboardController.execView)

/**
 *@openapi
 * /dashboard/:id :
*    put:
*      description: update / save dashboard
*      consumes:
*        - application/json
*      parameters:
*        - in: query
*          name: id
*          required: true
*          schema:
*          type: string
*          description: ID del deshaboard a actualizar
*      responses:
*        '200':
*          description: OK
*        '400':
*          description: Dashboard no existente
*        '500':
*          description: Error debido a permisos o error de consulta
*      tags:
*        - Dashboard Routes
 */     
router.put('/:id', authGuard, DashboardController.update);

/**
 * @openapi
 * /dashboard/import:
 *   post:
 *     description: Imports a dashboard keeping its _id. Groups are matched by name (groupsName) and the owner by email (userEmail).
 *     parameters:
 *     - in: query
 *       name: token
 *       required: true
 *       description: authorization token
 *     - in: query
 *       name: onConflict
 *       required: false
 *       description: "ask: answers 409 when an element with the same id or name exists; overwrite: overwrites it; rename: creates a copy with a new id named after the name parameter. Omitted: overwrites by id"
 *     - in: query
 *       name: name
 *       required: false
 *       description: new name when onConflict is rename
 *     - in: body
 *       name: dashboard
 *       description: dashboard as returned by GET /dashboard/{id}/export
 *     responses:
 *       200:
 *         description: Existing dashboard overwritten. Returns the users / groups report.
 *       201:
 *         description: Dashboard created with the given _id. Returns the users / groups report.
 *       409:
 *         description: onConflict ask and a dashboard with the same id or title exists (conflict = { _id, name }). Nothing was saved
 *       400:
 *         description: Missing config or invalid _id
 *       403:
 *         description: Admin or datasource creator role required
 *     tags:
 *       - Dashboard Routes
 */
router.post('/import', authGuard, roleGuard, DashboardController.importDashboard);

/**
 * @openapi
 * /dashboard/{id}/export:
 *   get:
 *     description: Returns a dashboard ready to be exported, labelled with the current names of its groups and owner.
 *     parameters:
 *     - in: query
 *       name: token
 *       required: true
 *       description: authorization token
 *     responses:
 *       200:
 *         description: Dashboard to export
 *       404:
 *         description: Dashboard not found
 *     tags:
 *       - Dashboard Routes
 */
router.get('/:id/export', authGuard, roleGuard, DashboardController.exportDashboard);

/**
 * @openapi
 * /dashboard/:id :
 *   delete:
 *     description: erase dashboard
 *     responses:
 *       200:
 *         description: returns ok 
 *       400:
 *         description: dashboard non existenting
 *       500:
 *         description: returns error  by permisos or query error     
 *     tags:
 *       - Dashboard Routes
 */
router.delete('/:id', authGuard, DashboardController.delete);

router.put('/:id/updateSpecific', authGuard, DashboardController.updateSpecific);

router.post('/:id/clone', authGuard, DashboardController.clone);

router.get('/:id/visibility', DashboardController.getIsPublic);

router.get('/version/:versionId', authGuard, DashboardController.getDashboardVersionDetail);

router.get('/:id/versions', authGuard, DashboardController.getDashboardVersions);

export default router;
