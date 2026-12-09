import { test, expect } from '../fixtures/e2e-base';

/**
 * /admin/ai-settings (AiManagementPage). A proposito, esta suite NUNCA pulsa
 * "Guardar configuración" (handleSubmit -> POST /assistant/config): ese endpoint
 * escribe sobre la configuracion REAL de IA (API key en vivo) de la instalacion que
 * esta usando el usuario, exactamente la misma razon por la que
 * tests/api/assistant-and-mcp.spec.ts tampoco lo invoca nunca. Todo lo que se prueba
 * aqui es UI pura en el cliente (cambio de proveedor, mostrar/ocultar API key,
 * interruptor "Disponible"), sin ningun submit.
 */
test.describe('Administracion de IA (/admin/ai-settings)', () => {
    test('la pagina carga con el formulario de configuracion', async ({ page }) => {
        await page.goto('/#/admin/ai-settings');
        await expect(page.getByText(/Gestión de IA|Gestió d.IA/i)).toBeVisible({ timeout: 15_000 });
        await expect(page.locator('#api_key')).toBeVisible();
        await expect(page.locator('#model')).toBeVisible();
    });

    test('cambiar el proveedor a Bedrock muestra los campos de AWS, y a Qwen el de Base URL', async ({ page }) => {
        await page.goto('/#/admin/ai-settings');
        await expect(page.locator('#api_key')).toBeVisible({ timeout: 15_000 });

        // Por defecto (OpenAI/Anthropic) ni los campos de AWS ni el de Qwen existen.
        await expect(page.locator('#aws_access_key')).toBeHidden();
        await expect(page.locator('#base_url')).toBeHidden();

        // PrimeNG puede dejar en el DOM el panel de una apertura anterior del mismo
        // dropdown (appendTo="body") mientras el nuevo termina de montarse -- se usa
        // .last() para quedarse siempre con el panel realmente abierto ahora mismo.
        await page.locator('#provider').click();
        await page.locator('.p-dropdown-panel').last().getByRole('option', { name: 'Bedrock', exact: true }).click();
        await expect(page.locator('#aws_access_key')).toBeVisible();
        await expect(page.locator('#aws_region')).toBeVisible();
        await expect(page.locator('#aws_secret_key')).toBeVisible();
        await expect(page.locator('#base_url')).toBeHidden();

        await page.locator('#provider').click();
        await page.locator('.p-dropdown-panel').last().getByRole('option', { name: 'Qwen', exact: true }).click();
        await expect(page.locator('#base_url')).toBeVisible();
        await expect(page.locator('#aws_access_key')).toBeHidden();

        await page.locator('#provider').click();
        await page.locator('.p-dropdown-panel').last().getByRole('option', { name: 'OpenAI', exact: true }).click();
        await expect(page.locator('#base_url')).toBeHidden();
        await expect(page.locator('#aws_access_key')).toBeHidden();
    });

    test('mostrar/ocultar la API key cambia el tipo del campo entre password y texto', async ({ page }) => {
        await page.goto('/#/admin/ai-settings');
        const apiKeyInput = page.locator('#api_key');
        await expect(apiKeyInput).toBeVisible({ timeout: 15_000 });
        await expect(apiKeyInput).toHaveAttribute('type', 'password');

        // El boton de mostrar/ocultar es el unico <button> dentro del contenedor del campo.
        await apiKeyInput.locator('xpath=following-sibling::button[1]').click();
        await expect(apiKeyInput).toHaveAttribute('type', 'text');
    });

    test('el interruptor "Disponible" cambia de estado al pulsarlo', async ({ page }) => {
        await page.goto('/#/admin/ai-settings');
        const availableSwitch = page.locator('button[role="switch"]');
        await expect(availableSwitch).toBeVisible({ timeout: 15_000 });

        const initial = await availableSwitch.getAttribute('aria-checked');
        await availableSwitch.click();
        await expect(availableSwitch).toHaveAttribute('aria-checked', initial === 'true' ? 'false' : 'true');
    });
});
