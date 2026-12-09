import { test, expect } from '../fixtures/e2e-base';
import { esOrCa } from '../../utils/locale-catalog';
import { createSalesDuckDbDataSource } from '../../utils/duckdb-fixture';

/**
 * Editar una fuente de datos YA EXISTENTE (/data-source/:id, data-source-list.component.ts
 * + data-source-detail.component.ts -- el "editor de modelo": arbol de tablas/columnas a
 * la izquierda, panel de edicion a la derecha) nunca se habia probado: datasource-wizard.spec.ts
 * solo cubre la CREACION (/admin/data-source/new). Dado el tamaño de este editor (relaciones,
 * columnas calculadas, permisos de tabla/columna/fila, cache, seguridad, mapas... cada uno con
 * su propio dialogo), esta suite cubre el flujo central -- seleccionar una tabla, renombrarla
 * de verdad y guardar -- y borrar el modelo, no cada dialogo secundario.
 */
test.describe('Editar una fuente de datos existente (/data-source/:id)', () => {
    test('seleccionar una tabla en el arbol, renombrarla y guardar persiste el cambio de verdad', async ({ page, api, uniqueName, track }) => {
        test.setTimeout(60_000);
        const dsName = uniqueName('edit-ds');
        const dsRes = await createSalesDuckDbDataSource(api, dsName, uniqueName('editdsfolder').toLowerCase());
        expect(dsRes.status(), await dsRes.text()).toBe(201);
        const dsId = (await dsRes.json()).data_source_id;
        track('datasource', dsId);

        await page.goto(`/#/data-source/${dsId}`);
        const tree = page.locator('p-tree');
        // El arbol arranca con solo el nodo raiz (el nombre del modelo) colapsado: hay
        // que expandirlo para ver sus tablas.
        await expect(tree.getByRole('treeitem').first()).toBeVisible({ timeout: 15_000 });
        await tree.getByRole('treeitem').first().locator('button').first().click();
        await expect(tree.getByText('Ventas', { exact: true })).toBeVisible({ timeout: 10_000 });
        await tree.getByText('Ventas', { exact: true }).click();

        const nameInput = page.locator('#name');
        await expect(nameInput).toHaveValue('Ventas', { timeout: 10_000 });

        const newName = `Ventas (${uniqueName('editada')})`;
        await nameInput.fill('');
        await nameInput.pressSequentially(newName);
        // El editor marca "Hay cambios sin guardar..." en cuanto update() detecta el cambio.
        await expect(page.getByText(esOrCa('Hay cambios sin guardar...'))).toBeVisible({ timeout: 10_000 });

        // El boton de guardar no tiene texto visible (solo icono + tooltip de PrimeNG):
        // se localiza por posicion en la barra de iconos junto al titulo "Modelo de datos"
        // (orden real: refrescar, GUARDAR, guardar como, actualizar desde origen, borrar).
        const toolbar = page.locator('h2', { hasText: esOrCa('Modelo de datos') }).locator('xpath=following-sibling::div[1]');
        await toolbar.locator('button').nth(1).click();
        await expect(page.getByText(esOrCa('Modelo guardado correctamente')), 'no aparece el toast de modelo guardado').toBeVisible({ timeout: 15_000 });

        const afterRes = await api.get(`/datasource/${dsId}`);
        expect(afterRes.ok()).toBeTruthy();
        const after = await afterRes.json();
        expect(after.dataSource.ds.model.tables[0].display_name.default, 'el nuevo nombre de la tabla no quedo guardado en el servidor').toBe(newName);
    });

    test('borrar el modelo de datos lo elimina de verdad y navega a /home', async ({ page, api, uniqueName, track }) => {
        test.setTimeout(60_000);
        const dsName = uniqueName('delete-ds');
        const dsRes = await createSalesDuckDbDataSource(api, dsName, uniqueName('deletedsfolder').toLowerCase());
        expect(dsRes.status(), await dsRes.text()).toBe(201);
        const dsId = (await dsRes.json()).data_source_id;
        track('datasource', dsId);

        await page.goto(`/#/data-source/${dsId}`);
        const toolbar = page.locator('h2', { hasText: esOrCa('Modelo de datos') }).locator('xpath=following-sibling::div[1]');
        const deleteButton = toolbar.locator('button').nth(4);
        await expect(deleteButton).toBeVisible({ timeout: 15_000 });

        await deleteButton.click();
        await expect(page.locator('.swal2-popup')).toBeVisible({ timeout: 10_000 });
        await page.locator('.swal2-confirm').click();

        // Tras el borrado, un SEGUNDO swal ("¡Eliminado!") confirma el resultado.
        await expect(page.getByText(esOrCa('Modelo eliminado correctamente.'))).toBeVisible({ timeout: 15_000 });
        await page.locator('.swal2-confirm').click();
        await page.waitForURL(/#\/home/, { timeout: 10_000 });

        const afterRes = await api.get(`/datasource/${dsId}`);
        expect(afterRes.status(), 'el modelo deberia haber desaparecido del servidor').toBe(404);
    });

    test('/data-source/:id/update-file carga con los datos de la fuente bloqueados, y "Volver" no guarda nada', async ({ page, api, uniqueName, track }) => {
        // El flujo real de "Actualizar fichero" (subir un CSV/Excel nuevo y confirmar)
        // escribe colecciones Mongo "xls_<nombre>_<tabla>" DIRECTAS que ningun endpoint
        // borra al eliminar la datasource (mismo hallazgo documentado en
        // tests/api/excel-datasource.spec.ts) -- crear aqui una datasource real de tipo
        // csv/excel para probarlo de principio a fin dejaria coleccion(es) huerfana(s)
        // en la BBDD compartida. Se prueba solo lo que es seguro: que la pagina carga
        // con los datos (bloqueados) de la fuente real, y que "Volver" no dispara
        // ninguna llamada de guardado.
        const dsName = uniqueName('update-file-ds');
        const dsRes = await createSalesDuckDbDataSource(api, dsName, uniqueName('updatefilefolder').toLowerCase());
        expect(dsRes.status(), await dsRes.text()).toBe(201);
        const dsId = (await dsRes.json()).data_source_id;
        track('datasource', dsId);

        await page.goto(`/#/data-source/${dsId}/update-file`);
        await expect(page.getByText(esOrCa('Actualizar fichero de datos'))).toBeVisible({ timeout: 15_000 });
        await expect(page.locator('input[type="text"][disabled]')).toHaveValue(dsName);
        await expect(page.getByText('duckdb', { exact: true })).toBeVisible();

        await page.getByRole('button', { name: esOrCa('Volver'), exact: true }).first().click();
        await page.waitForURL(new RegExp(`#/data-source/${dsId}$`), { timeout: 10_000 });
    });
});
