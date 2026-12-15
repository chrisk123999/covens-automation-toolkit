import {constants, Events, Logging} from '../lib/_module.mjs';
import {activityUtils, actorUtils, dataUtils, dialogUtils, documentUtils, effectUtils, genericUtils, rollUtils, tokenUtils, uiUtils, workflowUtils} from '../utilities/_module.mjs';
import movement from './movement.mjs';
function abilities(rules) {
    if (rules === '2014') return ['acr', 'ath'];
    if (rules === '2024') return ['str', 'dex'];
}
async function legacyGrappleDC(grapplerActor, advantage) {
    return (await rollUtils.requestRoll(grapplerActor, 'skill', 'ath', {advantage}))?.total;
}
function itemData(sourceEffect, targetEffect, dc, rules, {name, img} = {}) {
    const data = {
        type: 'feat',
        _id: foundry.utils.randomID(),
        img: img ?? constants.grappleIcon,
        name: name ?? _loc('CAT.GrappleShove.Grapple'),
        effects: [sourceEffect, targetEffect],
        system: {
            source: {rules},
            identifier: 'grapple',
            activities: {
                catSyntheticGrap: {
                    range: {units: 'any'},
                    activation: {type: ''},
                    _id: 'catSyntheticGrap',
                    name: _loc('CAT.GrappleShove.Grapple'),
                    type: rules === '2024' ? 'save' : 'check',
                    target: {affects: {count: '1', type: 'creature'}},
                    midiProperties: {displayActivityName: !!name, identifier: 'grapple'},
                    effects: [
                        {_id: sourceEffect._id},
                        {_id: targetEffect._id}
                    ]
                }
            }
        }
    };
    if (rules === '2024') {
        const macro = {source: 'cat', rules, identifier: 'grappled'};
        if (targetEffect.flags.cat?.macros?.roll)
            targetEffect.flags.cat.macros.roll.push(macro);
        else
            genericUtils.setProperty(targetEffect, 'flags.cat.macros.roll', [macro]);
        data.system.activities.catSyntheticGrap.type = 'save';
        data.system.activities.catSyntheticGrap.save = {
            ability: abilities(rules),
            dc: {formula: dc}
        };
    }
    if (rules === '2014') {
        data.system.activities.catSyntheticGrap.type = 'check';
        data.system.activities.catSyntheticGrap.check = {
            associated: abilities(rules),
            dc: {formula: dc}
        };
    }
    return data;
}
function sourceEffectData(name, rules, img = constants.grappleIcon) {
    return {
        _id: foundry.utils.randomID(),
        name, img, transfer: false, showIcon: 2,
        flags: {
            cat: {
                automation: {rules},
                identifier: 'grappleSource',
                specialDuration: ['incapacitated'],
                macros: {move: [{identifier: 'grapple', rules: 'all', source: 'cat'}]}
            },
            dae: {
                selfTarget: true,
                expiryMode: 'delete',
                stackable: 'noneName',
                specialDuration: ['zeroHP']
            }
        }
    };
}
function targetEffectData(name, rules, img = constants.grappleIcon) {
    return {
        _id: foundry.utils.randomID(),
        name, img, transfer: false, showIcon: 2,
        statuses: ['grappled'],
        flags: {
            cat: {
                automation: {rules},
                identifier: 'grappleTarget',
                macros: {
                    effect: [{identifier: 'grapple', rules: 'all', source: 'cat'}],
                    move: [{identifier: 'grapple', rules: 'all', source: 'cat'}]
                }
            },
            dae: {
                expiryMode: 'delete',
                stackable: 'noneName',
                specialDuration: ['zeroHP']
            }
        }
    };
}
function escapeData(dc) {
    const data = itemData({_id:''}, {_id:''}, dc, '2014', {name: _loc('CAT.GrappleShove.GrappleEscape'), img: constants.grappleEscapeIcon});
    genericUtils.setProperty(data, 'flags.cat.macros.roll', [{identifier: 'grapple', rules: 'all', source: 'cat'}]);
    const activity = data.system.activities.catSyntheticGrap;
    activity.midiProperties = {identifier: 'grapple-escape'};
    data.system.identifier = 'grapple-escape';
    activity.target.affects.type = 'self';
    activity.activation.type = 'action';
    activity.effects = [];
    data.effects = [];
    return data;
}
async function createEscapeItem(actor, dc) {
    const data = escapeData(dc);
    const item = actorUtils.getItemByIdentifier(actor, data.system.identifier, {type: 'feat'}) ??
        (await documentUtils.createEmbeddedDocuments(actor, 'Item', [data]))?.[0];
    if (item) await actorUtils.addFavorites(actor, [item]);
    return item;
}
function noDCAutoSucceed(options, target) {
    workflowUtils.grantRollModifier(options, 'succeed', target.id, 'no-grapple-dc', _loc('CAT.GrappleShove.Surrendered'));
}
async function sizeCheck(sourceToken, targetToken, identifier, warning = true) {
    if (identifier === 'grapple' && actorUtils.checkTrait(targetToken.actor, 'ci', 'grappled')) {
        if (warning) genericUtils.notify('CAT.GrappleShove.GrappleImmune', {type: 'warn'});
        return false;
    }
    if (identifier === 'shove-prone' && actorUtils.checkTrait(targetToken.actor, 'ci', 'prone')) {
        if (warning) genericUtils.notify('CAT.GrappleShove.ShoveProneImmune', {type: 'warn'});
        return false;
    }
    let size = actorUtils.getSize(sourceToken.actor) + Number(sourceToken.actor.flags.cat?.grappleShove?.sizeBonus ?? 0);
    const sizeBonuses = await new Events.GrappleEvent(sourceToken, targetToken, constants.grapplePasses.sizeCheck, {data: {identifier, size}}).run({canOverlap: true, multiResult: true});
    if (sizeBonuses?.length) size = sizeBonuses.reduce((sum, bonus) => typeof bonus === 'number' ? sum + bonus : sum, size);
    if (actorUtils.getSize(targetToken.actor) <= (size + 1)) return true;
    if (warning) genericUtils.notify(`CAT.GrappleShove.${identifier === 'grapple' ? 'Grapple' : 'Shove'}Size`, {type: 'warn'});
}
async function grapple(sourceToken, targetToken, {activity, rules, flatDC = activity?.save?.dc.value, contest = true, checkSize = true, conditions = [], bonus = 0, escapeDisadvantage = false} = {}) {
    if (!sourceToken.actor || !targetToken.actor) return;
    if (tokenUtils.getGrappled(sourceToken).some(token => token.id === targetToken.id)) return Logging.addMacroWarning('cat', 'grapple', `Grapple skipped: the target is already grappled by this creature. (source) ${sourceToken.uuid} (target) ${targetToken.uuid}`);
    if (checkSize) {
        if (!await sizeCheck(sourceToken, targetToken, 'grapple')) return;
    }
    else if (actorUtils.checkTrait(targetToken.actor, 'ci', 'grappled')) {
        genericUtils.notify('CAT.GrappleShove.GrappleImmune', {type: 'warn'});
        return;
    }
    rules ??= activity?.item ? documentUtils.getRules(activity?.item) : '2014';
    const data = {
        rules,
        dc: flatDC,
        advantage: false,
        bonus,
        reach: (activity && activityUtils.getRange(activity)) || 5,
        sourceEffectData: sourceEffectData(_loc('CAT.GrappleShove.Grappling', {name: targetToken.name}), rules, activity?.item.img),
        targetEffectData: targetEffectData(_loc('CAT.GrappleShove.GrappledBy', {name: sourceToken.name}), rules, activity?.item.img)
    };
    dataUtils.setOrigin(data.sourceEffectData, activity);
    dataUtils.setOrigin(data.targetEffectData, activity);
    if (conditions.length) data.targetEffectData.statuses = [...new Set([...data.targetEffectData.statuses, ...conditions])];
    await new Events.GrappleEvent(sourceToken, targetToken, constants.grapplePasses.preGrapple, {data}).run();
    genericUtils.setProperty(data.sourceEffectData, 'flags.cat.grapple', {dc: data.dc, reach: data.reach, tokenId: targetToken.id});
    genericUtils.setProperty(data.targetEffectData, 'flags.cat.grapple', {dc : data.dc, reach: data.reach,  tokenId: sourceToken.id, escapeDisadvantage});
    genericUtils.setProperty(data.targetEffectData, 'flags.cat.follow.leader', sourceToken.uuid);
    let sourceEffect, targetEffect;
    if (contest) {
        if (data.dc === undefined) {
            const total = await legacyGrappleDC(sourceToken.actor, data.advantage);
            if (total !== undefined) data.dc = total + (Number(data.bonus) || 0);
        }
        const options = {};
        if (data.dc === undefined) noDCAutoSucceed(options, targetToken);
        if (targetToken.actor.statuses.has('incapacitated'))
            workflowUtils.grantRollModifier(options, 'fail', targetToken.id, 'incapacitated', _loc('DND5E.ConIncapacitated'));
        const item = itemData(data.sourceEffectData, data.targetEffectData, data.dc, rules, activity?.item);
        const result = await workflowUtils.syntheticItemDataRoll(item, sourceToken.actor, [targetToken], {options});
        if (!result?.failedSaves.count) return;
        sourceEffect = sourceToken.actor.effects.find(e => e.origin?.startsWith(result.item.uuid));
        targetEffect = targetToken.actor.effects.find(e => e.origin?.startsWith(result.item.uuid));
    } else {
        sourceEffect = (await effectUtils.createEffects(sourceToken.actor, [data.sourceEffectData]))?.[0];
        targetEffect = (await effectUtils.createEffects(targetToken.actor, [data.targetEffectData]))?.[0];
    }
    if (!sourceEffect || !targetEffect) {
        if (sourceEffect ?? targetEffect) await documentUtils.deleteDocument(sourceEffect ?? targetEffect);
        return;
    }
    await documentUtils.makeDependent(sourceEffect, [targetEffect]);
    await documentUtils.makeDependent(targetEffect, [sourceEffect]);
    const escapeItem = await createEscapeItem(targetToken.actor, data.dc);
    await new Events.GrappleEvent(sourceToken, targetToken, constants.grapplePasses.postGrapple, {data: {
        rules, sourceEffect, targetEffect, escapeItem
    }}).run();
}
async function grappleMoved({action, document: effect, token}) {
    const info = effect.flags.cat?.grapple;
    if (!info) return;
    const otherToken = token.parent.tokens.get(info.tokenId);
    if (!otherToken) return;
    const teleport = CONFIG.Token.movement.actions[action]?.teleport;
    if (teleport) {
        await documentUtils.deleteDocument(effect);
        return;
    }
    if (action !== 'catForce' && movement.getDragged(effect, token)) return;
    if (!tokenUtils.isWithinDistance(token, otherToken, info.reach ?? 5, {wallsBlock: true})) await documentUtils.deleteDocument(effect);
}
async function preGrappleEscape({workflow}) {
    const data = {};
    const tags = {};
    const grapplers = [];
    const abilityTags = abilities('2014').map(a => ({
        label: CONFIG.DND5E.skills[a]?.label ?? CONFIG.DND5E.abilities[a]?.label ?? a,
        id: 'ability-' + a
    }));
    const effects = actorUtils.getEffectByIdentifier(workflow.actor, 'grappleTarget', {multiple: 'true'});
    for (const e of effects) {
        const flag = e.flags.cat?.grapple;
        const token = workflow.token.scene.tokens.get(flag?.tokenId);
        if (!token) continue;
        if (flag.dc === undefined) tags[token.id] = [{label: _loc('midi-qol.ContestedRoll'), id: 'dc'}];
        else tags[token.id] = uiUtils.showDC(token.actor) ? [{label: `${_loc('DND5E.AbbreviationDC')} ${flag.dc}`, id: 'dc'}] : [];
        tags[token.id].push(...abilityTags);
        data[token.id] = {dc: flag.dc, effect: e};
        grapplers.push(token);
    }
    if (!grapplers.length) {
        Logging.addMacroWarning('cat', 'grappleEscape', `Grapple Escape cancelled: no grappling creature found on the scene. (actor) ${workflow.actor.uuid}`);
        return true;
    }
    const choice = (await dialogUtils.selectTargetDialog(workflow.item.name, '', grapplers, {skipDeadAndUnconscious: false, tags}))?.result;
    if (!choice) return true;
    const selected = data[choice.id];
    await new Events.GrappleEvent(choice, workflow.token.document, constants.grapplePasses.preEscape, {data: selected}).run();
    selected.dc ??= await legacyGrappleDC(choice.actor);
    if (selected.dc === undefined) noDCAutoSucceed(workflow, workflow.token);
    else if (selected.effect.flags.cat.grapple.escapeDisadvantage) workflowUtils.grantRollModifier(workflow, 'dis', workflow.token.id, 'grapple-escape', selected.effect.name);
    workflowUtils.setActivity(workflow, escapeData(selected.dc).system.activities[workflow.activity.id]);
    workflowUtils.setWorkflowProperty(workflow, 'grappleEscape', {
        effectUuid: selected.effect.uuid, grapplerUuid: choice.uuid, remainingUuids: Object.values(data).filter(d => d.effect.id !== selected.effect.id).map(d => d.effect.uuid)
    });
    workflowUtils.addMacroConditions(workflow, 'grappled');
}
async function grappleEscape({workflow}) {
    const data = workflowUtils.getWorkflowProperty(workflow, 'grappleEscape');
    const grappler = data ? fromUuidSync(data.grapplerUuid, {strict: false}) : undefined;
    if (!grappler) return;
    const effect = fromUuidSync(data.effectUuid, {strict: false});
    const remaining = data.remainingUuids.map(uuid => fromUuidSync(uuid, {strict: false})).filter(Boolean).map(e => ({dc: e.flags.cat?.grapple?.dc, effect: e}));
    await new Events.GrappleEvent(grappler, workflow.token.document, constants.grapplePasses.postEscape, {data: {effect, remaining}}).run();
    if (!workflow.saves.count) return;
    const nextGrapple = remaining[0];
    if (nextGrapple) await createEscapeItem(workflow.actor, nextGrapple.dc);
    if (effect) await documentUtils.deleteDocument(effect);
}
async function deleteGrappleEscape({actor, identifier}) {
    if (!actor) return;
    if (actorUtils.getEffectByIdentifier(actor, identifier, {multiple: true}).length) return;
    const item = actorUtils.getItemByIdentifier(actor, 'grapple-escape', {type: 'feat'});
    if (item) await documentUtils.deleteDocument(item);
}
async function grappleAttackDisadvantage({macroClass: {identifier}, workflow}) {
    const grapples = actorUtils.getEffectByIdentifier(workflow.actor, 'grappleTarget', {multiple: true});
    if (grapples.some(e => workflow.targets.documents.some(t => t.id === e.flags.cat?.grapple?.tokenId))) return;
    for (const grapple of grapples) workflow.tracker.disadvantage.add(grapple.flags.cat?.grapple?.tokenId ?? identifier, grapple.name);
}
function register() {
    constants.macros.registerFnMacros([{
        source: 'cat',
        identifier: 'grapple',
        rules: 'all',
        effect: [
            {
                pass: 'deleted',
                macro: deleteGrappleEscape,
                priority: 100
            }
        ],
        move: [
            {
                pass: 'actorMoved',
                macro: grappleMoved,
                priority: 100
            }
        ],
        roll: [
            {
                pass: 'itemPreItemRoll',
                macro: preGrappleEscape,
                priority: 100
            },
            {
                pass: 'itemRollFinished',
                macro: grappleEscape,
                priority: 100
            }
        ]
    }, {
        source: 'cat',
        identifier: 'grappled',
        rules: '2024',
        roll: [
            {
                pass: 'actorAttackRollConfig',
                macro: grappleAttackDisadvantage,
                priority: 200
            }
        ]
    }]);
}
export default {
    sizeCheck,
    grapple,
    register
};
