import {dialogUtils, documentUtils, rollUtils, workflowUtils} from '../utilities/_module.mjs';
function available(actor) {
    return game.settings.get('cat', 'heroicInspiration') && !!actor?.system.attributes?.inspiration;
}
async function selectDie(rolls, content) {
    const selection = await dialogUtils.selectDie(rolls, _loc('CAT.HeroicInspiration.Name'), content, {buttons: 'yesNo'});
    return selection?.length ? selection : undefined;
}
async function spend(actor) {
    await documentUtils.update(actor, {'system.attributes.inspiration': false});
}
/**
 * Offer to spend Heroic Inspiration to reroll a die of the workflow's attack roll.
 * @param {MidiQOL.Workflow} workflow The workflow that rolled the attack.
 */
async function attack(workflow) {
    if (!workflow.attackRoll || !available(workflow.actor)) return;
    const selection = await selectDie([workflow.attackRoll], _loc('CAT.HeroicInspiration.Total', {total: workflow.attackRoll.total}));
    if (!selection) return;
    await rollUtils.rerollDice([workflow.attackRoll], selection, 'replace');
    await workflowUtils.setAttackRoll(workflow, workflow.attackRoll);
    await spend(workflow.actor);
}
/**
 * Offer to spend Heroic Inspiration to reroll a die of the workflow's damage rolls.
 * @param {MidiQOL.Workflow} workflow The workflow that rolled the damage.
 */
async function damage(workflow) {
    if (!workflow.damageRolls?.length || !available(workflow.actor)) return;
    const selection = await selectDie(workflow.damageRolls, _loc('CAT.HeroicInspiration.Use'));
    if (!selection) return;
    await workflowUtils.rerollDamageDice(workflow, selection, workflow.item);
    await spend(workflow.actor);
}
/**
 * Offer to spend Heroic Inspiration to reroll a die of a save, check, skill or tool roll.
 * @param {Actor5e} actor The actor that rolled.
 * @param {foundry.dice.Roll} roll The evaluated roll, changed in place.
 */
async function roll(actor, roll) {
    if (!available(actor)) return;
    const selection = await selectDie([roll], _loc('CAT.HeroicInspiration.Total', {total: roll.total}));
    if (!selection) return;
    await rollUtils.rerollDice([roll], selection, 'replace');
    await spend(actor);
}
export default {
    attack,
    damage,
    roll
};
