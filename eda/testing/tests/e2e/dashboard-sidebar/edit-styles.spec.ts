import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, openMoreOptionsInSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Editar estilos" (menu lateral del dashboard,
 * dashboard-edit-style.dialog.ts) aplica de verdad el color de fondo elegido al
 * DOM del informe (no solo al dialogo), y que se persiste via API tras guardar.
 * assignStyles() (dashboard.page.ts) liga `dashboard.config.styles.backgroundColor`
 * al [ngStyle] del div directamente dentro de "#myDashboard" (el mismo elemento que
 * lee _readDashboardBackground() para la exportacion a PDF/imagen) -- se comprueba
 * el `background-color` COMPUTADO de ese div, igual que panel-style.spec.ts hace
 * para el color de un panel individual.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Editar estilos" cambia de verdad el color de fondo del informe', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (dashboard-styles test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-styles');

    const backgroundDiv = page.locator('#myDashboard > div').first();
    const bgBefore = await backgroundDiv.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bgBefore, 'el fondo ya tenia el color objetivo antes de aplicarlo').not.toBe('rgb(255, 128, 0)');

    await openMoreOptionsInSidebar(page);
    const stylesButton = page.locator('.sidebarLabels', { hasText: esOrCa('Editar estilos') });
    await expect(stylesButton, 'no aparece la opcion "Editar estilos" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await stylesButton.click();

    const dialog = page.locator('.p-dialog').last();
    await expect(dialog, 'no se abre el dialogo "Editar estilos"').toBeVisible({ timeout: 10_000 });

    // #FF8000 -> rgb(255, 128, 0): mismo razonamiento que panel-style.spec.ts -- el
    // navegador normaliza cualquier hex a rgb al leer el computed style.
    await dialog.locator('input.eda-color-pick').first().fill('#FF8000');
    await dialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo "Editar estilos" no se cierra tras aplicar').toHaveCount(0, { timeout: 10_000 });

    // --- Efecto real en el DOM, no solo que el dialogo se cerro sin error ---
    await expect(async () => {
        const bg = await backgroundDiv.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(bg, 'el color de fondo del informe no refleja el elegido').toBe('rgb(255, 128, 0)');
    }).toPass({ timeout: 10_000 });

    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    expect(full.dashboard?.config?.styles?.backgroundColor, 'el color de fondo deberia persistir en config.styles.backgroundColor').toBe('#FF8000');
});
