/**
 * Activity reads and data copies: save DCs, cast data, conditions, damage, ranges, durations and consumption.
 * @module
 */
import {actorUtils, distanceUtils, documentUtils, effectUtils, genericUtils, itemUtils, rollUtils} from './_module.mjs';
/** @import {EffectDurationData} from '@client/documents/_types.mjs' */

/**
 * The activity's save DC. Activities other than saves use the DC of the actor's ability for the activity, and `10` when
 * the activity has no ability.
 * @param {Activity} activity  Activity to read from.
 * @returns {number}
 * @example
 * const saveDC = activityUtils.getSaveDC(workflow.activity);
 */
function getSaveDC(activity) {
    if (activity.type === 'save') return activity.save.dc.value;
    return activity.actor.system.abilities[activity.ability]?.dc ?? 10;
}

/**
 * The cast data stashed on the activity. Cast and base level are `-1` when nothing is stashed, and the save DC comes
 * from {@link getSaveDC}.
 * @param {Activity} activity  Activity to read from.
 * @returns {{castLevel: number, baseLevel: number, saveDC: number, school: string|undefined}}
 * @example
 * const {castLevel, baseLevel} = activityUtils.getSavedCastData(activity);
 */
function getSavedCastData(activity) {
    return {
        castLevel: activity.flags.cat?.castData?.castLevel ?? -1,
        baseLevel: activity.flags.cat?.castData?.baseLevel ?? -1,
        saveDC: getSaveDC(activity),
        school: activity.flags.cat?.castData?.school
    };
}

/**
 * The status effect ids this activity can apply. Covers the conditions in its effects, midi-qol's activity statuses,
 * and the conditions of its linked `otherActivity`.
 * @param {Activity} activity  Activity to read from.
 * @returns {Set<string>}
 * @example
 * if (activityUtils.getConditions(workflow.activity).has('frightened')) return;
 */
function getConditions(activity) {
    return new Set([...getEffectConditions(activity), ...activity.midiProperties.statuses.map(status => status.id), ...(activity.otherActivity ? getConditions(activity.otherActivity) : [])]);
}
/**
 * Status effect IDs conveyed by this activity's own effects.
 * @param {Activity} activity  Activity to read from.
 * @returns {Set<string>}
 */
function getEffectConditions(activity) {
    const conditions = new Set();
    activity.effects.forEach(i => {
        const effect = activity.item.effects.get(i._id);
        if (!effect) return;
        effectUtils.getConditions(effect).forEach(j => conditions.add(j));
    });
    return conditions;
}

/**
 * @typedef {object} DamageData
 * @property {number|string} [number]        The number of dice to roll
 * @property {number|string} [denomination]  How many faces on the dice
 * @property {number|string} [bonus]         What bonus to add to the roll
 */

/**
 * Copy the activity's data with one damage or healing part replaced. A formula string, or a part that already uses a
 * custom formula, is written as a custom formula. When the activity only includes the item's base damage, that base
 * becomes a real part with `@mod` and the item's magical bonus added. Otherwise a missing part at `specificIndex` is
 * added.
 * @param {Activity} activity               Activity to copy.
 * @param {string|DamageData} formulaOrObj  New formula, or new dice and bonus.
 * @param {object} [options]                Additional options.
 * @param {string[]} [options.types]        New damage or healing types. The existing types are kept when empty.
 * @param {number} [options.specificIndex]  Index of the damage part to replace. Defaults to `0`.
 * @returns {object}                        Activity data, for {@link syntheticActivity} or a synthetic roll.
 * @example
 * const activityData = activityUtils.getDamageModifiedActivityData(activity, '2d8', {types: ['radiant']});
 */
