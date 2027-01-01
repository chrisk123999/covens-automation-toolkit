import {DialogApp, PhasedDialogApp} from '../applications/_module.mjs';
import {constants, D20Bonus, DamageBonus, Events, Logging} from '../lib/_module.mjs';
import {actorUtils, dialogUtils, documentUtils, queryUtils, rollUtils, workflowUtils} from '../utilities/_module.mjs';

const phaseLabels = {
    preRoll: 'CAT.OptionalBonus.Phase.PreRoll',
    preResult: 'CAT.OptionalBonus.Phase.PreResult',
    postResult: 'CAT.OptionalBonus.Phase.PostResult'
};

async function resolveBonusRolls(bonuses, actor, rollClass) {
    const label = bonuses.map(bonus => bonus.name).join(', ');
    for (const bonus of bonuses) bonus.roll.options.cat = {...bonus.roll.options.cat, source: bonus.name, bonusId: bonus.id};
    return await rollUtils.resolveManualRolls(bonuses.map(bonus => bonus.roll), actor, label, {rollClass});
}

function removeAntimagic(tokens) {
    return Array.from(tokens).filter(token => !actorUtils.hasAntimagic(token.actor));
}

function isAntimagicBlocked(bonus, workflow) {
    if (!documentUtils.isMagical(bonus.document)) return false;
    if (actorUtils.hasAntimagic(bonus.actor) || actorUtils.hasAntimagic(bonus.targetActor)) return true;
    if (!(bonus instanceof DamageBonus)) return false;
    if (bonus.targetOptions.size) bonus.targetOptions = removeAntimagic(bonus.targetOptions);
    const candidates = bonus.targets.size ? bonus.targets : (workflow?.hitTargets?.size ? workflow.hitTargets.documents : workflow?.targets.documents ?? []);
    const allowed = removeAntimagic(candidates);
    if (!allowed.length) return true;
    if (allowed.length !== Array.from(candidates).length) bonus.targets = allowed;
    return false;
}

class BonusSession {
    #app;
    #phaseIds;
    #workflow;
    #outcome;
    #spent = {};
    #bonuses = [];
    #consumed = new Set();
    #pendingD20 = [];
    #dismissed = false;
    #ran = new Set();
    #damageBonuses = [];
    #committed = [];
    constructor({phaseIds = Object.values(constants.bonusPhases), workflow} = {}) {
        this.#phaseIds = phaseIds;
        this.#workflow = workflow;
    }

    get damageBonuses() {
        return this.#damageBonuses;
    }
    get outcome() {
        return this.#outcome;
    }
    set outcome(value) {
        this.#outcome = value;
    }

    collect(bonuses, {targetActor, type} = {}) {
        const workflow = this.#workflow;
        for (const bonus of bonuses) {
            if (!(bonus instanceof D20Bonus) && !(bonus instanceof DamageBonus)) continue;
            if (!bonus.initialized) bonus.initialize(workflow);
            if (targetActor) bonus.targetActor = targetActor;
            if (type) bonus.type = type;
            if (bonus.targetActor && bonus.isThirdParty && !game.settings.get('cat', 'thirdPartyReactions')) continue;
            if (isAntimagicBlocked(bonus, workflow)) {
                Logging.addMacroWarning('cat', documentUtils.getIdentifier(bonus.document), `Optional Bonus skipped a magical bonus blocked by antimagic. (document) ${bonus.document.uuid}`);
                continue;
            }
            if (bonus.maxTargets > 0 && bonus.targetOptions.size === 1) bonus.maxTargets = 0;
            this.#bonuses.push(bonus);
        }
    }

