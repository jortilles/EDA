import { test, expect } from '../../fixtures/e2e-base';
import { esOrCa } from '../../../utils/locale-catalog';
import { openDashboardSidebar, openMoreOptionsInSidebar, clickSaveInSidebar } from '../../../utils/dashboard-ui-helpers';
import { setupSingleBarPanelDashboard } from '../../../utils/panel-creation-helpers';

/**
 * Verifica que "Enviar por email" (menu lateral del dashboard, mail-config-modal.
 * base.ts) persiste de verdad la configuracion de envio programado -- frecuencia,
 * destinatario, asunto y mensaje -- en `dashboard.config.sendViaMailConfig`, no solo
 * que el dialogo acepta los datos sin error. disableApply() exige los 4 campos
 * (units, al menos un destinatario, asunto, mensaje) antes de dejar confirmar, asi
 * que se rellenan los 4 -- incluyendo asunto/mensaje, que son editores CodeMirror
 * (eda-code-editor), no un <input>/<textarea> normal.
 *
 * Preparacion y verificacion van en el MISMO test: un unico escenario de principio
 * a fin.
 */
test('Menu lateral del dashboard: "Enviar por email" persiste la configuracion de envio programado', async ({ page, api, uniqueName, track }) => {
    test.setTimeout(60_000);
    const panelTitle = 'Gráfico de Barras (send-email test)';
    const dashboardId = await setupSingleBarPanelDashboard(api, page, uniqueName, track, panelTitle, 'sidebar-send-email');
    const recipientEmail = `${uniqueName('mailtest')}@eda-tests.local`;
    const subjectText = 'Asunto de prueba Playwright';
    const messageText = 'Mensaje de prueba Playwright';

    await openMoreOptionsInSidebar(page);
    const mailButton = page.locator('.sidebarLabels', { hasText: esOrCa('Enviar por email') });
    await expect(mailButton, 'no aparece la opcion "Enviar por email" en el menu lateral').toBeVisible({ timeout: 10_000 });
    await mailButton.click();

    const dialog = page.locator('.p-dialog').last();
    await expect(dialog, 'no se abre el dialogo de envio por email').toBeVisible({ timeout: 10_000 });

    await dialog.getByRole('button', { name: esOrCa('Diario') }).click();
    // No ".first()": p-calendar (hora de envio, visible para "Diario") tambien
    // renderiza un <input type="text"> por debajo -- se localiza el campo de
    // direcciones externas por su placeholder especifico, no por orden. El
    // placeholder catalan es "domini.com" (sin la "o"), no "dominio.com".
    await dialog.getByPlaceholder(/domini(o)?\.com/i).fill(recipientEmail);

    const codeEditors = dialog.locator('eda-code-editor .cm-content');
    await codeEditors.nth(0).click();
    await page.keyboard.type(subjectText);
    await codeEditors.nth(1).click();
    await page.keyboard.type(messageText);

    const confirmButton = dialog.locator('button.confirm-button');
    await expect(confirmButton, 'el boton de confirmar deberia habilitarse con los 4 campos rellenados').toBeEnabled({ timeout: 10_000 });
    await confirmButton.click();
    await expect(page.locator('.p-dialog'), 'el dialogo de email no se cierra tras confirmar').toHaveCount(0, { timeout: 10_000 });

    // saveMailConfig() (dashboard-sidebar.component.ts) cierra el dialogo de email
    // pero NO el popover del menu lateral de por medio -- aun asi, hay que reabrirlo
    // (mismo hallazgo que custom-action.spec.ts).
    await openDashboardSidebar(page);
    await clickSaveInSidebar(page);
    await expect(page.locator('.swal2-popup, .p-toast-message-success, .p-toast-message-error'), 'no aparece ningun toast tras guardar').toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.p-toast-message-error')).toHaveCount(0);

    const full = await (await api.get(`/dashboard/${dashboardId}`)).json();
    const sendViaMailConfig = full.dashboard?.config?.sendViaMailConfig;
    expect(sendViaMailConfig?.units, 'la frecuencia deberia persistir como "days"').toBe('days');
    expect(sendViaMailConfig?.mailSubject, 'el asunto deberia persistir tal cual se escribio').toContain(subjectText);
    expect(sendViaMailConfig?.mailMessage, 'el mensaje deberia persistir tal cual se escribio').toContain(messageText);
    expect(String(sendViaMailConfig?.otherRecipients ?? '').toLowerCase(), 'el destinatario externo deberia quedar guardado').toContain(recipientEmail.toLowerCase());
});
