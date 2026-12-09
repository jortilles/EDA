/** place here the variables you want to overwrittes */

export const APPLICATION_NAME: string = 'Sinergia Data Analytics'; // application name shown in the browser tab title
export const SHOW_LOCK_IN_PANEL_HEADER: boolean = true; // true → lock button visible in panel header | false → lock in context menu
export const ALLOW_NON_ADMIN_MANAGE_PUBLIC_REPORTS: boolean = false; // true → public visibility option shown in dashboard creation/edit UIs | false → hidden
export const USE_VALUE_LIST_CODE_FOR_FILTERS: boolean = true; // true -> For using the filters with code values.
export const AUTO_ENABLE_FILTER_OPTIONS_FOR_EQUAL: boolean = true; // true → "=" / "!=" on value-list fields enables the "Opciones" switch and loads the list | false → switch only for "in" / "not_in"
export const SHOW_HIDDEN_FIELDS: 'disabled' | 'admin-only' | 'all' = 'admin-only'; // 'disabled' → button hidden for everyone | 'admin-only' → only admins see the button | 'all' → all users see it
export const ALLOWED_QUERY_MODES: string[] = ['TREE', 'SQL']; // ALLOWED_QUERY_MODES Order matters; the first value "ALLOWED_QUERY_MODES[0]" is considered the default query mode
export const SHOW_WHAT_IF: boolean = false; // SDA: sin escenarios "What If"
export const ALLOWED_JOIN_TYPES: string[] = ['left', 'inner'];
export const SHOW_CUSTOM_ACTION: boolean = false;
export const SHOW_ZOOM_IN_SIDEBAR: boolean = false;
export const KPI_CONFIG = { // KPI sizing/layout feature flags, grouped since there are many related settings.
    USE_EDALITICS_SIZE_LOGIC: false, // moves where the value's +/- control lives — true → Edalitics false -> forks
    MIN_FONT_SCALE: 0.2,      // 20% minimum
    MAX_FONT_SCALE: 1.0,      // 100% maximum for forks
    DEFAULT_FONT_SCALE: 1.0,  // 100% forks default
    IMAGE_MIN_SCALE: 0.1,     // 10% minimum width share for the image
    IMAGE_MAX_SCALE: 0.7,     // 70% maximum width share for the image
    IMAGE_DEFAULT_SCALE: 0.2, // 20% default width share for the image
    STACK_RATIO: 16 / 9,      // plain kpi (a "widescreen" shape)
    CHART_STACK_RATIO: 5 / 4, // kpi+chart — the chart eats most of the panel's height, leaving a squarer strip for the value
};
export const PRIVATE_EDITION_ACTIVATED: boolean =  false;
export const ENABLED_LANGUAGES: string[] = ['es', 'ca', 'en'];
export const MAP_BASEMAP_PROVIDER: 'esri' | 'osm' = 'osm'; // Basemap used by the map charts (MapUtilsService.getBaseLayer) | 'esri' → Esri World_Light_Gray_Base | 'osm' → OpenStreetMap standard tiles
export const DEFAULT_TABLE_HEADER_COLOR: string = '#d2d7df'; // Default header background of table charts: chosen so that, applied with 0.4 opacity, it matches the "no colours" look (rgba(219,223,228,0.5) over the panel background)
export const DEFAULT_TABLE_BANDING_COLOR: string = '#cbd5e1'; // Default colour of the even (banded) rows: slate-300, so rows stay distinguishable when the colour option is on (applied with 0.15 opacity, totals with 0.3)
export const CUSTOMIZE_SIDE_MENU_ICONS: any = { // Icon name (IconService registry) per side-menu entry | 'none' or '' → entry hidden
    create: '',
    management: 'settings',
    settings: 'language', // the entry opens the profile + languages submenu
    information: 'information-circle',
    logout: 'logout',

};

