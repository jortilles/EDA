import * as  express from 'express';
import { authGuard } from '../../guards/auth-guard';
import { roleGuard } from '../../guards/role-guard';
import { DataSourceController } from './datasource.controller';
import { DashboardController } from '../dashboard/dashboard.controller';

const router = express.Router();

/**
 * @openapi
 * /datasource/:
 *   get:
 *     description: Get all existing data sources in the current database
 *     responses:
 *       200:
 *         description: Returns all existing dashboards
 *       404:
 *         description: Error loading datasources
 *     parameters:
 *     - in: path
 *       name: tags
 *       type: string
 *       required: false
 *       description: datasource tags
 *     tags:
 *       - DataSource Routes
 */
router.get('', authGuard, roleGuard, DataSourceController.GetDataSources);



/**
 * @openapi
 * /datasource/names:
 *   get:
 *     description: Get all data sources names in the current database 
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *     responses:
 *       200:
 *         description: Returns all dashboard names
 *       500:
 *         description: Error loading datasources
 *     tags:
 *       - DataSource Routes
 */
router.get('/names', authGuard, roleGuard, DataSourceController.GetDataSourcesNames);



/**
 * @openapi
 * /datasource/namesForDashboard:
 *   get:
 *     description: Get all the data sources names for each dashboard, filtered by permits and current users
 *     parameters:
 *       - name: token
 *         in: query
 *         description: Authentication token
 *         type: string
 *         required: true
 *       - name: external
 *         in: query
 *         type: object 
 *         required: false
 *         description: external value
 *     responses:
 *       200:
 *         description: Returns all available dashboard names 
 *       500:
 *         description: Error loading data sources
 *     tags:
 *       - DataSource Routes
 */
router.get('/namesForDashboard', authGuard, DataSourceController.GetDataSourcesNamesForDashboard)

/**
 * @openapi
 * /datasource/namesForEdit:
 *   get:
 *     description: Get all data sources names for dashboard, filtered by permits and users
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *     responses:
 *       200:
 *         description: Returns all dashboards names available
 *       500:
 *         description: Error loading datasources
 *     tags:
 *       - DataSource Routes
 */
router.get('/namesForEdit', authGuard, DataSourceController.GetDataSourcesNamesForEdit)



/**
 * @openapi
 * /datasource/check-connection:
 *   get:
 *     description: Checks the connection with the current database
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *     responses:
 *       200:
 *         description: Successful connection with the database 
 *       500:
 *         description: Can´t connect to the database
 *     tags:
 *       - DataSource Routes
 */
router.get('/check-connection', authGuard, roleGuard, DataSourceController.CheckConnection);



/**
 * @openapi
 * /datasource/check-connection/{id}:
 *   get:
 *     description: Checks the connection with the current database for one specific datasource
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: id
 *         in: path
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: Returns okay, successful connection with the database and datasource
 *       500:
 *         description: Can't connect with the current database
 *     tags:
 *       - DataSource Routes
 */
router.get('/check-connection/:id', authGuard, roleGuard, DataSourceController.CheckStoredConnection);



/* DUCKDB ROUTES crud — must be before /:id to avoid wildcard capture */

/**
 * @openapi
 * /datasource/duckdb-folders:
 *   get:
 *     description: Returns the list of existing DuckDB folders available on the server
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *     responses:
 *       200:
 *         description: List of folder names
 *       500:
 *         description: Server error
 *     tags:
 *       - DataSource Routes
 */
router.get('/duckdb-folders', authGuard, roleGuard, DataSourceController.GetDuckDbFolders);

/**
 * @openapi
 * /datasource/duckdb-add-table/{id}:
 *   post:
 *     description: Adds a new CSV table to an existing DuckDB datasource
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: id
 *         in: path
 *         required: true
 *         type: string
 *         description: Datasource ID
 *       - name: body
 *         in: body
 *         required: true
 *         description: fileName, csvContent and columnsConfig of the new table
 *     responses:
 *       201:
 *         description: Table added successfully
 *       400:
 *         description: Missing required fields
 *       404:
 *         description: Datasource not found
 *     tags:
 *       - DataSource Routes
 */
router.post('/duckdb-add-table/:id', authGuard, roleGuard, DataSourceController.AddDuckDbTable);

/**
 * @openapi
 * /datasource/duckdb-table/{id}/{tableName}:
 *   delete:
 *     description: Deletes a CSV table from an existing DuckDB datasource (removes file from disk)
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: id
 *         in: path
 *         required: true
 *         type: string
 *         description: Datasource ID
 *       - name: tableName
 *         in: path
 *         required: true
 *         type: string
 *         description: Name of the table (CSV file without extension)
 *     responses:
 *       200:
 *         description: Table deleted successfully
 *       400:
 *         description: Invalid DuckDB datasource
 *       404:
 *         description: Datasource not found
 *     tags:
 *       - DataSource Routes
 */
router.delete('/duckdb-table/:id/:tableName', authGuard, roleGuard, DataSourceController.DeleteDuckDbCsv);

/**
 * @openapi
 * /datasource/{id}:
 *   get:
 *     description: Get datasource by id parameter
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: id
 *         in: path
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: Returns ok
 *       404:
 *         description: Can´t find datasource
 *     tags:
 *       - DataSource Routes
 */
