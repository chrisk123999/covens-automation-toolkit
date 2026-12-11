import {constants} from '../lib/_module.mjs';
import {automationUtils, genericUtils} from '../utilities/_module.mjs';
function hasSelectedAnimation(document, config, options) {
    return Object.entries(config ?? {}).some(([key, entry]) => entry.type === 'selectAnimation' && automationUtils.getResolvedAnimation(document, key, options).animation);
}
function hasGenericAnimation(document, generics) {
    return Object.values(document.flags.cat.macros).flat().some(({source, identifier}) => {
        const generic = generics.find(macro => macro.source === source && macro.identifier === identifier);
        return hasSelectedAnimation(document, generic?.genericConfig, {source, identifier});
    });
}
function hasAnimation(item) {
    if (hasSelectedAnimation(item, automationUtils.getCurrentAutomation(item)?.config)) return true;
    if (item.effects?.some(effect => effect.flags.cat?.animation)) return true;
    const documents = [item, ...(item.system.activities ?? [])].filter(document => document.flags?.cat?.macros);
    if (!documents.length) return false;
    const generics = constants.macros.getAllMacros({genericOnly: true});
    return documents.some(document => hasGenericAnimation(document, generics));
}
function overridesAABLFX(item) {
    return game.settings.get('cat', 'animationPriority') === 'cat' && !!item?.system && hasAnimation(item);
}
function workflowStart(data) {
    if (overridesAABLFX(data.item) && !game.settings.get('cat', 'automatedAnimationSounds')) data.stopWorkflow = true;
}
function sourceItem(document) {
    if (!(document instanceof ActiveEffect)) return document;
    if (document.parent instanceof Item) return document.parent;
    const origin = fromUuidSync(document.origin, {strict: false});
    if (origin instanceof ActiveEffect) return origin === document ? undefined : sourceItem(origin);
    return origin instanceof Item ? origin : origin?.item;
}
/**
 * Reduce an Automated Animations animation to its sound when the item, or the item an active effect came from, plays a
 * CAT animation. Without the sounds setting, active effect animations from such items are removed entirely.
 * @param {object} handler The Automated Animations handler.
 * @param {object} data The Automated Animations animation data.
 */
function preDataSanitize(handler, data) {
    if (!overridesAABLFX(sourceItem(handler.item))) return;
    if (!game.settings.get('cat', 'automatedAnimationSounds')) {
        delete data.soundOnly;
    } else if (!data.soundOnly?.sound?.enable) {
        const sound = [data.primary, data.secondary].find(section => section?.sound?.enable)?.sound;
        if (sound) genericUtils.setProperty(data, 'soundOnly.sound', sound);
    }
    Hooks.once(constants.miscHookNames.aaPreAnimationStart, sanitizedData => {
        for (const key of ['macro', 'primary', 'secondary', 'sourceFX', 'tokenFX']) sanitizedData[key] = false;
        handler.sourceToken = null;
    });
}
/**
 * Turn off Boss Loot FX auto-recognition, in memory, for the activities of an item that plays a CAT animation.
 * @param {Activity} activity The activity being used.
 */
function preUseActivity(activity) {
    const item = activity.item;
    if (!game.modules.get('boss-loot-assets-premium')?.active || !overridesAABLFX(item)) return;
    const bossLootFlags = item.flags['boss-loot-assets-premium'] ??= {};
    for (const {id} of item.system.activities) bossLootFlags[id] ??= {autoRec: {enabled: false}};
}
export default {
    workflowStart,
    preDataSanitize,
    preUseActivity
};