function getDamageModifiedActivityData(activity, formulaOrObj, {types = [], specificIndex = 0} = {}) {
    const activityData = activity.toObject();
    const isHeal = activityData.type === 'heal';
    const isFormula = foundry.utils.getType(formulaOrObj) !== 'Object';
    const magicalBonus = activity.item?.system?.magicAvailable ? activity.item.system.magicalBonus || '' : '';
    let formula, number, denomination, bonus;
    if (isFormula) {
        formula = formulaOrObj;
    } else {
        number = formulaOrObj.number;
        denomination = formulaOrObj.denomination;
        bonus = formulaOrObj.bonus ?? '';
        formula = '';
        if (number && denomination) formula += number + 'd' + denomination;
        if (bonus) formula += ' + ' + bonus;
    }
    if (isHeal) {
        const isCustom = activityData.healing.custom.enabled;
        if (isCustom || isFormula) {
            if (formula?.toString()?.length) activityData.healing.custom = {
                enabled: true,
                formula: formula.toString()
            };
        } else {
            activityData.healing.number = number;
            activityData.healing.denomination = denomination;
            activityData.healing.bonus = bonus;
        }
        if (types.length) activityData.healing.types = types;
    } else {
        if (activityData.damage.includeBase && !activityData.damage.parts[specificIndex]) {
            activityData.damage.includeBase = false;
            const base = activity.item?.system?.damage?.base ?? {};
            const baseBonus = isFormula ? (base.bonus ?? '') : (bonus ?? '');
            activityData.damage.parts[specificIndex] = {
                number: number ?? base.number,
                denomination: denomination ?? base.denomination,
                bonus: [baseBonus, '@mod', magicalBonus].filter(Boolean).join(' + ')
            };
        }
        else if (activityData.damage.parts[specificIndex]) {
            const isCustom = activityData.damage.parts[specificIndex].custom.enabled;
            if (isCustom || isFormula) {
                if (formula?.toString()?.length) activityData.damage.parts[specificIndex].custom = {
                    enabled: true,
                    formula: formula.toString()
                };
            } else {
                activityData.damage.parts[specificIndex].number = number;
                activityData.damage.parts[specificIndex].denomination = denomination;
                activityData.damage.parts[specificIndex].bonus = bonus;
            }
        }
        else {
            activityData.damage.parts[specificIndex] = isFormula ? {custom: {enabled: true, formula: formula.toString()}} : {number, denomination, bonus};
        }
        if (types.length) activityData.damage.parts[specificIndex].types = types;
    }
    return activityData;
}

/**
 * Copy the activity's data with one consumption target's amount replaced.
 * @param {Activity} activity               Activity to copy.
 * @param {number|string} value             New amount, stored as a string.
 * @param {object} [options]                Additional options.
 * @param {number} [options.specificIndex]  Index of the consumption target to replace. Defaults to `0`.
 * @returns {object|undefined}              Activity data. Undefined when the activity has no consumption target at that
 *                                          index.
 * @example
 * const activityData = activityUtils.getConsumptionModifiedActivityData(activity, 2);
 */
function getConsumptionModifiedActivityData(activity, value, {specificIndex = 0} = {}) {
    const activityData = activity.toObject();
    if (!activityData.consumption?.targets?.[specificIndex]) return;
    activityData.consumption.targets[specificIndex].value = String(value);
    return activityData;
}

/**
 * Copy the activity's data with its save DC replaced by a flat formula.
 * @param {Activity} activity   Activity to copy.
 * @param {number|string} dc    New save DC.
 * @returns {object|undefined}  Activity data. Undefined when the activity has no save.
 * @example
 * const activityData = activityUtils.getSaveDCModifiedActivityData(activity, itemUtils.getSaveDC(item));
 */
function getSaveDCModifiedActivityData(activity, dc) {
    const activityData = activity.toObject();
    if (!activityData.save) return;
    activityData.save.dc = {calculation: '', formula: String(dc)};
    return activityData;
}

/**
 * Copy the activity's data with its check DC replaced by a flat formula.
 * @param {Activity} activity   Activity to copy.
 * @param {number|string} dc    New check DC.
 * @returns {object|undefined}  Activity data. Undefined when the activity has no check.
 * @example
 * const activityData = activityUtils.getCheckDCModifiedActivityData(activity, 15);
 */
function getCheckDCModifiedActivityData(activity, dc) {
    const activityData = activity.toObject();
    if (!activityData.check) return;
    activityData.check.dc = {calculation: '', formula: String(dc)};
    return activityData;
}

/**
 * Build an in-memory activity from activity data, on an in-memory copy of the item. The item itself is not changed.
 * @param {object} activityData  Activity data. Its `_id` decides which activity it adds or replaces.
 * @param {Item} item            Item the activity belongs to.
 * @returns {Activity}
 * @example
 * const activityData = activityUtils.getDamageModifiedActivityData(activity, '3d6');
 * const synthetic = activityUtils.syntheticActivity(activityData, activity.item);
 */
function syntheticActivity(activityData, item) {
    const itemData = item.toObject();
    itemData.system.activities[activityData._id] = activityData;
    const newItem = itemUtils.syntheticItem(itemData, item.actor);
    return newItem.system.activities.get(activityData._id);
}

