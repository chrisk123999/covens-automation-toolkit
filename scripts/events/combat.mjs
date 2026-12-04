import {effects, regions} from '../handlers/_module.mjs';
import {Auras, constants, Events} from '../lib/_module.mjs';
import {actorUtils, documentUtils, genericUtils, queryUtils, summonUtils} from '../utilities/_module.mjs';
function getCombatData(combat, combatant, round, turn) {
    return {inCombat: true, currentRound: round, currentTurn: turn, currentCombatantId: combatant.id, combatId: combat.id};
}
function getPrevious(combat) {
    return {
        previousCombatant: combat.combatants.get(combat.previous?.combatantId),
        previousRound: combat.previous?.round ?? -1,
        previousTurn: combat.previous?.turn ?? -1
    };
}
async function turnEnd(combat, combatant, context = {}) {
    const {round, turn} = context;
    const token = combatant?.token;
    if (!token) return;
    const combatData = getCombatData(combat, combatant, round, turn);
    await regions.processRegionActivities(token, Array.from(token.regions), constants.combatPasses.turnEnd, {combatData});
    await new Events.CombatEvent(combat, constants.combatPasses.turnEnd, token, {context, combatant, round, turn}).run();
    await Auras.turnEvent(token, constants.auraTriggers.turnEnd, {combat, round, combatantId: combatant.id});
    await effects.specialDurationTurn(token, constants.combatPasses.turnEnd, {round, turn});
    await effects.refreshDisableConditions(token.actor, {token});
}
/**
 * Roll recharge for a non-NPC combatant's spent uses.
 * @param {Combatant5e} combatant Combatant whose turn started.
 */