/** Feature flags - data-source page */
/** Data model - General configuration*/
export const PROTECTED_MODEL_AI_CONTROL_ENABLED: boolean = false; // true → AI Control enabled | false → AI Control unavailable
export const PROTECTED_MODEL_SSL_CONNECTION_SWITCH_BUTTON_ENABLED: boolean = false; // true → SSL connection enabled | false → SSL connection unavailable
export const PROTECTED_MODEL_ADD_VIEW_BUTTON_ENABLED: boolean = false; // true → Add view enabled | false → Add view unavailable
export const PROTECTED_MODEL_ADD_TABLE_FROM_CSV_BUTTON_ENABLED: boolean = false; // true → Add table from CSV enabled | false → Add table from CSV unavailable
export const PROTECTED_MODEL_ADD_TAG_BUTTON_ENABLED: boolean = false; // true → Add tag enabled | false → Add tag unavailable
/** Data model - Table configuration*/
export const PROTECTED_MODEL_TABLE_TYPES_BUTTON_GROUP_ENABLED: boolean = true; // false → Table types group unavailable | true → Table types group enabled
export const PROTECTED_MODEL_ADD_RELATIONSHIP_TO_TABLE_BUTTON_ENABLED: boolean = false; // true → Relationship to table enabled | false → Relationship to table unavailable
export const PROTECTED_MODEL_HIDE_ALL_COLUMNS_BUTTON_ENABLED: boolean = false; // true → hide all columns enabled | false → hide all columns unavailable
/** Data model - Column configuration => Calculated Fields*/
export const PROTECTED_MODEL_DEFINE_LIST_OF_POSSIBLE_VALUES_BUTTON_ENABLED: boolean = false; // true → Define a list of possible values enabled | false → Define a list of possible values unavailable
export const PROTECTED_MODEL_ADD_PERMISSION_BUTTON_ENABLED: boolean = false; // true → Add permission enabled | false → Add permission unavailable
/** Data model - Protected data sources*/
export const PROTECTED_MODEL_DATA_SOURCES_ARRAY: string[] = ['111111111111111111111111']; // Array of all the protected data sources
export const AI_ASSISTANT_MANAGEMENT_AVAILABLE: boolean = false;// true → AI assistant available | false → AI assistant disabled
export const SHOW_EMPTY_VALUE_IN_FILTERS: boolean = true; // true → "Vacío" option shown in global filter dropdown/dialog for null-or-empty values | false → hidden
export const HOME_SCREEN_PARTICLE_COLOR: string = '#97B73E'; // any CSS color (e.g. '#00BFB3') for the particles and the lines between them | '' → default blue
export const HOME_SCREEN_BACKGROUND_COLOR: string = '#353535'; // any CSS color/background (e.g. '#F5F5F5') for the login background | '' → default light gradient
/** SinergiaDA logos (new assets, originals untouched) */
export const LogoImage = 'assets/images/logos/logo_sda.png';
export const LogoSidebar = 'assets/images/logos/logo_sda.png';
export const SubLogoImage = 'assets/images/logos/sub-logo_sda.png';


/** Classic theme (level 1) — approach the 2.x look.
 *  Source values measured on :8082 (computed styles):
 *  primary action button #B4BC32 solid + black text, body text #67757c, white background, Questrial.
 *  NOTE: overriding the whole CORPORATE_COLORS object is required — apply-overwrites.js
 *  replaces declarations by name, so a partial object would drop chat/folder/buttons keys. */
export const CORPORATE_COLORS = {
    // Base brand colors — classic SDA olive
    primary:         '#b4bc32',      // Primary color (buttons, icons, gradients)
    primaryGradient: '#b4bc32',      // Gradient end = start → flat solid like the old UI
    primaryRgb:      '180, 188, 50',  // RGB value of the primary for opacity uses (box-shadow, rgba)
    primaryHsl:      '63 58% 47%', // HSL components of the primary for --ring (Tailwind focus ring)

    // Chatbot-specific colors (unchanged from defaults — out of scope for level 1)
    chat: {
        avatarBg:       '#CCFAF7',   // Robot avatar background (header and messages)
        avatarBgAlt:    '#99F0EB',   // Alternative avatar background (empty state gradient)
        avatarBorder:   '#55D6CD',   // Avatar border and table header
        surfaceHover:   '#E6FAF9',   // Hover background for suggestions and table rows
        tableHeader:    '#007B74',   // Text color in table headers
        linkColor:      '#00bfb3',   // Link color in messages
        linkHoverColor: '#008F87',   // Link color on hover
    },

    // Folder-specific colors (unchanged from defaults — out of scope for level 1)
    folder: {
        iconBg:          '#CCFAF7',  // Closed folder icon background
        iconBgHover:     '#99F0EB',  // Hover or open folder icon background
        iconColor:       '#00BFB3',  // Closed folder icon color
        borderHover:     '#34D0C7',  // Folder card border on hover or when open
        iconColorHover:  '#007B74',  // Icon and text color on hover or when open
        cardBgOpen:      '#E6FAF9',  // Card background when the folder is open
        labelColorOpen:  '#005E58',  // Folder name color when open
    },

    // Action button colors in dialogs
    buttons: {
        // Confirm: classic olive, flat solid (start = end); hover slightly lighter
        confirmBg:        '#b4bc32',  // Solid fill
        confirmBgEnd:     '#b4bc32',  // = start → flat
        confirmHoverBg:   '#c2ca52',  // Hover: slightly lighter olive
        confirmHoverBgEnd:'#c2ca52',  // = hover start → flat

        // Auxiliary: secondary action — flat solid (start = end); hover slightly lighter
        auxBg:            '#1D4ED8',  // Solid fill
        auxBgEnd:         '#1D4ED8',  // = start → flat
        auxHoverBg:       '#3568e0',  // Hover: slightly lighter blue
        auxHoverBgEnd:    '#3568e0',  // = hover start → flat

        // Cancel: discard action — flat solid (start = end); hover slightly lighter
        cancelBg:         '#df4040',  // Solid fill
        cancelBgEnd:      '#df4040',  // = start → flat
        cancelHoverBg:    '#e76060',  // Hover: slightly lighter red
        cancelHoverBgEnd: '#e76060',  // = hover start → flat
    },
};

