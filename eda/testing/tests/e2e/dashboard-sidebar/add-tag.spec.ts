import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, openMoreOptionsInSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Añadir etiqueta" (menu lateral del dashboard, dashboard-tag.modal.ts)
 * crea y asigna de verdad una etiqueta nueva al informe, persistida via API tras
 * guardar -- no solo que el dialogo acepta el texto sin error. setNewTag() crea la
 * etiqueta Y la auto-selecciona; onApply() normaliza selectedTags (objetos
 * {label,value} -> string) antes de emitirla a closeTagModal(), que la deja en
 * `dashboard.config.tag` -- se comprueba ese valor final via API.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Añadir etiqueta" crea y persiste una etiqueta nueva en el informe', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (tag test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-tag');
    const tagName = uniqueName('etiqueta').replace(/_/g, '-');

    await openMoreOptionsInSidebar(page);
    const tagButton = page.locator('.sidebarLabels', { hasText: esOrCa('Añadir etiqueta') });
    await expect(tagButton, 'no aparece la opcion "Añadir etiqueta" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await tagButton.click();

    const dialog = page.locator('.p-dialog').last();
    await expect(dialog, 'no se abre el dialogo de etiquetas').toBeVisible({ timeout: 10_000 });

    await dialog.locator('#floating_tag2').fill(tagName);
    await dialog.locator('button.tag-confirm-btn').click();
    // setNewTag() (dashboard-tag.modal.ts) confirma con alertService.addSuccess(), un
    // toast renderizado FUERA del dialogo (no dialog.getByText()) -- se comprueba por
    // clase de severidad, no por texto exacto (ver hallazgo en click-filters.spec.ts).
    await expect(page.locator('.p-toast-message-success'), 'no aparece la confirmacion de etiqueta creada').toBeVisible({ timeout: 10_000 });

    await dialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de etiquetas no se cierra tras confirmar').toHaveCount(0, { timeout: 10_000 });

    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    const savedTags: string[] = full.dashboard?.config?.tag ?? [];
    expect(savedTags, `la etiqueta "${tagName}" deberia quedar asignada al informe`).toContain(tagName);
});