/**
 * The activity's duration as effect duration data, from the system's `getEffectData`.
 * @param {Activity} activity  Activity to read from.
 * @returns {EffectDurationData}
 * @example
 * const effectData = documentUtils.getEffectData(item, {id: effectId, duration: activityUtils.getEffectDuration(workflow.activity)});
 */
function getEffectDuration(activity) {
    return activity.duration.getEffectData();
}

/**
 * The activity's duration in seconds, converted with {@link effectUtils.durationToSeconds}. Undefined for open-ended
 * durations.
 * @param {Activity} activity  Activity to read from.
 * @returns {number|undefined}
 * @example
 * activityUtils.getDuration(activity); // 60 for a 1 minute duration
 */
function getDuration(activity) {
    return effectUtils.durationToSeconds(getEffectDuration(activity));
}

/**
 * The activity's maximum range in feet. Feet and meter ranges use midi-qol's range check, which prefers the long range.
 * Touch ranges use the item's reach. Undefined for units that aren't lengths, such as `self`.
 * @param {Activity} activity              Activity to read from.
 * @param {object} [options]               Additional options.
 * @param {TokenDocument} [options.token]  Token measuring from. Defaults to the activity's actor.
 * @returns {number|undefined}
 * @example
 * const range = activityUtils.getRange(activity, {token: workflow.token.document});
 */
function getRange(activity, {token} = {}) {
    const {value, units} = activity.range ?? {};
    if (units === 'touch') return itemUtils.getRange(activity.item).reach;
    if (['ft', 'm'].includes(units)) {
        const {range, longRange} = MidiQOL.checkActivityRange(activity, token ?? activity.actor, [], false);
        if (range !== undefined) return distanceUtils.lengthToFeet(longRange || range, units);
    }
    return distanceUtils.lengthToFeet(value, units);
}
/**
 * The size of the activity's area in feet. Undefined when the activity has no area.
 * @param {Activity} activity  Activity to read from.
 * @returns {number|undefined}
 * @example
 * activityUtils.getTemplateSize(activity); // 20 for a 20 ft radius sphere
 */
function getTemplateSize(activity) {
    const {size, units} = activity.target?.template ?? {};
    return distanceUtils.lengthToFeet(size, units);
}

/**
 * The ids of the items whose uses this activity consumes.
 * @param {Activity} activity  Activity to read from.
 * @returns {Set<string>}
 * @example
 * const usesItem = actor.items.get(activityUtils.getDependencies(activity).first());
 */
function getDependencies(activity) {
    const dependencies = new Set();
    const targets = activity.consumption?.targets ?? [];
    targets.forEach(target => {
        if (target.type === 'itemUses' && target.target) dependencies.add(target.target);
    });
    return dependencies;
}

/**
 * The identifiers of the items whose uses this activity consumes.
 * @param {Activity} activity  Activity to read from.
 * @returns {string[]}         Items that cannot be found give `undefined`.
 * @example
 * if (activityUtils.getConsumedIdentifiers(activity).includes('channel-divinity')) return;
 */
function getConsumedIdentifiers(activity) {
    return (activity.consumption?.targets ?? []).filter(target => target.type === 'itemUses').map(target => {
        if (!target.target) return documentUtils.getIdentifier(activity.item);
        if (target.target.includes(':')) return target.target.split(':')[1];
        const item = activity.actor?.items.get(target.target);
        return item && documentUtils.getIdentifier(item);
    });
}

/**
 * The uses this activity restores through consumption targets with a negative cost. Only item uses and spell slots are
 * returned.
 * @param {Activity} activity                             Activity to read from.
 * @returns {{document: Item5e|Actor5e, uses: object}[]}  Item uses resolve to the item, spell slots to the actor and
 *                                                        its slot data.
 * @example
 * const [{document, uses}] = activityUtils.getRecoveryPools(activity);
 */
function getRecoveryPools(activity) {
    const targets = activity.consumption?.targets ?? [];
    return targets.filter(target => target.resolveCost({evaluate: false}).evaluateSync({minimize: true, strict: false}).total < 0).map(target => {
        if (target.type === 'itemUses') {
            const item = target.target ? activity.actor?.items.get(target.target) : activity.item;
            if (item) return {document: item, uses: item.system.uses};
        } else if (target.type === 'spellSlots') {
            const slots = activity.actor?.system.spells?.[CONFIG.DND5E.spellcasting.spell.getSpellSlotKey(target.resolveLevel())];
            if (slots) return {document: activity.actor, uses: slots};
        }
    }).filter(Boolean);
}

