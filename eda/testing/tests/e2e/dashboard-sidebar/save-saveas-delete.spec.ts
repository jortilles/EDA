import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica el ciclo de vida completo del informe desde el menu lateral: "Guardar
 * como..." (dashboard-save-as.dialog.ts) crea de verdad un informe NUEVO e
 * independiente con el mismo panel, navegando a el -- y "Eliminar informe"
 * (dashboard-sidebar.component.ts:removeDashboard(), via SweetAlert2) borra de
 * verdad el informe original, no solo que el dialogo de confirmacion aparece.
 * "Guardar" simple no se repite aqui a proposito: ya se ejercita de principio a fin
 * en practicamente todos los demas tests de esta carpeta (clickSaveInSidebar()).
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Guardar como..." crea un informe independiente, "Eliminar informe" borra de verdad el original', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(90_000);
    const panelTitle = 'Gráfico de Barras (save-as/delete test)';
    const originalDashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-lifecycle');
    const copyName = uniqueName('informe-copia');

    // --- "Guardar como..." ---
    await openDashboardSidebar(page);
    const saveAsButton = page.locator('.sidebarLabels', { hasText: esOrCa('Guardar como') });
    await expect(saveAsButton, 'no aparece la opcion "Guardar como" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await saveAsButton.click();

    const dialog = page.locator('.p-dialog').last();
    await expect(dialog, 'no se abre el dialogo "Guardar como..."').toBeVisible({ timeout: 10_000 });
    await dialog.locator('#float-dash').fill(copyName);
    await dialog.locator('button.confirm-button').click();

    // saveDashboardAs() navega al nuevo informe y hace window.location.reload().
    // HALLAZGO: esperar solo el patron "/#/dashboard/" resuelve de inmediato, ya
    // que la URL ACTUAL (la del informe original, de donde partimos) ya lo cumple
    // -- hay que esperar explicitamente a que el id deje de ser el original.
    await page.waitForURL((url) => url.href.includes('/#/dashboard/') && !url.href.includes(originalDashboardId), { timeout: 20_000 });
    await expect(page.locator('#myDashboard')).toBeVisible({ timeout: 20_000 });
    const newDashboardUrl = page.url();
    const newDashboardId = newDashboardUrl.match(/#\/dashboard\/([^/?#]+)/)?.[1];
    expect(newDashboardId, 'no se pudo extraer el id del nuevo informe de la URL').toBeTruthy();
    expect(newDashboardId, 'el informe copia deberia tener un id distinto al original').not.toBe(originalDashboardId);
    track('dashboard', newDashboardId);

    const copyFull = await (await api.get(`/dashboard/${newDashboardId}`)).json();
    expect(copyFull.dashboard?.config?.title, 'el informe copia deberia llevar el nuevo nombre').toBe(copyName);
    const copyPanel = copyFull.dashboard?.config?.panel?.find((p: any) => p.title === panelTitle);
    expect(copyPanel, 'el informe copia deberia conservar el panel original').toBeTruthy();

    const originalStillThere = await (await api.get(`/dashboard/${originalDashboardId}`)).json();
    expect(originalStillThere.dashboard?._id, 'el informe original NO deberia desaparecer solo por hacer "Guardar como"').toBeTruthy();

    // --- "Eliminar informe": sobre el ORIGINAL (seguimos en el informe copia, se
    // navega de vuelta explicitamente para no depender de en cual de los dos
    // estemos por casualidad tras el paso anterior) ---
    await page.goto(`/#/dashboard/${originalDashboardId}`);
    await expect(page.locator('#myDashboard')).toBeVisible({ timeout: 15_000 });

    await openDashboardSidebar(page);
    const deleteButton = page.locator('.sidebarLabels', { hasText: esOrCa('Eliminar informe') });
    await expect(deleteButton, 'no aparece la opcion "Eliminar informe" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await deleteButton.click();

    const confirmDialog = page.locator('.swal2-popup');
    await expect(confirmDialog, 'no aparece el dialogo de confirmacion de borrado').toBeVisible({ timeout: 10_000 });
    await confirmDialog.locator('.swal2-confirm').click();

    await page.waitForURL(/#\/home/, { timeout: 20_000 });

    // dashboard.controller.ts:getDashboard() responde 500 ("Dashboard not found with
    // this id") para un id inexistente, no 404 -- se comprueba el codigo real de la API.
    const deletedRes = await api.get(`/dashboard/${originalDashboardId}`);
    expect(deletedRes.status(), 'el informe original deberia dejar de existir tras eliminarlo').toBe(500);
});
