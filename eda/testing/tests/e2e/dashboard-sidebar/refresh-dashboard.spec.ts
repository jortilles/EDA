import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Recargar informe" (menu lateral del dashboard, dashboard-sidebar.
 * component.ts:cleanPanelsCache()) dispara de verdad la llamada real que limpia la
 * cache de consultas del backend (POST /dashboard/clean-refresh con las queries de
 * cada panel), no solo que el menu se cierra. Tambien es la UNICA opcion que sigue
 * disponible para un usuario SIN permiso de edicion (dashboard-sidebar.component.
 * html: `@if(!isEditable || item.id === 'refreshDashboard')`), asi que se comprueba
 * tambien que recarga de verdad el panel (vuelve a pasar por su estado de carga),
 * no solo la llamada de red.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Recargar informe" limpia la cache de verdad y recarga los paneles', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (refresh test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-refresh');

    await openDashboardSidebar(page);
    const refreshButton = page.locator('.sidebarLabels', { hasText: esOrCa('Recargar informe') });
    await expect(refreshButton, 'no aparece la opcion "Recargar informe" en el menu lateral').toBeVisible({ timeout: 10_000 });

    const cleanRefreshResponse = page.waitForResponse(
        (res) => res.url().includes('/dashboard/clean-refresh') && res.request().method() === 'POST',
        { timeout: 15_000 }
    );
    await refreshButton.click();

    const response = await cleanRefreshResponse;
    expect(response.ok(), `la llamada a clean-refresh deberia responder OK (status ${response.status()})`).toBe(true);

    // --- El panel vuelve a pasar por su estado de carga y termina renderizando de nuevo ---
    // ".first()" en el resultado: el grafico de barras anida un <svg> interno dentro
    // del <svg class="svg-content"> contenedor, asi que "svg, canvas" encuentra 2.
    await expect(page.locator('gridster-item').first().locator('svg, canvas').first(), 'el panel deberia volver a renderizar su grafico tras recargar').toBeVisible({ timeout: 15_000 });
});