router.get('/:id', authGuard, roleGuard, DataSourceController.GetDataSourceById);




/**
* @openapi
* /datasource/add-data-source:
*   post:
*     description: Add a new datasource of any type
*     parameters: 
*       - name: token
*         in: query
*         description: Authentication token
*         type: string 
*       - name: datasource
*         in: body
*         required: true
*         type: object
*         description: Create a new datasource
*         schema:
*            type: object
*            properties:
*              name:
*                type: string
*              type:
*                type: string
*                example: "mysql?, postgres?, vertica?, sqlserver?, oracle?, bigquery?, snowflake?, jsonwebservice?" 
*              host:
*                type: string
*              database:
*                type: string
*              port:
*                type: number
*              user: 
*                type: string
*              password:
*                type: string
*              warehouse:
*                type: string
*                example: null
*              schema:
*                type: string
*                example: null
*              poolLimit:
*                type: number
*                example: null
*              sid:
*                type: number
*                example: 1
*              optimize:
*                type: number
*                example: 0
*              allowCache:
*                type: number
*                example: 1
*              ssl:
*                type: boolean
*                example: false
*              filter:
*                type: string
*                example: null
*              external:
*                type: object
*                example: {"":""}
*     responses:
*       201:
*         description: Creation of the new datasource successful
*       500:
*         description: Error trying to create the new datasource
*     tags:
*       - DataSource Routes
*/
router.post('/add-data-source/', authGuard, roleGuard, DataSourceController.GenerateDataModel);

router.post('/add-duckdb-data-source', authGuard, roleGuard, DataSourceController.AddDuckDBDataSource);



/**
 * @openapi
 * /datasource/query:
 *   post:
 *     description: Executes the query from the given panel
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: query
 *         in: body
 *         required: true
 *         type: object
 *     responses:
 *       200:
 *         description: Returns ok, the query has been executed 
 *       500:
 *         description: Returns error at querying, check your permissions and query syntax
 *     tags:
 *       - DataSource Routes 
 */
router.post('/query', authGuard, roleGuard, DashboardController.execQuery);



/**
 * @openapi
 * /datasource/reload/{id}:
 *   post:
 *     description: Refresh the datasource by it's id
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: id
 *         in: path
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: Returns ok
 *       500:
 *         description: Error trying to refresh the datasource
 *     tags:
 *       - DataSource Routes 
 */
router.post('/reload/:id', authGuard, roleGuard, DataSourceController.RefreshDataModel);



/**
 * @openapi
 * /datasource/remove-cache:
 *   post:
 *     description: Remove cache from model id
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: id
 *         in: formData
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: Returns ok
 *     tags:
 *       - DataSource Routes 
 */
router.post('/copy/:id', authGuard, roleGuard, DataSourceController.CopyDataSource);

router.post('/remove-cache', authGuard, roleGuard, DataSourceController.removeCacheFromModel);



/**
 * @openapi
 * /datasource/{id}:
 *   put:
 *     description: Put a new datasource or update an existing one.
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: ds
 *         description: An Edalitics datasource. See (https://doc.edalitics.com/en/index.html#/modelo_de_datos?id=eda39s-data-model)
 *         in: body 
 *         schema:
 *            type: object
 *     responses:
 *       200:
 *         description: Datasource successfully updated
 *       500:
 *         description: Datasource not found, error trying to remove this datasource
 *     tags:
 *       - DataSource Routes
 */
router.put('/:id', authGuard, roleGuard, DataSourceController.UpdateDataSource);

/**
 * @openapi
 * /datasource/import:
 *   post:
 *     description: Imports a data model keeping its _id. Users are matched by email / name and groups by name. The password is never accepted; an existing model keeps its stored password.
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
 *       name: datasource
 *       description: data model as returned by GET /datasource/{id}/export
 *     responses:
 *       200:
 *         description: Model created or overwritten. Returns whether it was created and the users / groups report.
 *       409:
 *         description: onConflict ask and a model with the same id or name exists (conflict = { _id, name }). Nothing was saved
 *       400:
 *         description: Invalid model or _id
 *       403:
 *         description: Admin or datasource creator role required
 *     tags:
 *       - DataSource Routes
 */
router.post('/import', authGuard, roleGuard, DataSourceController.ImportDataSource);

/**
 * @openapi
 * /datasource/{id}/export:
 *   get:
 *     description: Returns a data model ready to be exported, with the password masked and the permissions labelled with the current user / group names and emails.
 *     parameters:
 *     - in: query
 *       name: token
 *       required: true
 *       description: authorization token
 *     responses:
 *       200:
 *         description: Data model to export
 *       404:
 *         description: Datasource not found
 *     tags:
 *       - DataSource Routes
 */
router.get('/:id/export', authGuard, roleGuard, DataSourceController.ExportDataSource);



/**
 * @openapi
 * /datasource/{id}:
 *   delete:
 *     description: Remove a datasource
 *     parameters: 
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: id
 *         in: path
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: Datasource updated
 *       500:
 *         description: Datasource not found
 *     tags:
 *       - DataSource Routes 
 */
router.delete('/:id', authGuard, roleGuard, DataSourceController.DeleteDataSource);

export default router;
