import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';
import { createSalesDuckDbDataSource } from '../../../utils/duckdb-fixture';

/**
 * Verifica que "Importar panel" (menu lateral del dashboard, import-panel.dialog.ts)
 * trae de verdad un panel REAL desde OTRO informe, con el mismo contenido (tipo de
 * grafico + consulta), no solo que aparece un gridster-item mas. El asistente tiene
 * 2 pasos SIEMPRE (onApply() en import-panel.dialog.ts: el primer "Confirmar" pasa
 * al mapeador de filtros, independientemente de si el panel de origen tiene
 * filtros propios que mapear; el segundo "Confirmar" finaliza la importacion) --
 * closeImportPanelModal() (dashboard-sidebar.component.ts) marca el panel resultante
 * con `globalFilterMap` (aunque sea un array vacio sin filtros que mapear), que es
 * precisamente lo que onPanelAction() usa para distinguir un panel importado de uno
 * creado normalmente -- se comprueba que ese campo existe en el panel guardado.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Importar panel" trae un panel real de otro informe con su misma configuracion', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(90_000);
    const sourcePanelTitle = 'Gráfico de Barras (import source)';
    const sourceDashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, sourcePanelTitle, 'sidebar-import-source');
    const sourceFull = await (await api.get(`/dashboard/${sourceDashboardId}`)).json();
    const sourcePanel = sourceFull.dashboard?.config?.panel?.find((p: any) => p.title === sourcePanelTitle);
    expect(sourcePanel, 'no se encuentra el panel de origen recien creado').toBeTruthy();

    // --- Informe destino, vacio, en la MISMA datasource (import-panel.dialog.ts no
    // exige que coincida la datasource, pero asi se evita cualquier duda sobre si
    // una diferencia de datos es la causa de algo) ---
    const dsName = uniqueName('sidebar-import-target-ds');
    const dsRes = await createSalesDuckDbDataSource(api, dsName, uniqueName('sidebarimporttargetfolder').toLowerCase());
    expect(dsRes.status(), await dsRes.text()).toBe(201);
    const dsId = (await dsRes.json()).data_source_id;
    track('datasource', dsId);

    const targetDashRes = await api.post('/dashboard', {
        config: { title: uniqueName('sidebar-import-target-dash'), visible: 'private', panel: [], ds: { _id: dsId }, styles: {}, tag: [] },
    });
    expect(targetDashRes.status(), await targetDashRes.text()).toBe(201);
    const targetDashboardId = (await targetDashRes.json()).dashboard._id;
    track('dashboard', targetDashboardId);

    await page.goto(`/#/dashboard/${targetDashboardId}`);
    await expect(page.locator('#myDashboard')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('gridster-item')).toHaveCount(0);

    await openDashboardSidebar(page);
    const importButton = page.locator('.sidebarLabels', { hasText: esOrCa('Importar panel') });
    await expect(importButton, 'no aparece la opcion "Importar panel" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await importButton.click();

    const dialog = page.locator('.p-dialog').last();
    await expect(dialog, 'no se abre el dialogo de importar panel').toBeVisible({ timeout: 10_000 });

    // "#dashboard" por si solo da un strict-mode violation: tanto el <p-dropdown
    // id="dashboard"> como su <div> interno (PrimeNG) llevan ese mismo id.
    await dialog.locator('p-dropdown#dashboard').click();
    await page.getByRole('option', { name: new RegExp(sourceFull.dashboard.config.title) }).click();

    const panelItem = dialog.locator('.pick-items-scroll').getByText(sourcePanelTitle, { exact: true });
    await expect(panelItem, 'no aparece el panel de origen en la lista de seleccion').toBeVisible({ timeout: 10_000 });
    await panelItem.click();

    // --- Primer "Confirmar": pasa al mapeador de filtros (siempre, aunque no haya nada que mapear) ---
    await dialog.locator('button.confirm-button').click();
    await expect(dialog.getByText(esOrCa('Mapear Filtros')), 'no se llega al paso de mapeo de filtros').toBeVisible({ timeout: 10_000 });

    // --- Segundo "Confirmar": finaliza la importacion ---
    await dialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de importar panel no se cierra tras finalizar').toHaveCount(0, { timeout: 10_000 });

    await expect(page.locator('gridster-item'), 'deberia añadirse un gridster-item con el panel importado').toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('gridster-item').first().locator('svg, canvas'), 'el panel importado no llega a renderizar su grafico').toBeVisible({ timeout: 10_000 });

    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const targetFull = await (await api.get(`/dashboard/${targetDashboardId}`)).json();
    const importedPanel = targetFull.dashboard?.config?.panel?.find((p: any) => p.title === sourcePanelTitle);
    expect(importedPanel, 'el panel importado deberia quedar guardado en el informe destino').toBeTruthy();
    // HALLAZGO: import-panel.dialog.ts emite this._import.panels tal cual (los
    // objetos panel originales, sin clonar) y closeImportPanelModal() los empuja
    // directamente a dashboard.panels sin regenerar su id -- el panel importado
    // conserva el MISMO id que el panel de origen, en otro informe.
    expect(importedPanel.id, 'el panel importado conserva el mismo id que el panel de origen (no se regenera al importar)').toBe(sourcePanel.id);
    expect(importedPanel.content?.chart, 'el tipo de grafico del panel importado no coincide con el original').toBe(sourcePanel.content?.chart);
    expect(importedPanel, 'un panel importado deberia llevar la marca globalFilterMap (aunque sea vacia)').toHaveProperty('globalFilterMap');
});
