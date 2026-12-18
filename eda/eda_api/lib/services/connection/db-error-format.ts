// Single-line formatting for database errors so that connection failures
// (for example ETIMEDOUT) keep every diagnostic field in pm2 logs and in
// the server log, instead of losing address/port/syscall in a raw dump.
export function formatDbError(err: any, extra?: string): string {
    const field = (name: string): string => {
        const value = err?.[name];
        return value === undefined || value === null ? '-' : String(value);
    };
    const message = String((err && (err.message || err.toString())) || 'unknown_error')
        .replace(/\s+/g, ' ')
        .substring(0, 300);
    const parts = [
        '[DB-ERROR]',
        `code=${field('code')}`,
        `errno=${field('errno')}`,
        `sqlState=${field('sqlState')}`,
        `syscall=${field('syscall')}`,
        `address=${field('address')}`,
        `port=${field('port')}`,
        `fatal=${field('fatal')}`,
        `message="${message}"`
    ];
    if (extra) parts.push(`extra="${String(extra).replace(/\s+/g, ' ').substring(0, 200)}"`);
    return parts.join(' ');
}
