import * as express from 'express';
import { authGuard } from '../../guards/auth-guard';
import { roleGuard } from '../../guards/role-guard';
import { MondrianController } from './mondrian.controller';

const router = express.Router();

/**
 * @openapi
 * /mondrian/import:
 *   post:
 *     description: Creates a new datasource translating a Pentaho Mondrian 3.x schema (XML) with the given database connection
 *     parameters:
 *       - name: token
 *         description: Authentication token
 *         type: string
 *       - name: body
 *         in: body
 *         required: true
 *         schema:
 *           type: object
 *           properties:
 *             xml:
 *               type: string
 *             connection:
 *               type: object
 *               description: type (postgres, mysql, sqlserver, oracle, snowflake, vertica, clickhouse), host, port, database, schema, user, password, sid, warehouse, poolLimit, ssl
 *             allowCache:
 *               type: boolean
 *             name:
 *               type: string
 *             description:
 *               type: string
 *             hideUnmapped:
 *               type: boolean
 *             onConflict:
 *               type: string
 *               description: "ask (default): answers 409 when a model with the same name exists; overwrite: overwrites it keeping its id"
 *     responses:
 *       200:
 *         description: A datasource with the same name already existed and was overwritten keeping its id, owner and permissions (overwritten = true)
 *       201:
 *         description: Datasource created. Returns its id, a summary and the translation warnings
 *       409:
 *         description: A datasource with the same name already exists (conflict = { _id, name }). Nothing was saved
 *       400:
 *         description: Invalid Mondrian schema, missing connection data, unsupported connection type, or physical tables/columns of the schema that do not exist in the database (listed in missingTables and missingColumns)
 *       500:
 *         description: Can't connect to the database
 *     tags:
 *       - Mondrian Plugin Routes
 */
router.post('/import', authGuard, roleGuard, MondrianController.importSchema);

export default router;