async function rechargeUses(combatant) {
    const mode = game.settings.get('cat', 'autoRecharge');
    const actor = combatant.actor;
    if (mode === 'no' || !actor || actor.system.isNPC || combatant.isDefeated) return;
    const message = {create: mode !== 'silent'};
    const updates = [];
    for (const item of actor.items) {
        if (item.isHidden) continue;
        const update = {};
        if (item.system.uses?.spent) genericUtils.mergeObject(update, (await item.system.uses.rollRecharge?.({apply: false}, {}, message))?.updates ?? {});
        for (const activity of item.system.activities ?? []) {
            if (!activity.uses?.spent) continue;
            const result = await activity.uses.rollRecharge?.({apply: false}, {}, message);
            if (result?.updates) genericUtils.mergeObject(update, {['system.activities.' + activity.id]: result.updates});
        }
        if (!genericUtils.isEmpty(update)) updates.push({_id: item.id, ...update});
    }
    if (updates.length) await actor.updateEmbeddedDocuments('Item', updates);
}
async function turnStart(combat, combatant, context = {}) {
    const {round, turn} = context;
    const token = combatant?.token;
    if (!token) return;
    const {previousCombatant, previousRound, previousTurn} = getPrevious(combat);
    const combatData = getCombatData(combat, combatant, round, turn);
    const linkedActors = new Set();
    await effects.refreshDisableConditions(token.actor, {token}); // enable before events
    for (const sceneToken of token.parent.tokens.filter(i => i.actor && ['npc', 'character'].includes(i.actor.type))) {
        await regions.processRegionActivities(sceneToken, Array.from(sceneToken.regions), constants.combatPasses.everyTurn, {combatData});
        if (sceneToken.actorLink) {
            if (linkedActors.has(sceneToken.actorId)) continue;
            linkedActors.add(sceneToken.actorId);
        }
        await new Events.CombatEvent(combat, constants.combatPasses.everyTurn, sceneToken, {context, combatant, round, turn, previousCombatant, previousRound, previousTurn}).run();
    }
    await regions.processRegionActivities(token, Array.from(token.regions), constants.combatPasses.turnStart, {combatData});
    await new Events.CombatEvent(combat, constants.combatPasses.turnStart, token, {context, combatant, round, turn, previousCombatant, previousRound, previousTurn}).run();
    await Auras.turnEvent(token, constants.auraTriggers.turnStart, {combat, round, combatantId: combatant.id});
    await effects.specialDurationTurn(token, constants.combatPasses.turnStart, {round, turn});
    await rechargeUses(combatant);
}
async function combatStart(combat, context = {}) {
    const {round} = context;
    const turn = combat.current.turn;
    for (const combatant of combat.combatants) {
        await new Events.CombatEvent(combat, constants.combatPasses.combatStart, combatant.token, {context, combatant, round, turn}).run();
    }
}
const preInitiativePasses = ['actor', 'nearby', 'scene', 'region', 'level', 'group', 'vehicle', 'encounter'].map(prefix => prefix + 'PreInitiative');
function bindsPreInitiative(document) {
    const flags = document?.flags?.cat;
    if (!flags) return false;
    if (flags.embeddedMacros) return true;
    return (flags.macros?.combat ?? []).some(entry => preInitiativePasses.some(pass => constants.macros.getFnMacros(entry.source, entry.rules, entry.identifier, 'combat', pass)));
}
function hasPreInitiative(combat) {
    const scene = combat.scene ?? canvas.scene;
    if (!scene) return false;
    if ([scene, ...scene.regions, ...scene.levels].some(bindsPreInitiative)) return true;
    return scene.tokens.some(token => {
        const actor = token.actor;
        if (bindsPreInitiative(token)) return true;
        if (!actor) return false;
        if ([actor, ...actorUtils.getGroups(actor), ...actorUtils.getEffects(actor, {includeItemEffects: true})].some(bindsPreInitiative)) return true;
        return actor.items.some(item => bindsPreInitiative(item) || item.system.activities?.some(bindsPreInitiative));
    });
}
async function preInitiative(combat, combatant, token) {
    await new Events.CombatEvent(combat, constants.combatPasses.preInitiative, token, {combatant}).run();
}
async function deleteCombat(combat, updates, context) {
    const currentTurn = combat.current.turn;
    const currentRound = combat.current.round;
    const {previousCombatant, previousRound, previousTurn} = getPrevious(combat);
    for (const combatant of combat.combatants) {
        await new Events.CombatEvent(combat, constants.combatPasses.combatEnd, combatant.token, {context, combatant, round: currentRound, turn: currentTurn, previousCombatant, previousRound, previousTurn}).run();
    }
}
function preUpdateCombat(combat, updates) {
    if (!Array.isArray(updates.combatants)) return;
    const combatantUpdates = new Map(updates.combatants.map(update => [update._id, update]));
    const followsCounts = new Map();
    for (const combatant of combat.combatants) {
        const summonData = summonUtils.getSummonData(combatant.actor);
        if (summonData?.initiative !== 'follows') continue;
        const update = combatantUpdates.get(combatant.id);
        const ownerCombatant = summonData.owner ? combat.getCombatantsByActor(summonData.owner)[0] : undefined;
        if (!update || !ownerCombatant) continue;
        const ownerInitiative = combatantUpdates.get(ownerCombatant.id)?.initiative ?? ownerCombatant.initiative;
        if (ownerInitiative === null || ownerInitiative === undefined) continue;
        const followsCount = (followsCounts.get(ownerCombatant.id) ?? 0) + 1;
        followsCounts.set(ownerCombatant.id, followsCount);
        update.initiative = ownerInitiative - (followsCount * 0.001);
    }
}
function preUpdateCombatant(combatant, updates, context, userId) {
    if (('initiative' in updates) && combatant.initiative === null) genericUtils.setProperty(context, 'cat.isFirstInitiativeRoll', true);
}
async function updateCombatant(combatant, updates, context, userId) {
    if (!queryUtils.isTheGM()) return;
    if (!context.cat?.isFirstInitiativeRoll) return;
    if (!('initiative' in updates)) return;
    if (!combatant.actor) return;
    await constants.summons.ownerInitiative(combatant.actor);
    if (game.settings.get('cat', 'updateCompanionInitiative')) await companionInitiative(combatant);
}
async function companionInitiative(combatant) {
    if (combatant.actor.type !== 'character') return;
    const owners = game.users.filter(user => !user.isGM && combatant.actor.testUserPermission(user, 'OWNER'));
    if (!owners.length) return;
    const isCompanion = other => {
        if (other.initiative !== null || !other.actor || other.actor.type === 'character') return false;
        if (summonUtils.getSummonData(other.actor)) return false;
        return owners.some(user => other.actor.testUserPermission(user, 'OWNER'));
    };
    const updates = combatant.combat.combatants.filter(isCompanion).map(other => ({_id: other.id, initiative: combatant.initiative - 0.01}));
    if (updates.length) await documentUtils.updateEmbeddedDocuments(combatant.combat, 'Combatant', updates);
}
export default {
    turnEnd,
    turnStart,
    combatStart,
    preInitiative,
    hasPreInitiative,
    preUpdateCombat,
    deleteCombat,
    preUpdateCombatant,
    updateCombatant
};
