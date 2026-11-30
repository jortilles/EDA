import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openMoreOptionsInSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Desactivar/Activar animaciones" (menu lateral del dashboard,
 * dashboard-sidebar.component.ts:panelAnimationsButton()) persiste de verdad el
 * flag `chartAnimation` dentro de la configuracion GUARDADA de cada panel, no solo
 * en el dashboard. charts-config-utils.ts:readCustomFields() (usado para la familia
 * bar/line/area/radar/doughnut/polarArea, que incluye "Gráfico de Barras") tiene un
 * comentario explicito advirtiendo que SIN esto, cualquier re-consulta del panel
 * (cambio de filtro, refresco, recarga) devolvia `chartAnimation` a su valor por
 * defecto, deshaciendo silenciosamente tanto el checkbox del dialogo del panel como
 * este toggle a nivel de dashboard -- por eso la comprobacion relevante es el valor
 * que queda en `panel.content.query.output.config.chartAnimation` tras GUARDAR, no
 * solo que el boton cambia de icono/etiqueta.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Desactivar animaciones" persiste chartAnimation=false en la configuracion guardada del panel', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (animations test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-animations');

    const before = await (await api.get(`/dashboard/${dashboardId}`)).json();
    const panelBefore = before.dashboard?.config?.panel?.find((p: any) => p.title === panelTitle);
    expect(panelBefore?.content?.query?.output?.config?.chartAnimation, 'el panel recien creado deberia arrancar con animaciones activadas').not.toBe(false);

    // --- Desactivar desde el menu lateral del dashboard ---
    await openMoreOptionsInSidebar(page);
    const disableButton = page.locator('.sidebarLabels', { hasText: esOrCa('Desactivar animaciones') });
    await expect(disableButton, 'no aparece la opcion "Desactivar animaciones" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await disableButton.click();

    await openMoreOptionsInSidebar(page);
    await expect(page.locator('.sidebarLabels', { hasText: esOrCa('Activar animaciones') }), 'la etiqueta deberia pasar a "Activar animaciones"').toBeVisible({ timeout: 10_000 });
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const afterDisable = await (await api.get(`/dashboard/${dashboardId}`)).json();
    expect(afterDisable.dashboard?.config?.panelAnimationsEnabled, 'panelAnimationsEnabled deberia quedar a false a nivel de dashboard').toBe(false);
    const panelAfterDisable = afterDisable.dashboard?.config?.panel?.find((p: any) => p.title === panelTitle);
    expect(panelAfterDisable?.content?.query?.output?.config?.chartAnimation, 'el panel deberia tener chartAnimation=false tras desactivar y guardar').toBe(false);

    // --- Reactivar: cierra el ciclo ---
    await openMoreOptionsInSidebar(page);
    await page.locator('.sidebarLabels', { hasText: esOrCa('Activar animaciones') }).click();
    await openMoreOptionsInSidebar(page);
    await expect(page.locator('.sidebarLabels', { hasText: esOrCa('Desactivar animaciones') }), 'la etiqueta deberia volver a "Desactivar animaciones"').toBeVisible({ timeout: 10_000 });
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error')).toBeVisible({ timeout: 60_000 });

    const afterEnable = await (await api.get(`/dashboard/${dashboardId}`)).json();
    expect(afterEnable.dashboard?.config?.panelAnimationsEnabled, 'panelAnimationsEnabled deberia volver a true').toBe(true);
    const panelAfterEnable = afterEnable.dashboard?.config?.panel?.find((p: any) => p.title === panelTitle);
    expect(panelAfterEnable?.content?.query?.output?.config?.chartAnimation, 'el panel deberia volver a chartAnimation=true tras reactivar y guardar').toBe(true);
});
