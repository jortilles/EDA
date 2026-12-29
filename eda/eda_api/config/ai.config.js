const applyConfigOverwrite = require('./apply-config-overwrite');

module.exports = applyConfigOverwrite('ai_config', {
    PROVIDER: 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    API_KEY: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    AWS_ACCESS_KEY: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    AWS_SECRET_KEY: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    AWS_REGION: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    MODEL: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    CONTEXT: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    AVAILABLE: false,
    STRICT_CHARTS: false,
    LIMIT: 200,
    MAX_LIMIT: 300,
    // Credenciales para el MCP integrado (/ia/mcp)
    MAX_TOKENS: 5000,
    EDA_APP_URL: 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    MCP_URL: 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    //Usuario auxiliar de mcp
    MCP_EMAIL:'XXXXX@XXXXX.com',
    MCP_PASSWORD: 'XXXXXXXX',
});