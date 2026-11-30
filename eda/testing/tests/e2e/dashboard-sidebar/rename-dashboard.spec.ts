import { test, expect } from '../../fixtures/e2e-base';
import { openDashboardSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que renombrar el informe desde el icono de lapiz del menu lateral
 * (dashboard-sidebar.component.ts:renameDashboard()/saveDashboardTitle()) aplica de
 * verdad el nuevo titulo en el DOM y lo persiste via API tras guardar -- incluyendo
 * el camino de cancelacion (Escape), que NO deberia dejar ningun rastro del texto
 * descartado.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: renombrar el informe aplica y persiste el nuevo titulo, Escape cancela sin dejar rastro', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (rename test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-rename');
    const originalTitle = (await (await api.get(`/dashboard/${dashboardId}`)).json()).dashboard.config.title;
    const newTitle = uniqueName('informe-renombrado');
    const discardedTitle = 'ESTE TEXTO NO DEBERIA GUARDARSE';

    await openDashboardSidebar(page);
    const titleHeading = page.locator('h4.truncate');
    await expect(titleHeading, 'no se encuentra el titulo del informe en el menu lateral').toHaveText(originalTitle, { timeout: 10_000 });

    // --- Cancelar con Escape: no deberia dejar ningun rastro ---
    await page.locator('button:has(eda-icon[name="pencil"])').click();
    const titleInput = page.locator('input[autofocusOnShow]');
    await expect(titleInput, 'no aparece el input de edicion de titulo').toBeVisible({ timeout: 10_000 });
    await titleInput.fill(discardedTitle);
    await page.keyboard.press('Escape');
    // HALLAZGO: Escape cierra el popover ENTERO de forma inconsistente (confirmado en
    // otros tests de esta suite) -- si esta vez lo cierra del todo, "h4.truncate" no
    // se encuentra en absoluto (no es solo el texto equivocado). Reabrir y reintentar
    // una vez cubre ambos casos sin depender de cual pasó.
    try {
        await expect(titleHeading, 'tras Escape el titulo deberia seguir siendo el original').toHaveText(originalTitle, { timeout: 5_000 });
    } catch {
        await openDashboardSidebar(page);
        await expect(titleHeading, 'tras Escape el titulo deberia seguir siendo el original').toHaveText(originalTitle, { timeout: 10_000 });
    }

    // --- Renombrar de verdad: Enter confirma ---
    // HALLAZGO: justo tras Escape, el boton de lapiz (sibling de h4 dentro del MISMO
    // @if(!editingTitle)) puede quedar "detached" una vez mas al intentar clicarlo de
    // inmediato -- Angular todavia esta asentando el swap input->h4+boton. Se reintenta
    // el click en vez de asumir que el primero siempre llega a tiempo.
    await openDashboardSidebar(page);
    const pencilButton = page.locator('button:has(eda-icon[name="pencil"])');
    // La misma inestabilidad (Angular todavia asentando el swap input<->h4+boton)
    // puede hacer que CUALQUIER paso de este tramo -- clicar el lapiz, encontrar el
    // input, o rellenarlo -- se tope con un elemento a medio reemplazar. Se reintenta
    // el tramo COMPLETO en vez de solo el primer paso.
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            await pencilButton.click({ timeout: 5_000 });
            await expect(titleInput, 'no aparece el input de edicion de titulo (segundo intento)').toBeVisible({ timeout: 5_000 });
            await titleInput.fill(newTitle, { timeout: 5_000 });
            await titleInput.press('Enter');
            break;
        } catch {
            await openDashboardSidebar(page);
        }
    }
    await expect(titleHeading, 'el titulo no refleja el nuevo nombre tras Enter').toHaveText(newTitle, { timeout: 10_000 });

    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    expect(full.dashboard?.config?.title, 'el nuevo titulo deberia persistir via API').toBe(newTitle);
    expect(full.dashboard?.config?.title, 'el texto cancelado con Escape nunca deberia haberse guardado').not.toBe(discardedTitle);
});