/**
 * Whether the activity still uses its type's default icon.
 * @param {dnd5e.documents.activity.Activity} activity  Activity to read from.
 * @returns {boolean}
 */
function hasDefaultIcon(activity) {
    return activity.img === activity.constructor.metadata.img;
}

/**
 * Whether the activity still uses its type's default name.
 * @param {dnd5e.documents.activity.Activity} activity  Activity to read from.
 * @returns {boolean}
 */
function hasDefaultName(activity) {
    return activity.name === _loc(activity.constructor.metadata.title);
}

/**
 * The damage rolls the activity would produce, before any workflow changes. By default like dice terms are combined and
 * a leading `+` is dropped.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity  Activity to read from.
 * @param {object} [options]                                     Additional options.
 * @param {'oneHanded'|'twoHanded'|'offhand'|'ranged'|'thrown'|'thrown-offhand'} [options.attackMode]
 *                                                               A key from `CONFIG.DND5E.attackModes`.
 * @param {number} [options.scaling]                             Scaling steps applied before the damage is read.
 *                                                               Defaults to `0`.
 * @param {boolean} [options.simplify]                           Combine like dice terms, respecting damage type and
 *                                                               properties. Defaults to `true`.
 * @returns {dnd5e.dice.DamageRoll[]}                            Unevaluated damage rolls.
 * @example
 * const formula = activityUtils.getDefaultDamageRolls(activity, {attackMode: 'twoHanded'})[0]?.formula;
 */
function getDefaultDamageRolls(activity, {attackMode, scaling = 0, simplify = true} = {}) {
    const data = activity.getDamageConfig({attackMode, scaling}).rolls;
    if (!simplify) return data.map(d => CONFIG.Dice.DamageRoll.fromConfig(d, {}));
    const rolls = dnd5e.dice.aggregateDamageRolls(data.map(d => {
        const formula = dnd5e.dice.simplifyRollFormula(Roll.replaceFormulaData(d.parts.join(' + '), d.data));
        return new CONFIG.Dice.DamageRoll(formula, d.data, d.options);
    }), {respectProperties: true});
    rolls.forEach(r => {
        if (!(r.terms[0] instanceof foundry.dice.terms.OperatorTerm)) return;
        if (r.terms[0].operator !== '+') return;
        r.terms.shift();
        r.resetFormula();
    });
    return rolls;
}

/**
 * The damage or healing formula at a scaling step.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity
 * @param {number} scaling  Steps above the unscaled use.
 * @returns {string}
 * @example
 * const formula = activityUtils.getScaledFormula(activity, 2);
 */
function getScaledFormula(activity, scaling) {
    return getDefaultDamageRolls(getScaledActivity(activity, scaling), {scaling}).map(roll => roll.formula).join(' + ');
}
/**
 * A copy of an activity at a scaling step, so `@scaling` resolves in its formulas.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity
 * @param {number} scaling  Steps above the unscaled use.
 * @returns {dnd5e.dataModels.activity.BaseActivityData}
 * @example
 * const rollData = activityUtils.getScaledActivity(activity, 2).getRollData();
 */
function getScaledActivity(activity, scaling) {
    const item = activity.item.clone({'flags.dnd5e.scaling': scaling}, {keepId: true});
    return item.system.activities.get(activity.id);
}
/**
 * The consumption targets of an activity at a scaling step.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity
 * @param {number} scaling  Steps above the unscaled use.
 * @returns {dnd5e.dataModels.activity.ConsumptionTargetData[]}
 * @example
 * const {hint} = activityUtils.getScaledTargets(activity, 2)[0].getConsumptionLabels({scaling: 2}, {consumed: true});
 */
function getScaledTargets(activity, scaling) {
    const {targets} = activity.consumption;
    const usesScaling = targets.some(target => [target.value, target.target, target.scaling.formula].some(formula => formula?.includes('@scaling')));
    return usesScaling ? getScaledActivity(activity, scaling).consumption.targets : targets;
}

/**
 * Point a cast activity at a different copy of its spell, by updating `spell.uuid` through
 * {@link documentUtils.update}.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity  Cast activity to update.
 * @param {foundry.documents.Item} spell                         Spell the activity should cast.
 * @returns {Promise<foundry.abstract.Document|undefined>}
 * @example
 * await activityUtils.correctSpellLink(castActivity, actor.items.getName('Fireball'));
 */
