import {regionUtils, workflowUtils} from '../utilities/_module.mjs';
function crossedRegions(workflow, target, mode) {
    const sourceToken = workflow.token.document;
    return sourceToken.parent.regions.filter(region => region.flags.cat?.rangedAttacks === mode && regionUtils.isBetweenTokens(region, sourceToken, target));
}
function isRangedWeaponAttack(workflow) {
    return !!workflow.token && !!workflow.targets.count && workflowUtils.isAttackType(workflow, 'rangedWeaponAttack');
}
/**
 * Impose disadvantage on ranged weapon attacks passing through regions with `flags.cat.rangedAttacks` set to `disadvantage`.
 * @param {MidiQOL.Workflow} workflow Workflow in progress.
 */
function config(workflow) {
    if (!isRangedWeaponAttack(workflow)) return;
    workflow.targets.documents.forEach(target => crossedRegions(workflow, target, 'disadvantage').forEach(region => workflow.tracker.disadvantage.add(region.id, region.name)));
}
/**
 * Make ranged weapon attacks passing through regions with `flags.cat.rangedAttacks` set to `miss` miss their target, and show the miss on the chat card.
 * @param {MidiQOL.Workflow} workflow Workflow in progress.
 */
function hitsChecked(workflow) {
    if (!isRangedWeaponAttack(workflow)) return;
    const stopped = workflow.hitTargets.documents.filter(target => crossedRegions(workflow, target, 'miss').length);
    if (!stopped.length) return;
    stopped.forEach(target => {
        workflow.hitTargets.delete(target);
        Object.assign(workflow.hitDisplayData[target.uuid] ?? {}, {isHit: false, hitClass: 'failure', hitSymbol: 'fa-xmark'});
    });
    if (workflow.hitTargets.count) return;
    const roll = workflow.attackRoll;
    delete roll.options.target;
    roll.dice.forEach(die => delete die.options.target);
    workflow.attackRoll = roll;
}
export default {
    config,
    hitsChecked
};
