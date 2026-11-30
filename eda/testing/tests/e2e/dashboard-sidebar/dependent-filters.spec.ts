import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa, esOrCaExact } from '../../../utils/locale-catalog';
import { openDashboardSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Filtros dependientes" (menu lateral del dashboard,
 * dependent-filters.component.ts) exige de verdad al menos un filtro global antes
 * de abrirse (dashboard-sidebar.component.ts:dependentFilters(), avisa con un toast
 * de advertencia y NO abre el dialogo sin filtros), y que una vez hay filtros, el
 * dialogo refleja el recuento real y su confirmacion persiste `orderDependentFilters`
 * via API -- no solo que el dialogo se abre y cierra sin error.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Filtros dependientes" exige filtros existentes y persiste su orden', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (dependent-filters test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-dependent-filters');

    // --- Sin filtros globales: debe avisar y NO abrir el dialogo ---
    await openDashboardSidebar(page);
    const dependentButton = page.locator('.sidebarLabels', { hasText: esOrCa('Filtros dependientes') });
    await expect(dependentButton, 'no aparece la opcion "Filtros dependientes" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await dependentButton.click();
    // Se comprueba por clase de severidad ("warn", ver alertService.addWarning()),
    // no por texto -- el texto real es una frase larga y esOrCa() busca esa frase
    // EXACTA en el catalogo de traduccion; un fragmento recortado de ella no
    // encuentra entrada en el catalogo y se queda solo con el texto en español,
    // que no aparece si la app esta sirviendo catalan.
    await expect(page.locator('.p-toast-message-warn'), 'deberia avisar de que faltan filtros globales').toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.p-dialog'), 'no deberia abrirse ningun dialogo sin filtros globales').toHaveCount(0);

    // --- Se crea un filtro global real (mismo flujo que new-global-filter.spec.ts) ---
    await openDashboardSidebar(page);
    await page.locator('.sidebarLabels', { hasText: esOrCa('Nuevo filtro') }).click();
    const filterDialog = page.locator('.p-dialog').last();
    await expect(filterDialog, 'no se abre el dialogo de nuevo filtro').toBeVisible({ timeout: 10_000 });
    // nth(0) es "Visibilidad del filtro", nth(1) tabla, nth(2) columna (ver
    // hallazgo documentado en new-global-filter.spec.ts).
    await filterDialog.locator('p-dropdown').nth(1).click();
    await page.locator('.p-dropdown-items li').first().click();
    await filterDialog.locator('p-dropdown').nth(2).click();
    await page.getByRole('option', { name: esOrCaExact('categoria') }).click();
    await filterDialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de nuevo filtro no se cierra tras confirmar').toHaveCount(0, { timeout: 10_000 });

    // --- Con 1 filtro global: el dialogo SI abre y refleja el recuento real ---
    await openDashboardSidebar(page);
    await dependentButton.click();
    const dependentDialog = page.locator('.p-dialog').last();
    await expect(dependentDialog, 'el dialogo de filtros dependientes deberia abrirse con filtros existentes').toBeVisible({ timeout: 10_000 });
    await expect(dependentDialog.getByText('1', { exact: true }), 'el dialogo deberia reflejar exactamente 1 filtro global').toBeVisible({ timeout: 10_000 });

    await dependentDialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de filtros dependientes no se cierra tras confirmar').toHaveCount(0, { timeout: 10_000 });

    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    expect(full.dashboard?.config?.orderDependentFilters, 'orderDependentFilters deberia persistir con 1 entrada tras confirmar').toHaveLength(1);
});
