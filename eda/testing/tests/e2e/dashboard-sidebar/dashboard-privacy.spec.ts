import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa, esOrCaExact } from '../../../utils/locale-catalog';
import { openMoreOptionsInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Privacidad informe" (menu lateral del dashboard, dashboard-visible.
 * modal.ts) persiste de verdad el valor de visibilidad elegido (y, para "Grupo", el
 * grupo elegido), no solo que el dialogo se abre y cierra sin error. A diferencia de
 * dashboard-sidebar.component.ts:saveVisibleModal(), que guarda el dashboard EN SI
 * (this.dashboard.saveDashboard()), este test comprueba el resultado via API tras
 * cada cambio: Privado (por defecto) -> Publico ('open') -> Grupo (con un grupo real
 * creado para el test) -> de vuelta a Privado.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Privacidad informe" persiste de verdad la visibilidad elegida (Publico / Grupo / Privado)', async ({ page, api, uniqueName, track }) => {
    // 3 ciclos completos de abrir dialogo + API round-trip (incluyendo "Grupo", que
    // ademas crea un grupo real y espera su propagacion) acumulan mas de 60s bajo carga.
    test.setTimeout(90_000);
    const panelTitle = 'Gráfico de Barras (privacy test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-privacy');

    const groupName = uniqueName('privacy-test-group');
    const groupRes = await api.post('/admin/groups', { name: groupName, role: { value: 'EDA_USER_ROLE' }, users: [] });
    expect(groupRes.status(), await groupRes.text()).toBe(201);
    const createdGroup = await groupRes.json();
    const groupId = createdGroup.group?._id ?? createdGroup._id;
    expect(groupId, 'no se pudo obtener el id del grupo creado').toBeTruthy();
    track('group', groupId);

    async function openPrivacyDialog() {
        await openMoreOptionsInSidebar(page);
        const button = page.locator('.sidebarLabels', { hasText: esOrCa('Privacidad informe') });
        await expect(button, 'no aparece la opcion "Privacidad informe" en el menu lateral').toBeVisible({ timeout: 10_000 });
        await button.click();
        const dialog = page.locator('.p-dialog').last();
        await expect(dialog, 'no se abre el dialogo de privacidad').toBeVisible({ timeout: 10_000 });
        return dialog;
    }

    // --- Por defecto, 'private' (ver setupSingleBarPanelDashboard) ---
    const before = await (await api.get(`/dashboard/${dashboardId}`)).json();
    expect(before.dashboard?.config?.visible, 'el informe deberia crearse como "private"').toBe('private');

    // --- Cambiar a "Publico" ---
    let dialog = await openPrivacyDialog();
    await dialog.getByText(esOrCaExact('Publico')).click();
    await dialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de privacidad no se cierra tras confirmar').toHaveCount(0, { timeout: 10_000 });

    await expect(async () => {
        const afterOpen = await (await api.get(`/dashboard/${dashboardId}`)).json();
        expect(afterOpen.dashboard?.config?.visible, 'tras elegir "Publico" deberia quedar como "open"').toBe('open');
    }).toPass({ timeout: 10_000 });

    // --- Cambiar a "Grupo", seleccionando el grupo creado para este test ---
    dialog = await openPrivacyDialog();
    await dialog.getByText(esOrCaExact('Grupo')).click();
    await dialog.locator('p-multiselect').click();
    await page.getByRole('option', { name: new RegExp(groupName) }).click();
    await page.keyboard.press('Escape'); // cierra el overlay del multiselect, no el dialogo
    await dialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de privacidad no se cierra tras confirmar "Grupo"').toHaveCount(0, { timeout: 10_000 });

    await expect(async () => {
        const afterGroup = await (await api.get(`/dashboard/${dashboardId}`)).json();
        expect(afterGroup.dashboard?.config?.visible, 'tras elegir "Grupo" deberia quedar como "group"').toBe('group');
        expect(afterGroup.dashboard?.group ?? [], 'el grupo elegido deberia quedar asociado al informe').toContain(groupId);
    }).toPass({ timeout: 10_000 });

    // --- Volver a "Privado": cierra el ciclo ---
    dialog = await openPrivacyDialog();
    await dialog.getByText(esOrCaExact('Privado')).click();
    await dialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de privacidad no se cierra tras confirmar "Privado"').toHaveCount(0, { timeout: 10_000 });

    await expect(async () => {
        const afterPrivate = await (await api.get(`/dashboard/${dashboardId}`)).json();
        expect(afterPrivate.dashboard?.config?.visible, 'tras volver a "Privado" deberia quedar como "private"').toBe('private');
    }).toPass({ timeout: 10_000 });
});
