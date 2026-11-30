import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { createSalesDuckDbDataSource } from '../../../utils/duckdb-fixture';

/**
 * Verifica que "Nuevo panel", "Nuevo texto" y "Nuevo navegador" (menu lateral del
 * dashboard, dashboard-sidebar.component.ts:onAddWidget()/onAddTitle()/
 * onAddTabsPanel()) añaden de verdad un elemento NUEVO y persistido con el tipo
 * correcto (EdaPanelType: BLANK=0, TITLE=1, TABS=2 -- eda-panel.model.ts), no solo
 * que aparece un gridster-item mas en pantalla. Las tres comparten el mismo patron
 * (push a this.panels + setNotSaved), asi que se agrupan en un unico escenario en
 * vez de 3 videos casi identicos -- a diferencia de "Nuevo filtro"
 * (new-global-filter.spec.ts), que tiene su propio dialogo de configuracion y
 * merece su propio escenario.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Nuevo panel"/"Nuevo texto"/"Nuevo navegador" añaden y persisten el tipo de elemento correcto', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);

    const dsName = uniqueName('sidebar-create-ds');
    const dsRes = await createSalesDuckDbDataSource(api, dsName, uniqueName('sidebarcreatefolder').toLowerCase());
    expect(dsRes.status(), await dsRes.text()).toBe(201);
    const dsId = (await dsRes.json()).data_source_id;
    track('datasource', dsId);

    const dashRes = await api.post('/dashboard', {
        config: { title: uniqueName('sidebar-create-dash'), visible: 'private', panel: [], ds: { _id: dsId }, styles: {}, tag: [] },
    });
    expect(dashRes.status(), await dashRes.text()).toBe(201);
    const dashboardId = (await dashRes.json()).dashboard._id;
    track('dashboard', dashboardId);

    await page.goto(`/#/dashboard/${dashboardId}`);
    await expect(page.locator('#myDashboard')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('gridster-item')).toHaveCount(0, { timeout: 10_000 });

    // --- Nuevo panel (blanco): se comprueba la creacion y se borra enseguida -- un
    // panel blanco sin consulta configurada bloquearia el guardado del resto
    // (dashboard.page.ts:saveDashboard() rechaza guardar con "edaPanels" vacios). ---
    await openDashboardSidebar(page);
    await page.locator('.sidebarLabels', { hasText: esOrCa('Nuevo Panel') }).click();
    await expect(page.locator('gridster-item'), 'deberia añadirse un gridster-item tras "Nuevo panel"').toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('.edit-blink').last(), 'un panel blanco recien creado deberia mostrar el icono de edicion').toBeVisible({ timeout: 10_000 });

    // El titulo por defecto del panel blanco esta localizado (no es un texto que el
    // test controle, a diferencia de los titulos explicitos que se le dan a los
    // paneles de grafico en el resto de la suite) -- se abre su menu "..." sin
    // pasar por openPanelMenu() (que busca por texto EXACTO de titulo).
    const blankPanel = page.locator('gridster-item').first();
    await page.waitForTimeout(1_000);
    await blankPanel.locator('i.pi-ellipsis-v').first().evaluate((el: HTMLElement) => el.click());
    await expect(page.locator('.p-dialog'), 'no se abre el menu del panel blanco').toHaveCount(1, { timeout: 10_000 });
    await page.getByText(esOrCa('Eliminar panel'), { exact: true }).evaluate((el: HTMLElement) => el.click());
    await expect(page.locator('gridster-item'), 'el panel blanco deberia desaparecer tras eliminarlo').toHaveCount(0, { timeout: 10_000 });

    // --- Nuevo texto ---
    await openDashboardSidebar(page);
    await page.locator('.sidebarLabels', { hasText: esOrCa('Nuevo texto') }).click();
    await expect(page.locator('gridster-item'), 'deberia añadirse un gridster-item tras "Nuevo texto"').toHaveCount(1, { timeout: 10_000 });

    // --- Nuevo navegador (tabs) ---
    await openDashboardSidebar(page);
    await page.locator('.sidebarLabels', { hasText: esOrCa('Nuevo navegador') }).click();
    await expect(page.locator('gridster-item'), 'deberia añadirse un gridster-item tras "Nuevo navegador"').toHaveCount(2, { timeout: 10_000 });

    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    const panels: any[] = full.dashboard?.config?.panel ?? [];
    expect(panels, 'deberian haberse guardado los 2 elementos restantes (texto + tabs)').toHaveLength(2);

    const TITLE = 1, TABS = 2;
    expect(panels.filter(p => p.type === TITLE), 'deberia haber exactamente 1 panel de tipo TITLE').toHaveLength(1);
    expect(panels.filter(p => p.type === TABS), 'deberia haber exactamente 1 panel de tipo TABS').toHaveLength(1);
});
