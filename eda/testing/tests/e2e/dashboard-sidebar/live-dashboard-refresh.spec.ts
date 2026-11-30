import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Live Dashboard" (menu lateral del dashboard, dashboard-sidebar.
 * component.ts:onRefreshTimeInput()) persiste de verdad los segundos de
 * auto-refresco elegidos en `dashboard.config.refreshTime`, no solo que el campo
 * numerico aparece al pulsar la opcion. dashboard.page.ts:saveDashboard() recorta
 * cualquier valor entre 1 y 5 a un minimo de 5 -- se usa un valor claramente por
 * encima de ese limite (30) para no depender de ese recorte en la aserción.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Live Dashboard" persiste los segundos de auto-refresco elegidos', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (live-dashboard test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-live-dashboard');

    await openDashboardSidebar(page);
    const liveButton = page.locator('.sidebarLabels', { hasText: esOrCa('Live Dashboard') });
    await expect(liveButton, 'no aparece la opcion "Live Dashboard" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await liveButton.click();

    const secondsInput = page.locator('input[type="number"]');
    await expect(secondsInput, 'no aparece el campo de segundos tras pulsar "Live Dashboard"').toBeVisible({ timeout: 10_000 });
    await secondsInput.fill('30');
    await secondsInput.dispatchEvent('input');

    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    // onRefreshTimeInput() asigna (event.target as any).value directamente, sin
    // convertir a numero -- un <input type="number"> siempre entrega un string via
    // .value, asi que lo persistido es el string "30", no el numero 30.
    expect(full.dashboard?.config?.refreshTime, 'el tiempo de auto-refresco deberia persistir a 30').toBe('30');

    // --- Al recargar, reabriendo "Live Dashboard" el campo deberia reflejar el valor guardado ---
    await page.reload();
    await expect(page.locator('#myDashboard')).toBeVisible({ timeout: 15_000 });
    await openDashboardSidebar(page);
    await page.locator('.sidebarLabels', { hasText: esOrCa('Live Dashboard') }).click();
    await expect(page.locator('input[type="number"]'), 'tras recargar, el campo de segundos deberia reflejar el valor guardado').toHaveValue('30', { timeout: 10_000 });
});