export const DEFAULT_FONT_FAMILY: string = 'Questrial'; /* THIS MUST BE SET ALSO IN eda_app/src/assets/sass/css/custom.css */
export const DEFAULT_FONT_COLOR: string = '#67757c';
export const DEFAULT_HOME_BACKGROUND_COLOR: string = '#f1f0f0'; // Page background fallback (2.x value)
export const DEFAULT_BACKGROUND_COLOR: string = '#f1f0f0'; // Report/page background (2.x value)

/** Charts palettes — SinergiaDA first and set as default.
 *  NOTE: overriding ChartsPalettes replaces the whole array, so every palette
 *  from customizable_default.ts must be repeated here (apply-overwrites.js).
 *  The SinergiaDA palette is built around the corporate olive #b4bc32 with
 *  analogous (yellow-green/olive/green), complementary (violet/magenta) and
 *  triadic (blue, red/orange) tones.
 *  ORDER MATTERS: the colours are handed to the chart series in array order
 *  (chart-dialog, dashboard-edit-style: `paleta[i % paleta.length]`), so the
 *  first entries are the ones a chart with few series shows and two neighbouring
 *  entries are drawn side by side. The array is therefore ordered so that the
 *  first eight colours belong to seven different hue families with a single
 *  green - the brand olive - because the palette has six greens and two of them
 *  side by side is what a small pie chart looked like before. The two greys are
 *  the only repeated family and they are kept apart (ΔE00 27).
 *  Measured in CIEDE2000: the first eight colours are ΔE00 >= 17.2 apart
 *  (was 10.0) and the first three, the worst case of a pie chart, 40.7. Every
 *  adjacent pair stays >= 18.9 (was 37.8), still clearly distinguishable.
 *  Do not regroup the colours: append new ones at the end instead. */
