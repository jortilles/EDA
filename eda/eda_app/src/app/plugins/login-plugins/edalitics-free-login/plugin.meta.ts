/**
 * Meta-data for the login plugin "edalitics-free-login".
 *
 * Edalitics Free login: redesigned login page with self-service sign up.
 * Needs the API "signup" plugin; the "Create account" tab only shows when
 * config/signup.config.js enables it. Components are lazy loaded so the plugin
 * adds nothing to the main bundle.
 *
 * Fields:
 * - type:            Unique identifier of the plugin.
 * - label:           Human-readable name.
 * - componentFile:   Relative path (from the plugin folder) to the TS file
 *                    that contains the login page component.
 * - componentExport: Exact name of the exported component class.
 * - routes:          Extra public routes (no login guard). Each one declares
 *                    path, componentFile, componentExport and optional data.
 */
export const meta = {
    type: 'edalitics-free-login',
    label: 'Edalitics Free login',
    componentFile: './free-login.component',
    componentExport: 'FreeLoginComponent',
    routes: [
        { path: 'signup', componentFile: './free-login.component', componentExport: 'FreeLoginComponent', data: { mode: 'signup' } },
        { path: 'terms', componentFile: './terms/terms.component', componentExport: 'TermsComponent' },
    ],
};
