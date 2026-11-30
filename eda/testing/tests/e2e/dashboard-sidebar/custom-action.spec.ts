import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, openMoreOptionsInSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Acción personalizada" (menu lateral del dashboard,
 * dashboard-custom-action.dialog.ts, activo bajo el flag SHOW_CUSTOM_ACTION) añade
 * y persiste de verdad una URL personalizada en `dashboard.config.urls`, no solo que
 * el dialogo acepta los datos. saveCustomAction() (dashboard-sidebar.component.ts)
 * sobreescribe el array `urls` entero con lo que trae el dialogo al confirmar.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Acción personalizada" añade y persiste una URL personalizada', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (custom-action test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-custom-action');
    const urlName = uniqueName('accion-personalizada');
    const urlValue = 'https://example.com/webhook';
    const urlDescription = 'Descripcion de prueba Playwright';

    await openMoreOptionsInSidebar(page);
    const customActionButton = page.locator('.sidebarLabels', { hasText: esOrCa('Acción personalizada') });
    await expect(customActionButton, 'no aparece la opcion "Acción personalizada" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await customActionButton.click();

    const dialog = page.locator('.p-dialog').last();
    await expect(dialog, 'no se abre el dialogo de accion personalizada').toBeVisible({ timeout: 10_000 });

    await dialog.locator('input.custom-action-input').nth(0).fill(urlValue);
    await dialog.locator('input.custom-action-input').nth(1).fill(urlName);
    await dialog.locator('input.custom-action-input').nth(2).fill(urlDescription);
    await dialog.locator('button.custom-action-add-btn').click();
    await expect(dialog.getByText(urlName, { exact: true }), 'la URL añadida no aparece en la tabla del dialogo').toBeVisible({ timeout: 10_000 });

    await dialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de accion personalizada no se cierra tras confirmar').toHaveCount(0, { timeout: 10_000 });

    // Abrir el dialogo de accion personalizada cierra el popover del menu lateral
    // de por medio (igual que otros dialogos de esta suite) -- hay que reabrirlo.
    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    const urls: any[] = full.dashboard?.config?.urls ?? [];
    const savedUrl = urls.find((u: any) => u.name === urlName);
    expect(savedUrl, 'la URL personalizada deberia quedar guardada en config.urls').toBeTruthy();
    expect(savedUrl?.url).toBe(urlValue);
    expect(savedUrl?.description).toBe(urlDescription);
});