async function correctSpellLink(activity, spell) {
    return await documentUtils.update(activity, {'spell.uuid': spell.uuid});
}

/**
 * Whether the actor can pay every consumption cost on the activity. Activities without costs return true.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity  Activity to check.
 * @param {number} [scaling]                                     Scaling steps to check the costs at.
 * @returns {boolean}
 * @example
 * if (!activityUtils.checkCosts(activity)) return;
 */
function checkCosts(activity, scaling) {
    return !activity.consumption.targets.some(c => c.getConsumptionLabels({scaling}, {consume: true}).warn);
}
/**
 * How much of a consumption target's resource an actor has left.
 * @param {dnd5e.dataModels.activity.ConsumptionTargetData} consumption
 * @param {object} options
 * @param {Actor5e} options.actor
 * @param {number} [options.scaling]  Scaling steps, for the spell slot level.
 * @returns {{key: string|undefined, available: number}}
 * @example
 * const {available} = activityUtils.getAvailableResource(activity.consumption.targets[0], {actor});
 */
function getAvailableResource(consumption, {actor, scaling = 0}) {
    switch (consumption.type) {
        case 'activityUses':
            return {key: consumption.activity?.uuid, available: consumption.activity?.uses.value ?? 0};
        case 'attribute':
            return {key: consumption.target, available: genericUtils.getProperty(actor.system, consumption.target) ?? 0};
        case 'hitDice': {
            const hd = actor.system.attributes?.hd;
            if (['smallest', 'largest'].includes(consumption.target)) return {key: hd?.[consumption.target + 'Available'], available: hd?.value ?? 0};
            return {key: consumption.target, available: hd?.bySize?.[consumption.target] ?? 0};
        }
        case 'itemUses': {
            const item = actor.items.get(consumption.target) ?? consumption.item;
            return {key: item?.uuid, available: item?.system.uses?.value ?? 0};
        }
        case 'material': {
            const item = actor.items.get(consumption.target);
            return {key: item?.uuid, available: item?.system.quantity ?? 0};
        }
        case 'spellSlots': {
            const level = Math.clamp(consumption.resolveLevel({config: {scaling}}), 1, Object.keys(CONFIG.DND5E.spellLevels).length - 1);
            return {key: `spell${level}`, available: actorUtils.getAvailableSpellSlots(actor, level)};
        }
    }
    return {key: undefined, available: 0};
}
/**
 * The highest scaling value an actor can pay for, or Infinity when nothing limits it.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity
 * @param {object} [options]
 * @param {Actor5e} [options.actor]  Defaults to the activity's actor.
 * @returns {number}
 * @example
 * const max = activityUtils.getMaxScaling(activity);
 */
function getMaxScaling(activity, {actor = activity.actor} = {}) {
    if (!activity.canScale) return 0;
    let value = Infinity;
    if (activity.consumption.scaling.max) {
        const max = rollUtils.rollDiceSync(activity.consumption.scaling.max, {document: activity})?.total;
        if (max !== undefined) value = max;
    }
    if (activity.isSpell) {
        const highest = Object.values(actor.system.spells).reduce((max, spell) => spell.max && spell.value ? Math.max(spell.level, max) : max, -1);
        value = activity.item.system.linkedActivity ? 0 : Math.min(value, Math.max(highest - activity.item.system.level + 1, 0));
    }
    for (const target of activity.consumption.targets) {
        if (target.combatOnly && !actor.inCombat) continue;
        const baseCost = target._resolveHintCost({scaling: 0}).simplifiedCost;
        if (target.type === 'spellSlots' && target.scaling.mode === 'level') {
            const baseLevel = target.resolveLevel({config: {scaling: 0}});
            const stepLevel = target.resolveLevel({config: {scaling: 1}}) - baseLevel;
            const highest = Math.max(0, ...Object.values(actor.system.spells ?? {}).filter(slot => baseCost > 0 ? slot.value : slot.max).map(slot => slot.level));
            if (stepLevel > 0) value = Math.min(value, Math.max(0, Math.floor((highest - baseLevel) / stepLevel) + 1));
            continue;
        }
        const stepCost = target._resolveHintCost({scaling: 1}).simplifiedCost - baseCost;
        if (stepCost <= 0) continue;
        const {available} = getAvailableResource(target, {actor});
        const limit = Math.max(0, Math.floor((available - baseCost) / stepCost));
        if (limit === 0) return 0;
        value = Math.min(value, limit + 1);
    }
    return value;
}
/**
 * The resources an activity spends by default.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity
 * @returns {{spellSlot: boolean, resources: number[]}}  Whether a spell slot is spent, and the indexes of the consumption targets.
 * @example
 * const {resources} = activityUtils.getDefaultConsumption(activity);
 */
