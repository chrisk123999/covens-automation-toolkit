import {buildApi} from './api.mjs';
import * as applications from './applications/_module.mjs';
import CatCombobox from './applications/elements/combobox.mjs';
import CatMultiCombobox from './applications/elements/multi-combobox.mjs';
import * as handlers from './handlers/_module.mjs';
import {initHooks, readyHooks} from './hooks.mjs';
import * as integration from './integration/_modules.mjs';
import * as lib from './lib/_module.mjs';
import {getPackConstants} from './lib/constants.mjs';
import * as patches from './patches/_module.mjs';
import {registerSettings} from './settings.mjs';
import * as utils from './utilities/_module.mjs';
customElements.define(CatCombobox.tagName, CatCombobox);
customElements.define(CatMultiCombobox.tagName, CatMultiCombobox);
Hooks.once('i18nInit', () => {
    integration.dae.initFlags();
});
Hooks.once('init', () => {
    initHooks();
    registerSettings();
    lib.queries.registerQueries();
    lib.constants.macros = new lib.Macros.RegisteredMacros();
    lib.constants.automations = new lib.Automations.RegisteredAutomations();
    lib.constants.scales = new lib.Scales.RegisteredScales();
    lib.constants.animations = new lib.Animations.RegisteredAnimations();
    lib.constants.troubleshooter = new lib.Troubleshooter.RegisteredTroubleshooterChecks();
    lib.constants.alternateAttributes = lib.AlternateAttributes.buildAttributes();
    handlers.quickConditions.registerHelpers();
    handlers.movement.register();
    handlers.weapon.register();
    handlers.troubleshooter.registerChecks();
    CONFIG.DND5E.itemProperties.spellFeature = {label: 'CAT.ItemProperties.SpellFeature'};
    ['consumable', 'equipment', 'feat', 'loot', 'tool', 'weapon'].forEach(type => CONFIG.DND5E.validProperties[type].add('spellFeature'));
    if (game.settings.get('cat', 'devilsSightSense')) CONFIG.DND5E.senses.devilsSight = {label: 'CAT.Senses.DevilsSight', grantsSight: true};
    integration.dnd5e.registerActivityBehaviors();
    globalThis.cat = {
        api: buildApi(handlers),
        logFormulaData: false,
        applications,
        lib,
        utils
    };
    Hooks.callAll('catInit');
});
Hooks.once('libWrapper.Ready', () => {
    patches.activityPatching.patch(true); //Early so initial sheet render is correct.
    patches.dataModelPatching.patch(true);
    patches.itemPatching.patch(true);
    patches.dicePatching.patch(true);
});
let catGate;
const catInitGate = new Promise(resolve => {
    catGate = resolve;
});
let ddbGate;
const ddbInitGate = new Promise(resolve => {
    ddbGate = resolve;
});
Hooks.once('ready', async () => {
    handlers.tours.registerTours();
    lib.constants.summons = lib.SummonsManager.create();
    readyHooks();
    if (game.settings.get('cat', 'manualRollsEnabled')) patches.dicePatching.force(true);
    integration.dae.injectFlags();
    patches.documentPatching.patch(true);
    patches.actorPatching.patch(true);
    patches.effectPatching.patch(true);
    patches.compendiumBrowserPatching.patch(true);
    patches.combatPatching.patch(true);
    patches.daePatching.patch(true);
    patches.tokenPatching.patch(true);
    handlers.grapple.register();
    handlers.aura.register();
    handlers.summon.register();
    handlers.summonBag.register();
    handlers.backups.startup();
    handlers.welcome.startup();
    handlers.devtools.refresh();
    await handlers.customMacros.load();
    await utils.genericUtils.sleep(1000); //To avoid eating console logs from other modules.
    await Promise.all([handlers.items.registerCompendiums({startup: true}), getPackConstants()]);
    catGate();
    if (game.modules.get('ddb-importer')?.active) {
        await Promise.race([
            ddbInitGate,
            utils.genericUtils.sleep(10000)
        ]);
    }
    Hooks.callAll('catReady');
    lib.constants.automations.ready = true;
});
Hooks.once('ddb-importer.compendiumCreationComplete', async () => {
    await catInitGate;
    const enabledSources = utils.automationUtils.getAutomationSources();
    const module = game.modules.get('ddb-importer');
    if (enabledSources.includes('ddb-importer')) {
        await integration.ddbi.registerAutomations(module);
        await integration.ddbi.registerScales();
    }
    ddbGate();
});
