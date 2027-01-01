import {effects, manualRolls, regions, weapon} from '../handlers/_module.mjs';
import {diceSoNice, gambitsPremades} from '../integration/_modules.mjs';
import {constants, Events} from '../lib/_module.mjs';
import {heroicInspiration, optionalBonus, regionAttacks, regionDamage, regionVisibility} from '../mechanics/_module.mjs';
import {actorUtils, documentUtils, effectUtils, genericUtils, workflowUtils} from '../utilities/_module.mjs';
async function preTargeting({activity, token, config, dialog, message}) {
    if (config?.workflow && activity.actor) workflowUtils.setWorkflowProperty(config.workflow, 'usedBefore', {bonus: MidiQOL.hasUsedBonusAction(activity.actor), reaction: MidiQOL.hasUsedReaction(activity.actor)});
    const castTarget = activity.item.flags.dnd5e?.cachedFor && activity.item.system.linkedActivity?.target;
    if (castTarget?.override && castTarget.affects?.type === 'self' && token && config) genericUtils.setProperty(config, 'midiOptions.targetsToUse', new Set([token.document]));
    let event = await new Events.PreTargetingWorkflowEvent(constants.workflowPasses.preTargeting, {activity, token, config, dialog, message}).run();
    if (event) return false;
}
async function refundAborted(workflow) {
    if (!workflow.aborted || workflowUtils.getWorkflowProperty(workflow, 'keepConsumption')) return;
    await workflow.refundConsumption?.();
    await workflowUtils.restoreActionEconomy(workflow);
    if (workflow.item?.requiresConcentration) await effectUtils.endConcentration(workflow.actor, workflow.item);
}
async function preItemRoll(workflow) {
    if (game.settings.get('cat', 'diceSoNice') && game.modules.get('dice-so-nice')?.active) diceSoNice.preItemRoll(workflow);
    if (game.modules.get('gambits-premades')?.active) gambitsPremades.preItemRoll(workflow);
    let event = await new Events.WorkflowEvent(constants.workflowPasses.preItemRoll, workflow).run();
    await refundAborted(workflow);
    if (event) return false;
}
async function removeAntimagicTargets(workflow) {
    const activity = workflow.activity;
    if (!documentUtils.isMagical(activity) || activity.attack?.type?.classification === 'weapon') return;
    const blocked = workflow.targets.documents.filter(token => actorUtils.hasAntimagic(token.actor));
    if (blocked.length) await workflowUtils.removeTargets(workflow, blocked);
}
function removeAntimagicBonuses(process, roll, terms) {
    const targets = process.workflow?.targets.documents ?? [];
    if (!roll.parts || !targets.length || !targets.every(token => actorUtils.hasAntimagic(token.actor))) return;
    roll.parts = roll.parts.filter(part => !terms.includes(part));
}
async function preambleComplete(workflow) {
    await removeAntimagicTargets(workflow);
    const targetCount = workflow.targets.count;
    let event = await new Events.WorkflowEvent(constants.workflowPasses.targeting, workflow).run();
    if (targetCount && !workflow.targets.count && !workflow.aborted && !workflow.activity?.target?.template?.type && !workflowUtils.getWorkflowProperty(workflow, 'allowNoTargets')) {
        if (!event) genericUtils.notify('CAT.Common.NoValidTargets', {type: 'warn', format: {feature: workflow.item?.name}});
        workflow.aborted = true;
    }
    await refundAborted(workflow);
    if (event || workflow.aborted) return false;
    event = await new Events.WorkflowEvent(constants.workflowPasses.preambleComplete, workflow).run();
    await refundAborted(workflow);
    if (event) return false;
}
async function attackRollConfig(workflow) {
    await regionVisibility(workflow);
    regionAttacks.config(workflow);
    await new Events.WorkflowEvent(constants.workflowPasses.attackRollConfig, workflow).run();
    await optionalBonus.attackPreRoll(workflow);
}
function preRollAttack(config) {
    if (!config.workflow || !config.rolls?.[0]) return;
    const parts = workflowUtils.getWorkflowProperty(config.workflow, 'attackRollParts');
    if (parts?.length) {
        config.rolls[0].parts = [...(config.rolls[0].parts ?? []), ...parts];
        workflowUtils.setWorkflowProperty(config.workflow, 'attackRollParts', []);
    }
    const criticalRange = workflowUtils.getWorkflowProperty(config.workflow, 'attackCriticalRange');
    if (criticalRange) config.rolls[0].options.criticalSuccess = (config.rolls[0].options.criticalSuccess ?? 20) - criticalRange;
}
function postBuildAttack(process, roll) {
    removeAntimagicBonuses(process, roll, ['@weaponMagic', '@ammoMagic']);
}
function postBuildDamage(process, roll) {
    removeAntimagicBonuses(process, roll, ['@magicalBonus', '@ammoBonus']);
}
async function postAttackRoll(workflow) {
    await new Events.WorkflowEvent(constants.workflowPasses.attackRoll, workflow).run();
    await new Events.WorkflowEvent(constants.workflowPasses.attackRollBonuses, workflow).run();
    await new Events.WorkflowEvent(constants.workflowPasses.attackRollMissedBonuses, workflow).run();
    await optionalBonus.attack(workflow);
    await heroicInspiration.attack(workflow);
}
/**
 * @typedef HitData
 * @property {foundry.documents.TokenDocument} target
 * @property {boolean} hitOverriden
 * @property {number} ac
 * @property {boolean} isHit
 * @property {boolean} isHitEC
 * */
