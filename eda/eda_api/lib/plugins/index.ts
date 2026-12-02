import { PluginRegistry } from './plugin-registry';
import { GoogleAnalyticsPlugin } from './google-analytics';
import { OdooPlugin } from './odoo';
import { HoldedPlugin } from './holded';
import { AOCPlugin } from './aoc';
import { MondrianPlugin } from './mondrian';

PluginRegistry.register(GoogleAnalyticsPlugin);
PluginRegistry.register(OdooPlugin);
PluginRegistry.register(HoldedPlugin);
PluginRegistry.register(AOCPlugin);
PluginRegistry.register(MondrianPlugin);

export { PluginRegistry };