function getDefaultConsumption(activity) {
    const resources = [...activity.consumption.targets.entries()].filter(([, target]) => !target.combatOnly || activity.actor.inCombat).map(([index]) => index);
    return {spellSlot: activity.requiresSpellSlot && activity.consumption.spellSlot, resources};
}
/**
 * The scaling choices for an activity.
 * @param {dnd5e.dataModels.activity.BaseActivityData} activity
 * @param {object} [options]
 * @param {{spellSlot: boolean, resources: number[]}} [options.consume]  Resources being spent. Others don't limit a spell's choices.
 * @returns {{scaling: number, label: string, hint: string, slot?: string, level?: number, image?: string, disabled?: boolean, available?: number}[]}
 * @example
 * const affordable = activityUtils.getScalingOptions(activity).filter(option => !option.disabled);
 */
function getScalingOptions(activity, {consume = getDefaultConsumption(activity)} = {}) {
    const {level: baseLevel, linkedActivity} = activity.item.system;
    if (!activity.canScale || linkedActivity) return [];
    const targets = consume.resources.map(index => activity.consumption.targets[index]);
    const getTargets = scaling => {
        const scaled = getScaledTargets(activity, scaling);
        return consume.resources.map(index => scaled[index]);
    };
    const getCosts = scaling => {
        const scaledTargets = getTargets(scaling);
        const labels = scaledTargets.map(target => target.getConsumptionLabels({scaling}, {consumed: true}));
        return {
            scaledTargets,
            canPay: !labels.some(({warn}) => warn),
            hint: labels.map(({hint}) => hint).filter(Boolean).join(' ').replace(/<[^>]+>/g, '')
        };
    };
    if (activity.requiresSpellSlot) {
        return Object.entries(activity.actor.system.spells ?? {})
            .filter(([, {level, max}]) => max > 0 && level >= baseLevel)
            .sort(([, a], [, b]) => a.level - b.level)
            .map(([slot, {level, value, label}]) => {
                const scaling = level - baseLevel;
                const {canPay, hint} = getCosts(scaling);
                return {
                    scaling,
                    slot,
                    level,
                    disabled: (consume.spellSlot && value < 1) || !canPay,
                    label: slot === 'pact' ? `${label} (${level.ordinalString()})` : label,
                    hint,
                    image: `systems/dnd5e/icons/spell-tiers/spell${level}.webp`
                };
            });
    }
    const maxScaling = getMaxScaling(activity) || 1;
    if (maxScaling === Infinity) return [];
    const spendsUses = targets.length === 1 && ['itemUses', 'activityUses'].includes(targets[0].type);
    const available = spendsUses ? getAvailableResource(targets[0], {actor: activity.actor}).available : undefined;
    return Array.from({length: maxScaling}, (_, scaling) => {
        const {scaledTargets, canPay, hint} = getCosts(scaling);
        if (!canPay) return;
        if (!spendsUses) return {scaling, label: String(scaling + 1), hint};
        const {cost, pluralRule} = scaledTargets[0]._resolveHintCost({scaling});
        return {scaling, available, label: `${cost} ${_loc('DND5E.CONSUMPTION.Type.Use.' + pluralRule)}`, hint: ''};
    }).filter(Boolean);
}
export default {
    getSaveDC,
    getSavedCastData,
    getConditions,
    getDamageModifiedActivityData,
    getConsumptionModifiedActivityData,
    getSaveDCModifiedActivityData,
    getCheckDCModifiedActivityData,
    syntheticActivity,
    getEffectDuration,
    getDuration,
    getRange,
    getTemplateSize,
    getDependencies,
    getConsumedIdentifiers,
    getRecoveryPools,
    hasDefaultIcon,
    hasDefaultName,
    getDefaultDamageRolls,
    correctSpellLink,
    checkCosts,
    getAvailableResource,
    getMaxScaling,
    getDefaultConsumption,
    getScalingOptions,
    getScaledFormula,
    getScaledActivity,
    getScaledTargets
};
