import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openMoreOptionsInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Click en filtros habilitado/deshabilitado" (menu lateral del
 * dashboard, dashboard-sidebar.component.ts:toggleClickFilters()) controla de
 * verdad si hacer click en un panel crea un filtro, no solo que el boton cambia de
 * texto. dashboard.page.ts:onPanelAction() solo entra en la rama que crea el filtro
 * (y lanza el toast "procesamos la selección") cuando
 * `dashboard.config.clickFiltersEnabled && panel.clickFiltersEnabled` es true -- se
 * hace click DIRECTAMENTE sobre una barra del grafico (clase `.eda-bar-series-0`,
 * ver eda-bar.component.ts) con el flag activado y comprobamos que aparece el toast;
 * se desactiva el flag, se hace el MISMO click, y se comprueba que esta vez NO
 * aparece (sin filtro creado).
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Click en filtros deshabilitado" impide de verdad crear un filtro al clicar el grafico', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(90_000);
    const panelTitle = 'Gráfico de Barras (click-filters test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-click-filters');

    const bar = page.locator('.eda-bar-series-0').first();
    await expect(bar, 'no se encuentra ninguna barra del grafico para clicar').toBeVisible({ timeout: 15_000 });
    // Se comprueba por clase de severidad ("success", ver alertService.addSuccess()),
    // no por texto -- el texto real del toast ("...procesamos la selección.", con
    // punto final) no coincide con el texto recortado que esOrCa() buscaba en el
    // catalogo, asi que nunca encontraba la traduccion catalana real.
    const filterToast = page.locator('.p-toast-message-success');

    // --- Con "Click en filtros" habilitado (comportamiento por defecto): clicar SI crea un filtro ---
    await bar.click({ force: true });
    await expect(filterToast, 'con el click en filtros habilitado, clicar la barra deberia lanzar el toast de filtro aplicado').toBeVisible({ timeout: 10_000 });
    await expect(filterToast).toHaveCount(0, { timeout: 10_000 });

    // --- Limpia el filtro creado: si no, el grafico queda reducido a un unico valor
    // ya filtrado y el ultimo click del test (mas abajo) cae en la rama de "ya existe
    // un filtro para esta columna" (handleExistingFilter) en vez de crear uno nuevo,
    // lo que no prueba lo mismo que el primer click. ---
    const clearFiltersButton = page.locator('button:has(i.pi-times-circle)').first();
    await clearFiltersButton.click();
    await expect(clearFiltersButton, 'tras limpiar, el boton de limpiar deberia deshabilitarse (sin filtros que limpiar)').toBeDisabled({ timeout: 10_000 });
    // reloadOnGlobalFilter() (dashboard.page.ts) hace polling cada 100ms hasta que
    // globalFilter.loading===false y entonces recarga los paneles -- un ciclo
    // asincrono que puede seguir en marcha tras limpiar. Se deja asentar antes de
    // seguir, para que el ultimo click del test no caiga en mitad de esa recarga.
    await page.waitForTimeout(1_500);

    // --- Deshabilitar desde el menu lateral ---
    await openMoreOptionsInSidebar(page);
    const disableButton = page.locator('.sidebarLabels', { hasText: esOrCa('Click en filtros habilitado') });
    await expect(disableButton, 'no aparece la opcion "Click en filtros habilitado" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await disableButton.click();

    await openMoreOptionsInSidebar(page);
    await expect(page.locator('.sidebarLabels', { hasText: esOrCa('Click en filtros deshabilitado') }), 'la etiqueta deberia pasar a "deshabilitado"').toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    // HALLAZGO: Escape cierra el popover de forma inconsistente (confirmado en
    // lock-all-panels.spec.ts) -- mientras quede abierto, su ".overlay-backdrop" de
    // pantalla completa intercepta el click sobre la barra incluso con force:true
    // (force salta las comprobaciones de Playwright, no el hit-testing real del
    // navegador). Se espera a que el backdrop desaparezca de verdad.
    await page.locator('.overlay-backdrop').waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {});

    // --- El MISMO click ya no deberia hacer nada ---
    await bar.click({ force: true });
    await page.waitForTimeout(1_500);
    await expect(filterToast, 'con el click en filtros deshabilitado, clicar la barra NO deberia crear ningun filtro').toHaveCount(0);

    // --- Reactivar: cierra el ciclo ---
    await openMoreOptionsInSidebar(page);
    await page.locator('.sidebarLabels', { hasText: esOrCa('Click en filtros deshabilitado') }).click();
    await openMoreOptionsInSidebar(page);
    await expect(page.locator('.sidebarLabels', { hasText: esOrCa('Click en filtros habilitado') }), 'la etiqueta deberia volver a "habilitado"').toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await page.locator('.overlay-backdrop').waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {});

    await bar.click({ force: true });
    await expect(filterToast, 'tras reactivar, clicar la barra deberia volver a crear un filtro').toBeVisible({ timeout: 10_000 });
});