export const ChartsPalettes = [
    {
        name: 'SinergiaDA',
        paleta: [
            '#024873', // dark blue
            '#0fa697', // turquoise
            '#f2c53d', // yellow
            '#bf814b', // brown
            '#591202', // dark red
            '#ffae57', // orange
            '#a9d531', // lime green
            '#ff8400', // dark orange
            '#e77770', // salmon
            '#555555', // grey
            '#1f9da5', // teal
            '#2bd7e3', // cyan
            '#feb714', // gold
            '#b3cd7d', // light green
            '#34956f', // forest green
        ],
    },
    {
        name: 'SinergiaDA 2',
        paleta: [
            '#b4bc32', // corporate olive (brand primary)
            '#e0693b', // orange (triadic)
            '#4a5568', // dark slate (neutral)
            '#f2cf8c', // sand (light neutral)
            '#1f7a8c', // petrol blue (triadic)
            '#8799a3', // slate grey (neutral)
            '#e0517a', // pink-red
            '#9b4dca', // purple
            '#8f9626', // darker olive
            '#6c4bd6', // violet (complementary of olive-yellow)
            '#6b8e23', // olive green
            '#2d6cdf', // blue (triadic)
            '#7ac143', // fresh green
            '#c74ba0', // magenta
            '#d4da5e', // light olive
            '#2f9e8f', // teal-green (analogous)
            '#e8a33d', // amber
            '#3f9142', // deep green (analogous)
        ],
    },
    {
        paleta: [
            '#10B4BD',
            '#3C88CA',
            '#685CD9',
            '#8B5DD2',
            '#A36AC7',
            '#BB78BD',
            '#D285B3',
            '#EA93A9',
            '#F7A68E',
            '#FCB37A',
            '#FDB0BA',
            '#FBBFA6',
            '#F9C98F',
            '#F6D278',
            '#ECE45A'
        ],
        name: 'Gradiente'
    },
    {
        paleta: [
  '#6ECBD3', // soft cyan
  '#C59BEF', // lavender
  '#DCEB8E', // light pastel green
  '#F2B98E', // soft peach
  '#E4C7F5', // light lilac
  '#79BDEB', // sky blue
  '#E89BCB', // soft pink
  '#A8E6C1', // mint green
  '#879CEB', // lavender blue
  '#F2CF8C', // soft yellow
  '#7EDBD1', // light turquoise
  '#F29C9C', // pastel coral
  '#C6E88E', // soft lime green
  '#9C8EEB', // soft violet
  '#8FD8F2', // ice blue
  '#F2A8D8', // dusty rose
  '#C3B6F2', // light mauve
  '#B8EED1', // aqua green
  '#F4C7A1', // apricot
  '#8FE3D0', // bluish mint
  '#D9F0A3', // light pistachio
  '#F5B8E4', // light pink
  '#A8E1F2', // pastel sky blue
  '#F4DA8E', // butter yellow
  '#B19CF2'  // final light violet
        ]
        , name: 'Contraste'
    }, {
        paleta: [
            '#5C86A6', '#F7DB86', '#69C8BC', '#A66B5C', '#8FE7ED',
            '#FFB56B', '#8C8C8C', '#CDE67D', '#D7B28E', '#74BFC3',
            '#050504', '#F2A7A3', '#7FC4A7', '#FFD1A0', '#73A7C6',
            '#B8A0F2', '#7BE2CF', '#F2A0EE', '#8EE0A6', '#FFB1C0',
            '#A8CCFF', '#FFB08A', '#C3CEDD', '#C7E87D', '#FFD59A'
        ]
        , name: 'Nocturna'
    },
    {
        paleta: [
            '#7FEFD1', '#6FE3D6', '#7AD3E0', '#8BC6EA', '#9ABCF3',
            '#7AA6D9', '#5D86C9', '#476CB8', '#3353A6','#2A4A90',
             '#1F3F7A', '#162F5E', '#0F223F', '#0B1A2B','#2C2C2C',
             '#6C7A7C', '#8A989A', '#A7B3B5', '#C3CCCD', '#D6DEDF',
            '#E6EFF0', '#B9E7E4', '#A4D8DF', '#93C6D1'
        ]
        , name: 'Menta'
    },
    {
        paleta: [
  '#025F8F',
  '#027BB0',
  '#0296D1',
  '#0C9BD3',
  '#169FD5',
  '#20A4D7',
  '#2AA8D9',
  '#34ADDB',
  '#3EB1DD',
  '#48B6DF',
  '#52BAE1',
  '#5CBFE3',
  '#66C3E5',
  '#70C8E7',
  '#7ACCE9',
  '#84D1EB',
  '#8ED5ED',
  '#98DAEF',
  '#A2DEF0',
  '#ACE3F2',
  '#B6E7F4',
  '#C0ECF6',
  '#CAF0F8'
        ]
        , name: 'Celeste'
    },
    {
        paleta: [
            '#425EEB', '#CA42EB', '#4192EB', '#9342EB', '#5C42EB',
            '#7DD3FC', '#7C3AED', '#60A5FA', '#A855F7', '#2563EB',
            '#C084FC', '#1D4ED8', '#D8B4FE', '#0F172A', '#93C5FD',
            '#4C1D95', '#38BDF8', '#6D28D9', '#E879F9', '#312E81',
            '#A78BFA', '#2DD4BF', '#F0ABFC', '#8DA2FB', '#9E90EB'
        ]
        , name: 'psique'
    },
    {
        paleta: [
            '#425EEB', '#00E5FF', '#CA42EB', '#00FF85', '#FF2BD6',
            '#4192EB', '#FFB000', '#9342EB', '#FF3D00', '#5C42EB',
            '#00C2FF', '#FF00A8', '#00FFCC', '#7C3AED', '#00FF3C',
            '#2563EB', '#FFD400', '#A855F7', '#FF006E', '#00A8FF',
            '#C084FC', '#00FF9A', '#FF4D8D', '#2D2AFF', '#9E90EB'
        ]
        , name: 'solido'
    },
];

export const DEFAULT_PALETTE_COLOR: any = ChartsPalettes.find(palette => palette.name === 'SinergiaDA');
