import {constants, Logging} from '../lib/_module.mjs';
import {automationUtils} from '../utilities/_module.mjs';
import * as integration from '../integration/_modules.mjs';
async function updateHash(item, {create = false, remove = false} = {}) {
    const compendiumId = item.compendium?.metadata?.id;
    if (!compendiumId) return;
    if (!automationUtils.getAutomationSources({packsOnly: true}).includes(compendiumId)) return;
    if (remove) {
        constants.automations.unregisterUuid(item.uuid);
        return;
    }
    const hash = automationUtils.getDocumentHash(item);
    const oldHash = automationUtils.getStoredHash(item);
    if (hash === oldHash) return;
    Logging.addEntry(Logging.DEBUG, 'Updating document hash with: ' + hash + ' from ' + (oldHash ?? 'none'));
    await automationUtils.setDocumentHash(item, hash);
    if (create) {
        constants.automations.registerAutomation({...constants.automations.getAutomationData(item, compendiumId), featType: undefined});
    }
}
async function hashCompendium(compendium) {
    const index = await compendium.getIndex({fields: ['flags.cat.automation']});
    const promises = [];
    index.forEach(entry => {
        promises.push((async () => {
            const oldHash = foundry.utils.getProperty(entry, 'flags.cat.automation.hash');
            if (!oldHash && !compendium.locked) {
                const item = await compendium.getDocument(entry._id);
                if (!item) return;
                const hash = automationUtils.getDocumentHash(item);
                await automationUtils.setDocumentHash(item, hash);
            }
        })());
    });
    await Promise.all(promises);
}
async function registerCompendiums({startup = false} = {}) {
    const enabledSources = automationUtils.getAutomationSources();
    const sources = constants.automations.sources;
    const settings = game.settings.get('cat', 'automationSources');
    const modules = constants.automations.moduleRegistrations;
    const isEnabled = source => modules.has(source) ? settings[source]?.enabled !== false : enabledSources.includes(source);
    if (!startup) {
        for (const source of Array.from(sources)) {
            if (!isEnabled(source)) {
                constants.automations.unregisterAutomationsBySource(source);
                constants.scales.unregisterScalesBySource(source);
            }
        }
        for (const [id, options] of modules) {
            if (isEnabled(id) && !sources.has(id)) await constants.automations.registerAutomationModule(id, options);
        }
    }
    const sourceList = [integration.dnd5e, integration.phb, integration.dmg, integration.ddbi];
    for (const source of sourceList) {
        const c = source.CONFIG;
        if (startup && c.skipStartup) continue;
        const module = c.system || game.modules.get(c.id);
        if (!module || !enabledSources.includes(c.id) || sources.has(c.id)) continue;
        await source.registerAutomations?.(module);
        await source.registerScales?.(module);
        await source.registerDocumentSources?.(module);
    }
    const compendiums = automationUtils.getAutomationSources({packsOnly: true}).map(id => game.packs.get(id)).filter(Boolean);
    await Promise.all(compendiums.map(async compendium => {
        const source = compendium.metadata.id;
        if (sources.has(source)) return;
        await constants.automations.registerAutomationCompendium(compendium, {source, infoFetcherCallback: () => ({featType: undefined})});
        await hashCompendium(compendium);
    }));
}
export default {
    updateHash,
    hashCompendium,
    registerCompendiums
};