    async phase(phaseId, {rolls, damageRolls = [], prompt = true, rollLabel} = {}) {
        if (this.#ran.has(phaseId)) return;
        this.#ran.add(phaseId);
        const workflow = this.#workflow;
        const roll = rolls?.[0];
        const candidates = this.#bonuses.filter(bonus => !this.#consumed.has(bonus.id) && (!(bonus instanceof D20Bonus) || bonus.phase.has(phaseId)));
        const built = await dialogUtils.buildBonusInputs(candidates, {
            rolls,
            workflow,
            spent: this.#spent,
            committed: this.#committed,
            outcome: this.#outcome,
            damageRolls: [...damageRolls, ...this.#damageBonuses.map(bonus => bonus.roll)]
        });
        if (this.#dismissed || !prompt || !built?.hasOptional) return this.#commit(this.#validate(candidates.filter(b => !b.optional), roll));
        this.#app ??= new PhasedDialogApp('CAT.OptionalBonus.Title', {
            phases: this.#phaseIds.map(id => ({id, label: phaseLabels[id]}))
        });
        const lines = [];
        if (rollLabel) lines.push(`<p><b>${_loc(rollLabel)}</b></p>`);
        if (built?.hasOptional) lines.push(_loc('CAT.OptionalBonus.Content'));
        const {choices, remote} = await this.#showPhase(phaseId, lines.join('') || undefined, built?.inputs ?? []);
        if (!choices) {
            this.#dismissed = true;
            this.#app = undefined;
            return this.#commit(this.#validate(candidates.filter(b => !b.optional), roll));
        }
        built?.readInputs(choices, {remote});
        return this.#commit(this.#validate(candidates, roll));
    }

    async #showPhase(phaseId, content, inputs) {
        const userIds = queryUtils.dialogUserIds(game.user.id);
        const local = userIds.includes(game.user.id);
        if (local && userIds.length === 1) return {choices: await this.#app.showPhase(phaseId, {content, inputs}), remote: false};
        const id = 'cat-dialog-' + foundry.utils.randomID();
        const remoteIds = userIds.filter(userId => userId !== game.user.id);
        const remoteInputs = inputs.map(([type, fields, options]) => [type === 'request' ? 'checkbox' : type, fields, options]);
        const remoteDialog = DialogApp.route(remoteIds, ['CAT.OptionalBonus.Title', content, remoteInputs, 'ok', {id}]).then(choices => ({choices, remote: true}));
        if (!local) return await remoteDialog;
        const result = await Promise.race([this.#app.showPhase(phaseId, {content, inputs}).then(choices => ({choices, remote: false})), remoteDialog]);
        if (result.remote) {
            await this.#app.close();
            this.#app = undefined;
        } else {
            remoteIds.forEach(userId => DialogApp.closeFor(userId, id));
        }
        return result;
    }

    #validate(candidates, roll) {
        return D20Bonus.ValidateAll(candidates, {workflow: this.#workflow, spent: this.#spent, roll, outcome: this.#outcome});
    }

    async #commit(active) {
        const taken = active
            .filter(bonus => !(bonus.maxTargets && !bonus.targets.size))
            .sort((a, b) => b.priority - a.priority);
        D20Bonus.AddCosts(this.#spent, taken);
        for (const bonus of taken) {
            this.#consumed.add(bonus.id);
            this.#committed.push(bonus);
            if (bonus instanceof DamageBonus) {
                this.#damageBonuses.push(bonus);
                continue;
            }
            this.#pendingD20.push(bonus);
        }
        this.#damageBonuses.sort((a, b) => b.priority - a.priority);
    }

    async applyD20(roll, actor) {
        if (!roll || !this.#pendingD20.length) return roll;
        const toRoll = [];
        for (const bonus of this.#pendingD20.splice(0)) {
            if (bonus.roll.formula !== '0') {
                toRoll.push(bonus);
                continue;
            }
            if (bonus.use) await bonus.use(this.#workflow, this.#committed);
        }
        if (!toRoll.length) return roll;
        const rolled = await resolveBonusRolls(toRoll, actor, CONFIG.Dice.BasicRoll);
        for (const [i, bonus] of toRoll.entries()) {
            const bonusRoll = rolled[i];
            if (!bonusRoll._evaluated) await bonusRoll.evaluate({allowInteractive: false});
            bonus.roll = bonusRoll;
            if (bonus.use) await bonus.use(this.#workflow, this.#committed);
            const merged = await MidiQOL.addRollToAsync(roll, bonusRoll);
            merged.data = roll.data;
            roll = merged;
        }
        return roll;
    }

    async close() {
        await this.#app?.close();
        this.#app = undefined;
    }
}

function getSession(workflow) {
    const session = workflowUtils.getWorkflowProperty(workflow, 'optionalBonusSession');
    return session instanceof BonusSession ? session : undefined;
}

function getAttackOutcome(workflow) {
    const roll = workflow.attackRoll;
    if (!roll) return;
    const outcome = {isCritical: roll.isCritical, isFumble: roll.isFumble};
    if (roll.isFumble) return {...outcome, success: false};
    if (roll.isCritical) return {...outcome, success: true};
    if (workflow.targets.count !== 1) return;
    const ac = workflow.targets.documents[0].actor?.system.attributes?.ac?.value;
    if (!Number.isNumeric(ac)) return;
    return {...outcome, success: (roll.total ?? 0) >= ac};
}

function getAttackPreview(workflow) {
    if (workflow.attackRoll || !workflow.activity?.hasAttack) return;
    const {parts, data} = workflow.activity.getAttackData?.() ?? {};
    if (!parts) return;
    const formula = Roll.replaceFormulaData(['1d20', ...parts].join(' + '), data ?? {}, {missing: '0'});
    return new CONFIG.Dice.BasicRoll(formula, data ?? {});
}

async function collectBonuses(workflow, pass) {
    const event = new Events.WorkflowEvent(pass, workflow);
    return (await event.run({multiResult: true, canOverlap: true})).filter(i => i.document);
}

async function applyPending(workflow, session) {
    if (!workflow.attackRoll) return;
    const roll = await session.applyD20(workflow.attackRoll, workflow.actor);
    if (roll !== workflow.attackRoll) await workflow.setAttackRoll(roll);
}

async function attackPhase(workflow, session, phase, {prompt} = {}) {
    await applyPending(workflow, session);
    const preview = getAttackPreview(workflow);
    const rolls = workflow.attackRoll ? [workflow.attackRoll] : preview ? [preview] : undefined;
    await session.phase(phase, {rolls, prompt, rollLabel: getRollLabel('attack')});
    await applyPending(workflow, session);
}

async function attackPreRoll(workflow) {
    if (!workflow.activity?.hasAttack) return;
    const session = new BonusSession({workflow});
    workflowUtils.setWorkflowProperty(workflow, 'optionalBonusSession', session);
    session.collect(await collectBonuses(workflow, constants.workflowPasses.optionalBonusAttack), {targetActor: workflow.actor, type: 'attack'});
    await attackPhase(workflow, session, constants.bonusPhases.preRoll);
}

async function attack(workflow) {
    const session = getSession(workflow);
    if (!session || !workflow.attackRoll) return;
    const fumble = workflow.attackRoll.isFumble;
    await attackPhase(workflow, session, constants.bonusPhases.preResult, {prompt: !fumble});
    session.outcome = getAttackOutcome(workflow);
    await attackPhase(workflow, session, constants.bonusPhases.postResult, {prompt: !fumble && !session.outcome?.success});
    await session.close();
}

function getDamageOutcome(workflow) {
    if (workflow.activity?.hasAttack) return {success: workflow.hitTargets?.count > 0};
    if (workflow.activity?.hasSave) return {success: workflow.failedSaves?.count > 0};
}

async function damage(workflow) {
    await getSession(workflow)?.close();
    if (!workflow.damageRolls?.length) return;
    const session = new BonusSession({phaseIds: [constants.bonusPhases.postResult], workflow});
    session.outcome = getDamageOutcome(workflow);
    session.collect(await collectBonuses(workflow, constants.workflowPasses.optionalBonusDamage), {targetActor: workflow.actor, type: 'damage'});
    await session.phase(constants.bonusPhases.postResult, {damageRolls: workflow.damageRolls, rollLabel: getRollLabel('damage')});
    await session.close();
    const bonuses = session.damageBonuses;
    if (!bonuses.length) return;
    const rolls = workflow.damageRolls;
    const targetedData = {}, fullRoll = [], targeted = [];
    const defaultDamageType = rolls[0]?.options.type ?? workflow.defaultDamageType;
    for (const bonus of bonuses) {
        if (workflow.isCritical) bonus.roll = DamageBonus.GetCriticalRoll(bonus);
        if (bonus.roll.formula === '0') {
            if (bonus.use) await bonus.use(workflow, bonuses);
            continue;
        }
        if (bonus.targets.size > 0 && bonus.targets.size !== workflow.targets.count) {
            targeted.push(bonus);
            continue;
        }
        if (!bonus.roll._evaluated) await bonus.roll.evaluate({allowInteractive: false});
        bonus.roll.options.type ||= defaultDamageType;
        if (bonus.use && await bonus.use(workflow, bonuses) === false) continue;
        fullRoll.push(bonus.roll);
    }
    if (fullRoll.length) {
        rolls.push(...fullRoll);
        await workflow.setDamageRolls(rolls);
    }
    if (!targeted.length) return;
    const targetedRolls = await resolveBonusRolls(targeted, workflow.actor, CONFIG.Dice.DamageRoll);
    for (const [i, bonus] of targeted.entries()) {
        bonus.roll = targetedRolls[i];
        if (!bonus.roll._evaluated) await bonus.roll.evaluate({allowInteractive: false});
        const type = bonus.roll.options.type ||= defaultDamageType;
        if (bonus.use && await bonus.use(workflow, bonuses) === false) continue;
        for (const target of bonus.targets) {
            targetedData[target.id] ??= {};
            targetedData[target.id][type] = (targetedData[target.id][type] ?? 0) + (type === 'healing' ? -bonus.roll.total : bonus.roll.total);
        }
        await bonus.roll.toMessage({
            flavor: `${bonus.name}: ${Array.from(bonus.targets).map(t => t.name).join(', ')}`,
            speaker: ChatMessage.implementation.getSpeaker({token: workflow.token})
        });
    }
    workflowUtils.setWorkflowProperty(workflow, 'optionalBonusDamage', targetedData);
}

async function cleanup(workflow) {
    await getSession(workflow)?.close();
}

function applyDamage(workflow, token, ditem) {
    const stash = workflowUtils.getWorkflowProperty(workflow, 'optionalBonusDamage');
    for (const [type, total] of Object.entries(stash?.[token.id] ?? {})) workflowUtils.modifyDamageAppliedFlat(ditem, total, {type, multiplier: 'auto'});
}

const rollEvents = {
    check: 'CheckEvent',
    save: 'SaveEvent',
    skill: 'SkillEvent',
    tool: 'ToolEvent'
};

function rollSession() {
    return new BonusSession();
}

async function rollPhase(actor, roll, session, phase, {prompt, rollLabel} = {}) {
    roll = await session.applyD20(roll, actor);
    await session.phase(phase, {rolls: [roll], prompt, rollLabel});
    return await session.applyD20(roll, actor);
}

async function rollPreRoll(type, actor, data, session) {
    const event = new Events[rollEvents[type]](actor, constants.rollPasses.optionalBonus, data);
    const bonuses = (await event.run({multiResult: true, canOverlap: true})).filter(i => i.document);
    session.collect(bonuses, {targetActor: actor, type});
    await session.phase(constants.bonusPhases.preRoll, {rollLabel: getRollLabel(data.config?.saveType || type, data.config)});
}

async function rollResult(type, actor, data, session) {
    const target = data.roll.options.target ?? 0;
    const fumble = type === 'save' && data.roll.isFumble && MidiQOL.checkRule('criticalSaves');
    const {minimum, maximum} = data.roll.options;
    const predetermined = (minimum && minimum >= target) || (maximum && maximum < target);
    let roll = await rollPhase(actor, data.roll, session, constants.bonusPhases.preResult, {
        prompt: !fumble && !predetermined,
        rollLabel: getRollLabel(data.config?.saveType || type, data.config)
    });
    session.outcome = {isCritical: roll.isCritical, isFumble: roll.isFumble};
    if (!roll.isSuccess && !roll.isFailure) session.outcome.noDC = true;
    else session.outcome.success = roll.isSuccess;
    roll = await rollPhase(actor, roll, session, constants.bonusPhases.postResult, {
        prompt: !fumble && !predetermined && !session.outcome.success,
        rollLabel: getRollLabel(data.config?.saveType || type, data.config)
    });
    await session.close();
    return roll;
}

function getRollLabel(type, {ability, skill, tool} = {}) {
    const {abilities, skills} = CONFIG.DND5E;
    const a = abilities[ability]?.label ?? ability;
    switch(type) {
        case 'attack': return _loc('DND5E.AttackRoll');
        case 'check': return _loc('DND5E.AbilityPromptTitle', {ability: a});
        case 'concentration': return _loc('DND5E.ToolPromptTitle', {tool: _loc('DND5E.Concentration')});
        case 'damage': return _loc('DND5E.DamageRoll');
        case 'death': return _loc('DND5E.DeathSavingThrow');
        case 'save': return _loc('DND5E.SavePromptTitle', {ability: a});
        case 'skill': return _loc('DND5E.SkillPromptTitle', {ability: a, skill: skills[skill]?.label ?? skill});
        case 'tool': return _loc('DND5E.ToolPromptTitle', {tool: constants.toolOptions.find(o => o.value === tool)?.label ?? tool});
    }
}

export default {
    attack,
    attackPreRoll,
    cleanup,
    damage,
    applyDamage,
    rollPreRoll,
    rollResult,
    rollSession
};
