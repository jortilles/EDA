import { test, expect } from '../fixtures/e2e-base';
import { esOrCa } from '../../utils/locale-catalog';

/**
 * /admin/email-settings (EmailSettingsPage). A proposito, esta suite NUNCA pulsa
 * "Confirm" (handleSubmit -> POST /mail/save) ni "Enviar todos los correos
 * programados" (handleSendNow -> POST /mail/send-now): ambos actuan sobre la
 * configuracion/envio REAL de correo de la instalacion que esta usando el usuario,
 * exactamente la misma razon por la que tests/api/mail.spec.ts tampoco llama nunca a
 * /mail/save. Lo unico que se prueba de verdad contra el backend es "Probar y enviar
 * correo de prueba" (POST /mail/check), que no persiste nada -- mismo patron que
 * datasource-wizard.spec.ts para "Probar conexión".
 */
test.describe('Administracion de correo (/admin/email-settings)', () => {
    test('la pagina carga y cambia entre las secciones SMTP y Gmail OAuth2', async ({ page }) => {
        await page.goto('/#/admin/email-settings');
        await expect(page.getByText(esOrCa('Gestión de correo'))).toBeVisible({ timeout: 15_000 });

        // No se asume que pestaña esta activa por defecto: loadEmailSettings() la fija
        // segun la config de correo YA GUARDADA en este entorno (SMTP o Gmail), asi que
        // se fuerza cada pestaña explicitamente en vez de dar por hecho cual es la inicial.
        await page.getByRole('button', { name: 'SMTP', exact: true }).click();
        await expect(page.locator('#host')).toBeVisible();
        await expect(page.locator('#port')).toBeVisible();
        await expect(page.locator('#clientId')).toBeHidden();

        await page.getByRole('button', { name: 'Gmail OAuth2', exact: true }).click();
        await expect(page.locator('#clientId')).toBeVisible();
        await expect(page.locator('#clientSecret')).toBeVisible();
        await expect(page.locator('#refreshToken')).toBeVisible();
        await expect(page.locator('#host')).toBeHidden();

        await page.getByRole('button', { name: 'SMTP', exact: true }).click();
        await expect(page.locator('#host')).toBeVisible();
        await expect(page.locator('#clientId')).toBeHidden();
    });

    test('el interruptor TLS cambia de estado al pulsarlo', async ({ page }) => {
        await page.goto('/#/admin/email-settings');
        const tlsSwitch = page.locator('button[role="switch"]').first();
        await expect(tlsSwitch).toBeVisible({ timeout: 15_000 });

        const initial = await tlsSwitch.getAttribute('aria-checked');
        await tlsSwitch.click();
        await expect(tlsSwitch).toHaveAttribute('aria-checked', initial === 'true' ? 'false' : 'true');
    });

    test('probar conexion contra un host inalcanzable muestra un error, sin crashear ni guardar nada', async ({ page }) => {
        await page.goto('/#/admin/email-settings');
        await expect(page.locator('#user')).toBeVisible({ timeout: 15_000 });

        // Fuerza la pestaña SMTP: puede no ser la activa por defecto (ver nota en el
        // test anterior).
        await page.getByRole('button', { name: 'SMTP', exact: true }).click();
        await page.locator('#user').fill('test@eda-tests.local');
        await page.locator('#host').fill('127.0.0.1');
        await page.locator('#port').fill('1');
        await page.locator('#password').fill('no-importa');

        await page.getByRole('button', { name: esOrCa('Probar y enviar correo de prueba') }).click();
        await expect(
            page.locator('.p-toast-message-error, .swal2-popup'),
            'deberia mostrar un error de conexion controlado, sin crashear'
        ).toBeVisible({ timeout: 20_000 });
    });
});
