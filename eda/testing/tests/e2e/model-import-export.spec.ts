import { test, expect } from '../fixtures/e2e-base';
import { esOrCa, esOrCaExact } from '../../utils/locale-catalog';
import { createSalesDuckDbDataSource } from '../../utils/duckdb-fixture';

/**
 * /admin/models/import-export (ModelImportExportPage), nunca probado hasta ahora.
 *
 * A diferencia de /admin/email-settings y /admin/ai-settings, aqui exportar e
 * importar SI se prueba de principio a fin contra el backend real: a diferencia de
 * la config de correo/IA (un unico documento global compartido por toda la
 * instalacion), el modelo y el dashboard que se exportan/importan aqui son los que
 * este MISMO test crea y limpia (prefijo PWTEST_), asi que no hay riesgo de
 * sobreescribir nada de la instalacion real -- re-importar el JSON exportado de la
 * fuente de datos no toca su password real (UpdateDataSource en
 * datasource.controller.ts mantiene la contraseña ya guardada en vez de
 * sobreescribirla en cuanto ve el placeholder "__-(··)-__" que GetDataSourceById ya
 * deja en el JSON exportado, en vez de la contraseña real).
 *
 * El plugin de importacion de Mondrian (mondrian-import.component.ts) SI necesita una
 * conexion real a una BD externa (Postgres/MySQL/.../Snowflake) para completar una
 * importacion de verdad, fuera del alcance acordado de esta suite (ver "Limitaciones
 * conocidas" en el README) -- se prueba solo lo que no necesita esa conexion: la UI
 * del panel colapsable, "Probar conexión" contra un host inalcanzable (mismo patron
 * que datasource-wizard.spec.ts) y la validacion del archivo de esquema.
 */

async function readDownloadText(download: import('@playwright/test').Download): Promise<string> {
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf-8');
}