async function checkHitTarget(context) {
    const token = new MidiQOL.TokenDocumentSet([context.target]).documents[0];
    let hitOverride = false;
    /** @type HitData */
    const hitData = {
        get target() { return token; },
        get hitOverriden() { return hitOverride; },
        get ac() { return context.targetAC; },
        set ac(value) {
            context.targetAC = value;
            if (hitOverride) return;
            context.isHit = isFinite(context.targetAC) && (context.attackTotal >= context.targetAC || context.workflow.isCritical);
        },
        get isHit() { return context.isHit; },
        set isHit(value) {
            hitOverride = true;
            context.isHit = value;
        },
        get isHitEC() { return context.isHitEC; },
        set isHitEC(value) { context.isHitEC = value; }
    };
    await new Events.TokenHitWorkflowEvent(constants.workflowPasses.bonusAC, context.workflow, token, context.attackTotal, hitData).run();
    await new Events.TokenHitWorkflowEvent(constants.workflowPasses.changeHit, context.workflow, token, context.attackTotal, hitData).run();
    // Crit/Fumble matching skips midi's default attribution from this hook, which only shows the hook name.
    // Macros should modify crit/fumble through workflow.tracker, preferably in an earlier event.
    context.isCritical = context.workflow.isCritical;
    context.isFumble = context.workflow.isFumble;
}
function hitsChecked(workflow) {
    regionAttacks.hitsChecked(workflow);
    const acAttributions = workflowUtils.getWorkflowProperty(workflow, 'acAttributions');
    for (const [uuid, attributions] of foundry.utils.objectEntries(acAttributions))
        if (attributions?.length) workflow.hitDisplayData[uuid]?.acIcons.push(...attributions);
}
async function attackRollComplete(workflow) {
    const hadHits = workflow.hitTargets.count > 0;
    await new Events.WorkflowEvent(constants.workflowPasses.attackRollComplete, workflow).run();
    await weapon.attackRollComplete(workflow);
    await effects.specialDuration(workflow, 'attack');
    if (hadHits && workflow.targets.count && !workflow.hitTargets.count && !workflow.hitTargetsEC?.count) return false;
}
async function savesComplete(workflow) {
    await new Events.WorkflowEvent(constants.workflowPasses.savesComplete, workflow).run();
    await effects.specialDuration(workflow, 'save');
}
async function damageRollComplete(workflow) {
    await new Events.WorkflowEvent(constants.workflowPasses.damageRoll, workflow).run();
    await new Events.WorkflowEvent(constants.workflowPasses.damageRollBonuses, workflow).run();
    await optionalBonus.damage(workflow);
    await heroicInspiration.damage(workflow);
    await weapon.damageRollComplete(workflow);
    await manualRolls.manualDamageRolls(workflow);
    await new Events.WorkflowEvent(constants.workflowPasses.damageRollComplete, workflow).run();
    if (game.settings.get('cat', 'diceSoNice') && game.modules.get('dice-so-nice')?.active) await diceSoNice.damageRollComplete(workflow);
}
async function utilityRollComplete(workflow) {
    await new Events.WorkflowEvent(constants.workflowPasses.utilityRoll, workflow).run();
    await new Events.WorkflowEvent(constants.workflowPasses.utilityRollBonuses, workflow).run();
    await new Events.WorkflowEvent(constants.workflowPasses.utilityRollComplete, workflow).run();
}
async function preTargetDamageApplication(target, {workflow, ditem}) {
    const token = new MidiQOL.TokenDocumentSet([target]).documents[0];
    optionalBonus.applyDamage(workflow, token, ditem);
    await regionDamage(token, workflow, ditem);
    await new Events.TokenDamageWorkflowEvent(constants.workflowPasses.damage, workflow, token, ditem).run();
    await new Events.TokenDamageWorkflowEvent(constants.workflowPasses.damageBonuses, workflow, token, ditem).run();
    await new Events.TokenDamageWorkflowEvent(constants.workflowPasses.damageFlatReductions, workflow, token, ditem).run();
    await new Events.TokenDamageWorkflowEvent(constants.workflowPasses.damagePercentReductions, workflow, token, ditem).run();
    await new Events.TokenDamageWorkflowEvent(constants.workflowPasses.damageComplete, workflow, token, ditem).run();
    await effects.specialDuration(workflow, 'damage', {token, ditem});
}
async function rollFinished(workflow) {
    await optionalBonus.cleanup(workflow);
    const placedRegions = regions.getPlacedRegions(workflow);
    await regions.finishPlacedRegions(placedRegions);
    await regions.stampCastTargets(workflow, placedRegions);
    await new Events.WorkflowEvent(constants.workflowPasses.rollFinished, workflow).run();
    await new Events.WorkflowEvent(constants.workflowPasses.onHit, workflow).run();
    await weapon.rollFinished(workflow);
    await effects.specialDuration(workflow, 'finished');
    await new Events.WorkflowEvent(constants.workflowPasses.cleanup, workflow).run();
}
export default {
    preTargeting,
    preItemRoll,
    preambleComplete,
    attackRollConfig,
    preRollAttack,
    postBuildAttack,
    postBuildDamage,
    postAttackRoll,
    checkHitTarget,
    hitsChecked,
    attackRollComplete,
    savesComplete,
    damageRollComplete,
    utilityRollComplete,
    preTargetDamageApplication,
    rollFinished
};
