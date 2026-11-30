import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa, esOrCaExact } from '../../../utils/locale-catalog';
import { openDashboardSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Nuevo filtro" (menu lateral del dashboard, global-filter-dialog.
 * component.ts via GlobalFilterComponent.onShowGlobalFilter()) crea de verdad un
 * filtro global persistido con la columna y el valor elegidos, no solo que el
 * dialogo se abre y cierra sin error. dashboard.page.ts:cleanFiltersData() es lo
 * que normaliza cada `globalFilter` antes de guardarlo -- se comprueba el array
 * `dashboard.config.filters` resultante via API.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Nuevo filtro" crea y persiste un filtro global con la columna y el valor elegidos', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (new-filter test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-new-filter');

    await openDashboardSidebar(page);
    const newFilterButton = page.locator('.sidebarLabels', { hasText: esOrCa('Nuevo filtro') });
    await expect(newFilterButton, 'no aparece la opcion "Nuevo filtro" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await newFilterButton.click();

    const dialog = page.locator('.p-dialog').last();
    await expect(dialog, 'no se abre el dialogo de nuevo filtro').toBeVisible({ timeout: 10_000 });

    // HALLAZGO: el dialogo tiene 3 <p-dropdown> en total, no 2 -- el primero es
    // "Visibilidad del filtro" (seccion "Opciones del filtro"), ANTES de la tabla
    // y la columna (seccion "Filtrado por"). nth(0) es visibilidad, nth(1) tabla,
    // nth(2) columna.
    //
    // Solo hay una tabla en la datasource de pruebas (ver duckdb-fixture.ts): se abre
    // el desplegable de entidades y se elige la primera (unica) opcion.
    await dialog.locator('p-dropdown').nth(1).click();
    await page.locator('.p-dropdown-items li').first().click();

    // Columna: "categoria" (texto, con lista de valores reales: Mobiliario/Electronica/Iluminacion)
    await dialog.locator('p-dropdown').nth(2).click();
    await page.getByRole('option', { name: esOrCaExact('categoria') }).click();

    // HALLAZGO: el selector de valores (<p-multiselect id="selectFilterValue">) solo
    // se renderiza bajo "@if(globalFilter.isAutocompleted === false)" -- igualdad
    // ESTRICTA. Un filtro nuevo nunca inicializa esa propiedad a `false` explicito
    // para una columna de texto (onChangeSelectedColumn() solo lo hace para 'date'),
    // se queda `undefined`, y el multiselect no aparece en absoluto (el dialogo se ve
    // "vacio" bajo "Filtrat per"). Clicar el switch "Filtre autocomplete?" dos veces
    // (autocompleteFilterCheck() alterna isAutocompleted y lo escribe tambien en
    // globalFilter) lo deja en `false` de verdad, no solo "falsy".
    // Un pequeño respiro entre los dos clicks: el switch tiene su propia transicion
    // CSS (`transition-colors`) y, bajo carga, un segundo click demasiado pegado al
    // primero puede no registrarse -- visto intermitente sin esta espera.
    const autocompleteSwitch = dialog.locator('button[role="switch"]').nth(1);
    await autocompleteSwitch.click();
    await page.waitForTimeout(300);
    await autocompleteSwitch.click();
    await page.waitForTimeout(300);
    // Autocorrector: si por el motivo que sea (click perdido, transicion) no quedo
    // en "false", se corrige en vez de asumir que los dos clicks siempre bastan.
    if (await autocompleteSwitch.getAttribute('aria-checked') !== 'false') {
        await autocompleteSwitch.click();
        await page.waitForTimeout(300);
    }

    // "#selectFilterValue" por si solo da un strict-mode violation: tanto el
    // <p-multiselect id="selectFilterValue"> como su <div> interno (PrimeNG) llevan
    // ese mismo id (mismo hallazgo que import-panel.spec.ts con "#dashboard").
    const valuesSelect = dialog.locator('p-multiselect#selectFilterValue');
    await expect(valuesSelect, 'no aparece el selector de valores para la columna "categoria"').toBeVisible({ timeout: 10_000 });
    await valuesSelect.click();
    // Los valores reales de la columna se cargan de forma asincrona tras abrir el
    // desplegable (visto en la captura: ng-reflect-loading="true" justo despues de
    // clicar) -- esperar a que aparezca al menos una opcion antes de buscar la
    // concreta evita una carrera con esa carga.
    await page.getByRole('option').first().waitFor({ state: 'visible', timeout: 15_000 });
    await page.getByRole('option', { name: esOrCaExact('Mobiliario') }).click();
    await page.keyboard.press('Escape'); // cierra el overlay del multiselect, no el dialogo

    await dialog.locator('button.confirm-button').click();
    await expect(page.locator('.p-dialog'), 'el dialogo de nuevo filtro no se cierra tras confirmar').toHaveCount(0, { timeout: 10_000 });

    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    const filters: any[] = full.dashboard?.config?.filters ?? [];
    expect(filters, 'deberia haberse guardado exactamente 1 filtro global').toHaveLength(1);
    expect(filters[0]?.selectedColumn?.column_name, 'el filtro deberia estar sobre la columna "categoria"').toBe('categoria');
    expect(JSON.stringify(filters[0]?.selectedItems ?? []).toLowerCase(), 'el filtro deberia tener seleccionado el valor "Mobiliario"').toContain('mobiliario');
});
