import {actorUtils, dialogUtils, documentUtils, queryUtils, tokenUtils, workflowUtils} from '../utilities/_module.mjs';
function isLegendary(activity, available) {
    return activity.activation?.type === 'legendary' && (activity.activation.value ?? 1) <= available;
}
function getActions(actor) {
    const available = actor.system.resources.legact.value;
    return actor.items.filter(item => item.system.activities?.some(activity => isLegendary(activity, available)));
}
function getState(combat) {
    const {round, turn} = combat.current;
    const state = combat.flags.cat?.legendaryActions;
    return state?.round === round && state?.turn === turn ? state : {round, turn, used: []};
}
/**
 * Hold the turn change while a creature other than the current combatant can still take a legendary action.
 * @param {Combat} combat The combat being updated.
 * @param {object} updates The changes to the combat.
 * @param {object} options The update options.
 * @returns {boolean|void} False to stop the turn change while the Gamemaster is asked.
 */
function preUpdateCombat(combat, updates, options) {
    if (!game.settings.get('cat', 'legendaryActionsPrompt') || options.direction !== 1 || !combat.started) return;
    const state = getState(combat);
    if (state.prompted) return;
    const actors = combat.combatants.filter(combatant => {
        if (combatant.id === combat.current.combatantId || combatant.defeated || combatant.token?.disposition === CONST.TOKEN_DISPOSITIONS.NEUTRAL) return false;
        const actor = combatant.actor;
        return actor?.system.resources?.legact?.value && !state.used.includes(actor.uuid) && getActions(actor).length;
    }).map(combatant => combatant.actor);
    if (!actors.length) return;
    prompt(combat, actors, state);
    return false;
}
async function selectTargets(item, userId) {
    const activity = item.system.activities.find(activity => activity.activation?.type === 'legendary');
    const hostile = ['attack', 'save'].includes(activity.type);
    if ((!hostile && !activity.target?.affects?.count) || activity.target?.template?.count) return [];
    const token = actorUtils.getFirstToken(item.actor);
    if (!token) return [];
    const range = activity.range?.reach ?? activity.range?.value ?? 5;
    const nearby = tokenUtils.findNearby(token, range, {disposition: hostile ? 'enemy' : 'all', includeIncapacitated: false});
    if (nearby.length < 2) return nearby;
    const selection = await dialogUtils.selectTargetDialog(_loc('CAT.LegendaryActions.Title'), _loc('CAT.LegendaryActions.Target', {item: item.name, actor: item.actor.name}), nearby, {userId});
    return selection?.result ? [selection.result] : undefined;
}
async function prompt(combat, actors, state) {
    await documentUtils.setFlag(combat, 'cat', 'legendaryActions', {...state, prompted: true});
    const userId = queryUtils.gmID();
    for (const actor of actors) {
        const {value, max} = actor.system.resources.legact;
        const item = await dialogUtils.selectDocumentDialog(_loc('CAT.LegendaryActions.Title'), _loc('CAT.LegendaryActions.Content', {actor: actor.name, value, max}), getActions(actor), {userId, sort: 'alphabetical'});
        if (!item) continue;
        const targets = await selectTargets(item, userId);
        if (!targets) continue;
        await workflowUtils.completeItemUse(item, targets, {userId, options: {workflowOptions: {notReaction: true}}});
    }
    await combat.nextTurn();
}
/**
 * Record that an actor spent a legendary action this turn, so the prompt skips it.
 * @param {Actor5e} actor The actor whose legendary actions changed.
 */
async function track(actor) {
    const combat = game.combat;
    if (!game.settings.get('cat', 'legendaryActionsPrompt') || !combat?.started || !combat.getCombatantsByActor(actor).length) return;
    const state = getState(combat);
    if (state.used.includes(actor.uuid)) return;
    await documentUtils.setFlag(combat, 'cat', 'legendaryActions', {...state, used: [...state.used, actor.uuid]});
}
export default {
    preUpdateCombat,
    track
};
