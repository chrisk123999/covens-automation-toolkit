import {Logging, constants} from '../lib/_module.mjs';
import {actorUtils, automationUtils, documentUtils, itemUtils} from '../utilities/_module.mjs';
/*
activity.flags.cat.otherAbilities = {
    value: ['wis', 'int']
}
item.flags.cat.alternateAttributes.Ability = [
    {
        value: ['str', 'con'],
        restrictions: {
            Identifier: {
                value: ['itemID', 'itemID|activityID|partID']
            }
            Type: {
                value: ['spell', 'weapon']
            },
            Property: {
                value: ['lgt', 'hvy'],
                requireAll: false
            },
            DamageType: {
                value: ['fire', 'lightning']
            }
        }
    }
]
item.flags.cat.classDifficultyClass = {
    wizard: {
        value: 1
    }
}
item.flags.cat.classAttackBonus = {
    wizard: {
        value: 1
    }
}
*/
function availableAbilities(wrapped) {
    const allAbilities = wrapped();
    const otherFlag = this.flags?.cat?.otherAbilities;
    if (otherFlag) {
        const resolvedOther = otherFlag.value;
        if (resolvedOther) resolvedOther.forEach(o => allAbilities.add(o));
    }
    if (!this.actor) return new Set(allAbilities);
    const context = {
        activity: this,
        document: this,
        item: this.item,
        actor: this.actor,
        activityIdentifier: this.identifier,
        identifier: this.item.system.identifier
    };
    const Ability = constants.alternateAttributes.Ability;
    Ability.getFlagHolders(this.actor).forEach(item => {
        context.sourceItem = item;
        const newAbilities = Ability.evaluate(context);
        if (newAbilities?.size) newAbilities.forEach(a => allAbilities.add(a));
    });
    return allAbilities;
}
function sourceClassIdentifier(item) {
    return item.system.classIdentifier || itemUtils.getAdvancementSourceKey(item)?.split(':')[1];
}
function classBonus(activity, flagKey) {
    const classIdentifier = activity.actor ? sourceClassIdentifier(activity.item) : undefined;
    if (!classIdentifier) return 0;
    return activity.actor.items.reduce((acc, item) => {
        if (!itemUtils.getEquipmentState(item)) return acc;
        return acc + (item.flags.cat?.[flagKey]?.[classIdentifier]?.value ?? 0);
    }, 0);
}
function prepareFinalDataSave(wrapped, ...args) {
    const totalBonus = classBonus(this, 'classDifficultyClass');
    if (!totalBonus) return wrapped.apply(this, args);
    const originalBonus = this.save.dc.bonus;
    this.save.dc.bonus = originalBonus ? originalBonus + ' + ' + totalBonus : String(totalBonus);
    wrapped.apply(this, args);
    this.save.dc.bonus = originalBonus;
}
function getAttackData(wrapped, ...args) {
    const exit = () => wrapped(...args);
    if (!this.actor) return exit();
    if (this.attack.catModified) return exit();
    const totalBonus = classBonus(this, 'classAttackBonus');
    this.attack.bonus ||= '';
    if (totalBonus) {
        this.attack.bonus += ' + ' + totalBonus;
        this.attack.catModified = true;
    }
    return exit();
}
function checkSaveAbility(wrapped) {
    const data = this[this.type];
    if (data.dc.calculation in CONFIG.DND5E.abilities) return data.dc.calculation;
    if (data.dc.calculation === 'spellcasting') return this.spellcastingAbility;
    const available = availableAbilities.apply(this, [() => this.item.system.availableAbilities ?? new Set()]);
    if (!available?.size) return defaultCheckSaveAbility(this.type, data);
    if (available.size === 1) return available.first();
    return this.actor ? actorUtils.getBestAbility(this.actor, Array.from(available)) : defaultCheckSaveAbility(this.type, data);
}
function defaultCheckSaveAbility(type, data) {
    return (type === 'check' ? data.ability : data.ability.first()) ?? null;
}
async function castUse(wrapped, ...args) {
    if (!this.item.isEmbedded || this.item.pack || !this.item.isOwner || !this.item.flags.cat?.automation?.source || this.cachedSpell) return wrapped(...args);
    const spellData = await this.getCachedSpellData();
    const [spell] = spellData ? await documentUtils.createEmbeddedDocuments(this.actor, 'Item', [spellData], {cat: {linkedSpell: true}}) : [];
    if (spell) await automationUtils.updateItem(spell, {massApply: true});
    return wrapped(...args);
}
function remapConsumptionTarget(wrapped, target) {
    const remapped = wrapped(target);
    if (!this.actor || this.actor.items.has(remapped) || !target || foundry.utils.parseUuid(target)?.type === 'Item') return remapped;
    const [type, identifier] = target.includes(':') ? target.split(':', 2) : [undefined, target];
    for (const alias of constants.automations.getAliases(identifier)) {
        const item = this.actor.identifiedItems.get(alias, {type})?.first();
        if (item) return item.id;
    }
    return remapped;
}
function getPayingPactSlot(target, config) {
    if (target.type !== 'spellSlots') return;
    const {pact, ...slots} = target.actor?.system.spells ?? {};
    if (!pact?.max) return;
    const level = Math.clamp(target.resolveLevel({config}), 1, Object.keys(CONFIG.DND5E.spellLevels).length - 1);
    const {simplifiedCost} = target._resolveHintCost(config);
    if (pact.level !== level || simplifiedCost <= 0 || pact.value < simplifiedCost || slots[`spell${level}`]?.value >= simplifiedCost) return;
    return pact;
}
async function consume(wrapped, config, updates) {
    const pact = getPayingPactSlot(this, config);
    if (!pact) return await wrapped(config, updates);
    const keyPath = 'system.spells.pact.value';
    const {total} = await this.resolveCost({config, delta: {keyPath}, rolls: updates.rolls});
    updates.actor[keyPath] = Math.max(0, pact.value - total);
}
function getConsumptionLabels(wrapped, config, options) {
    const labels = wrapped(config, options);
    const pact = getPayingPactSlot(this, config);
    if (!pact) return labels;
    const {cost, pluralRule} = this._resolveHintCost(config);
    const slot = _loc(`DND5E.CONSUMPTION.Type.SpellSlot.${pluralRule}`, {level: CONFIG.DND5E.spellLevels[pact.level].toLowerCase()});
    return {...labels, hint: _loc('DND5E.CONSUMPTION.Type.SpellSlots.PromptHintDecrease', {cost, slot, available: dnd5e.utils.formatNumber(pact.value)}), warn: false};
}
const patches = [
    {path: 'dnd5e.documents.activity.AttackActivity.prototype.availableAbilities', fn: availableAbilities,   wrapType: 'MIXED'},
    {path: 'dnd5e.dataModels.activity.SaveActivityData.prototype.ability',         fn: checkSaveAbility,     wrapType: 'OVERRIDE'},
    {path: 'dnd5e.dataModels.activity.CheckActivityData.prototype.ability',        fn: checkSaveAbility,     wrapType: 'OVERRIDE'},
    {path: 'dnd5e.documents.activity.SaveActivity.prototype.prepareFinalData',     fn: prepareFinalDataSave, wrapType: 'WRAPPER'},
    {path: 'dnd5e.dataModels.activity.AttackActivityData.prototype.getAttackData', fn: getAttackData,        wrapType: 'WRAPPER'},
    {path: 'dnd5e.documents.activity.CastActivity.prototype.use',                  fn: castUse,              wrapType: 'WRAPPER'},
    {path: 'dnd5e.dataModels.activity.BaseActivityData.prototype._remapConsumptionTarget', fn: remapConsumptionTarget, wrapType: 'WRAPPER'},
    {path: 'dnd5e.dataModels.activity.ConsumptionTargetData.prototype.consume',              fn: consume,              wrapType: 'MIXED'},
    {path: 'dnd5e.dataModels.activity.ConsumptionTargetData.prototype.getConsumptionLabels', fn: getConsumptionLabels, wrapType: 'WRAPPER'}
];
function patch(enabled) {
    if (enabled) {
        for (const entry of patches) {
            Logging.addEntry(Logging.DEBUG, 'Patching: ' + entry.path, {force: true});
            libWrapper.register('cat', entry.path, entry.fn, entry.wrapType);
        }
        libWrapper.ignore_conflicts('cat', 'ddb-importer', 'dnd5e.dataModels.activity.BaseActivityData.prototype._remapConsumptionTarget');
    } else {
        for (const entry of patches) {
            Logging.addEntry(Logging.DEBUG, 'Unpatching: ' + entry.path, {force: true});
            libWrapper.unregister('cat', entry.path);
        }
    }
}
export default {
    patch
};