test.describe('Importar/exportar modelos y dashboards (/admin/models/import-export)', () => {
    test('exportar un modelo trae el JSON real, y reimportarlo modificado actualiza sus columnas de verdad', async ({ page, api, uniqueName, track }) => {
        test.setTimeout(120_000);
        const dsName = uniqueName('model-export-ds');
        const dsRes = await createSalesDuckDbDataSource(api, dsName, uniqueName('modelexportfolder').toLowerCase());
        expect(dsRes.status(), await dsRes.text()).toBe(201);
        const dsId = (await dsRes.json()).data_source_id;
        track('datasource', dsId);

        await page.goto('/#/admin/models/import-export');
        const modelsCard = page.locator('.grid.gap-6.md\\:grid-cols-2 > div').nth(0);
        await expect(modelsCard.getByRole('heading', { name: esOrCaExact('Fuente de datos') })).toBeVisible({ timeout: 15_000 });

        await modelsCard.locator('p-dropdown').click();
        await page.getByRole('option', { name: dsName, exact: true }).click();

        const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
        // El boton de export-tab y el de accion comparten el mismo texto "Exportar":
        // el de accion es el ultimo en el DOM (solo aparece dentro de la pestaña activa).
        await modelsCard.getByRole('button', { name: esOrCa('Exportar'), exact: true }).last().click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('modelo.json');

        const exported = JSON.parse(await readDownloadText(download));
        expect(exported._id).toBe(dsId);
        expect(exported.ds.metadata.model_name).toBe(dsName);
        const productoColumn = exported.ds.model.tables[0].columns.find((c: any) => c.column_name === 'producto');
        expect(productoColumn, 'no se encuentra la columna "producto" en el modelo exportado').toBeTruthy();

        // Modifica un dato real del modelo y lo reimporta: si el flujo de import
        // funciona, este cambio debe quedar guardado en el servidor.
        const newDisplayName = `Producto (${uniqueName('reimportado')})`;
        productoColumn.display_name.default = newDisplayName;

        await modelsCard.getByRole('button', { name: esOrCa('Importar'), exact: true }).first().click();
        await modelsCard.locator('input[type="file"]').setInputFiles({
            name: 'modelo.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify(exported)),
        });
        await modelsCard.getByRole('button', { name: esOrCa('Importar'), exact: true }).last().click();
        // Same _id and name as the existing model: the import asks whether to overwrite it or rename it
        await page.getByRole('button', { name: esOrCa('Sobrescribir') }).click({ timeout: 20_000 });
        await expect(page.getByText(esOrCa('Modelo importado correctamente')), 'no aparece el toast de modelo importado').toBeVisible({ timeout: 20_000 });

        const afterRes = await api.get(`/datasource/${dsId}`);
        expect(afterRes.ok()).toBeTruthy();
        const after = await afterRes.json();
        const afterColumn = after.dataSource.ds.model.tables[0].columns.find((c: any) => c.column_name === 'producto');
        expect(afterColumn.display_name.default, 'el cambio reimportado no quedo guardado en el servidor').toBe(newDisplayName);
    });

    test('reimportar un modelo sin una columna avisa de los dashboards que la usan', async ({ page, api, uniqueName, track }) => {
        test.setTimeout(90_000);
        const dsRes = await createSalesDuckDbDataSource(api, uniqueName('integrity-ds'), uniqueName('integrityfolder').toLowerCase());
        expect(dsRes.status(), await dsRes.text()).toBe(201);
        const dsId = (await dsRes.json()).data_source_id;
        track('datasource', dsId);

        const model = (await (await api.get(`/datasource/${dsId}/export`)).json()).dataSource;
        const table = model.ds.model.tables[0];
        const panelUsing = (column: string) => ({
            id: column, title: column, w: 10, h: 5, x: 0, y: 0,
            content: { query: { query: { queryMode: 'EDA', fields: [{ table_id: table.table_name, column_name: column }], filters: [] } } },
        });
        const createDashboard = async (title: string, column: string) => {
            const res = await api.post('/dashboard', {
                config: { title, visible: 'private', panel: [panelUsing(column)], ds: { _id: dsId }, styles: {}, tag: [] },
            });
            expect(res.status(), await res.text()).toBe(201);
            track('dashboard', (await res.json()).dashboard._id);
        };
        const brokenTitle = uniqueName('integrity-broken');
        const validTitle = uniqueName('integrity-valid');
        await createDashboard(brokenTitle, 'producto');
        await createDashboard(validTitle, 'categoria');

        const dashboardsLoaded = page.waitForResponse(r => /\/dashboard\/?\?/.test(r.url()) && r.ok());
        await page.goto('/#/admin/models/import-export');
        await dashboardsLoaded;

        table.columns = table.columns.filter((c: any) => c.column_name !== 'producto');
        const modelsCard = page.locator('.grid.gap-6.md\\:grid-cols-2 > div').nth(0);
        await modelsCard.getByRole('button', { name: esOrCa('Importar'), exact: true }).first().click();
        await modelsCard.locator('input[type="file"]').setInputFiles({
            name: 'modelo.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify(model)),
        });
        await modelsCard.getByRole('button', { name: esOrCa('Importar'), exact: true }).last().click();
        await page.getByRole('button', { name: esOrCa('Sobrescribir') }).click({ timeout: 20_000 });

        const warning = page.locator('.p-toast-message-warn', { hasText: brokenTitle });
        await expect(warning, 'no avisa del dashboard que usa la columna eliminada').toBeVisible({ timeout: 20_000 });
        await expect(warning, 'avisa de un dashboard que sigue siendo valido').not.toContainText(validTitle);
    });

    test('exportar un dashboard trae el JSON real, y reimportarlo modificado actualiza su titulo de verdad', async ({ page, api, uniqueName, track }) => {
        test.setTimeout(60_000);
        const dsRes = await createSalesDuckDbDataSource(api, uniqueName('dash-export-ds'), uniqueName('dashexportfolder').toLowerCase());
        expect(dsRes.status(), await dsRes.text()).toBe(201);
        const dsId = (await dsRes.json()).data_source_id;
        track('datasource', dsId);

        const title = uniqueName('dash-export-dash');
        const dashRes = await api.post('/dashboard', {
            config: { title, visible: 'private', panel: [], ds: { _id: dsId }, styles: {}, tag: [] },
        });
        expect(dashRes.status(), await dashRes.text()).toBe(201);
        const dashboardId = (await dashRes.json()).dashboard._id;
        track('dashboard', dashboardId);

        await page.goto('/#/admin/models/import-export');
        const dashboardsCard = page.locator('.grid.gap-6.md\\:grid-cols-2 > div').nth(1);
        await expect(dashboardsCard.getByText('Dashboards', { exact: true })).toBeVisible({ timeout: 15_000 });

        await dashboardsCard.locator('p-dropdown').click();
        await page.getByRole('option', { name: title, exact: true }).click();

        const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
        await dashboardsCard.getByRole('button', { name: esOrCa('Exportar'), exact: true }).last().click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe(`${title}.json`);

        const exported = JSON.parse(await readDownloadText(download));
        expect(exported._id).toBe(dashboardId);
        expect(exported.config.title).toBe(title);

        const newTitle = `${title} (reimportado)`;
        exported.config.title = newTitle;

        await dashboardsCard.getByRole('button', { name: esOrCa('Importar'), exact: true }).first().click();
        await dashboardsCard.locator('input[type="file"]').setInputFiles({
            name: 'dashboard.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify(exported)),
        });
        await dashboardsCard.getByRole('button', { name: esOrCa('Importar'), exact: true }).last().click();
        // Same _id as the existing dashboard: the import asks whether to overwrite it or rename it
        await page.getByRole('button', { name: esOrCa('Sobrescribir') }).click({ timeout: 20_000 });
        await expect(page.getByText(esOrCa('Dashboard actualizado correctamente')), 'no aparece el toast de dashboard actualizado').toBeVisible({ timeout: 20_000 });

        const afterRes = await api.get(`/dashboard/${dashboardId}`);
        expect(afterRes.ok()).toBeTruthy();
        const after = await afterRes.json();
        expect(after.dashboard.config.title, 'el titulo reimportado no quedo guardado en el servidor').toBe(newTitle);
    });

    test('plugin de importacion de Mondrian: panel colapsable, "Probar conexión" contra host inalcanzable, y validacion de esquema invalido', async ({ page }) => {
        await page.goto('/#/admin/models/import-export');
        const pluginPanel = page.locator('#plugin-panel-mondrian-import');
        const pluginToggle = page.getByRole('button', { name: esOrCa('Importar modelos de datos de Mondrian') });
        await expect(pluginToggle).toBeVisible({ timeout: 15_000 });

        // Colapsado por defecto.
        await expect(pluginToggle).toHaveAttribute('aria-expanded', 'false');
        await pluginToggle.click();
        await expect(pluginToggle).toHaveAttribute('aria-expanded', 'true');
        await expect(pluginPanel.locator('#mondrianHost')).toBeVisible();

        // --- "Probar conexión" contra un host inalcanzable: error controlado, sin crashear ---
        await pluginPanel.locator('#mondrianHost').fill('127.0.0.1');
        await pluginPanel.locator('#mondrianPort').fill('1');
        await pluginPanel.locator('#mondrianDatabase').fill('no_existe');
        await pluginPanel.locator('#mondrianUser').fill('no_existe');
        await pluginPanel.locator('#mondrianPassword').fill('no_existe');
        await pluginPanel.getByRole('button', { name: esOrCa('Probar conexión') }).click();
        await expect(page.locator('.p-toast-message-error, .swal2-popup'), 'deberia mostrar un error de conexion controlado').toBeVisible({ timeout: 20_000 });

        // --- Un archivo que no es un esquema Mondrian (sin "<Schema") se rechaza SIN
        // llegar a intentar conectar con la BD (import() comprueba esto antes) ---
        await pluginPanel.locator('input[type="file"]').setInputFiles({
            name: 'no-es-un-esquema.xml',
            mimeType: 'text/xml',
            buffer: Buffer.from('<NotASchema><foo/></NotASchema>'),
        });
        await pluginPanel.getByRole('button', { name: esOrCa('Importar esquema de Mondrian') }).click();
        await expect(page.getByText(esOrCa('El archivo no es un esquema de Mondrian válido')), 'no aparece el error de esquema invalido').toBeVisible({ timeout: 10_000 });
    });
});
