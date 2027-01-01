import * as events from './events/_module.mjs';
import {activities, antimagic, chat, combat, contextmenu, credits, customMacros, effects, manualRolls, quickConditions, sounds, summon, summonBag, targetRollModes, troubleshooter, updates, welcome} from './handlers/_module.mjs';
import {animationModules, dae, ddbi, macroautocomplete, tidy5e, vae} from './integration/_modules.mjs';
import {constants, Events} from './lib/_module.mjs';
import {legendaryActions} from './mechanics/_module.mjs';
import {dialogUtils, queryUtils} from './utilities/_module.mjs';
function gmOnly(callback) {
    return (...args) => queryUtils.isTheGM() ? callback(...args) : undefined;
}
export function readyHooks() {
    // Handlers
    Hooks.on(constants.miscHookNames.itemUseActivitySelect, activities.hiddenActivities);
    Hooks.on('dnd5e.determineOccupiedGridSpaceDifficult', effects.difficultTerrain);
    Hooks.on('dnd5e.determineOccupiedGridSpaceBlocking', effects.creatureBlocking);
    Hooks.on(constants.miscHookNames.preUseActivity, summon.preUseActivity);
    Hooks.on(constants.miscHookNames.postUseActivity, activities.setConsumedHitDice);
    Hooks.on('dnd5e.preSummon', summon.preSummon);
    Hooks.on(constants.workflowHookNames.rollFinished, summon.rollFinished);
    Hooks.on('deleteActiveEffect', summon.deleteActiveEffect);
    Hooks.on('preCreateMacro', customMacros.preCreateMacro);
    Hooks.on('createMacro', customMacros.changed);
    Hooks.on('updateMacro', customMacros.changed);
    Hooks.on('deleteMacro', customMacros.changed);
    Hooks.on('renderMacroConfig', customMacros.renderMacroConfig);
    // Integration
    Hooks.on(constants.miscHookNames.daeSetFieldData, dae.addFlags);
    Hooks.on(constants.miscHookNames.vaeCreateEffectButtons, vae.createEffectButton);
    Hooks.on(constants.miscHookNames.aaWorkflowStart, animationModules.workflowStart);
    Hooks.on(constants.miscHookNames.aaPreDataSanitize, animationModules.preDataSanitize);
    Hooks.on(constants.miscHookNames.preUseActivity, animationModules.preUseActivity);
    Hooks.on('preCreateSequencerSound', sounds.preCreate);
    Hooks.on('createSequencerSound', sounds.started);
    Hooks.on('endedSequencerSound', sounds.ended);
    // Sheet Rendering
    Hooks.on(constants.sheetHookNames.getHeaderControlsActiveEffectConfig, contextmenu.appendHeaderControl);
    Hooks.on(constants.sheetHookNames.getHeaderControlsActivitySheet, contextmenu.appendHeaderControl);
    Hooks.on(constants.sheetHookNames.renderActivitySheet, quickConditions.onRender);
    Hooks.on(constants.sheetHookNames.getHeaderControlsActorSheetV2, contextmenu.appendHeaderControl);
    Hooks.on(constants.sheetHookNames.getHeaderControlsCompendium, contextmenu.appendHeaderControl);
    Hooks.on(constants.sheetHookNames.getHeaderControlsItemSheet5e, contextmenu.appendHeaderControl);
    Hooks.on(constants.sheetHookNames.renderItemSheet5e, activities.markHiddenActivities);
    Hooks.on(constants.sheetHookNames.renderBaseActorSheet, activities.markHiddenActivities);
    Hooks.on(constants.sheetHookNames.getHeaderControlsLevelConfig, contextmenu.appendHeaderControl);
    Hooks.on(constants.sheetHookNames.getHeaderControlsRegionConfig, contextmenu.appendHeaderControl);
    Hooks.on(constants.sheetHookNames.getHeaderControlsSceneConfig, contextmenu.appendHeaderControl);
    Hooks.on(constants.sheetHookNames.getHeaderControlsTokenConfig, contextmenu.appendHeaderControl);
    // Combat Rendering
    Hooks.on(constants.miscHookNames.renderCombatTracker, combat.renderCombatTracker);
    // Workflow Events
    Hooks.on(constants.workflowHookNames.preTargeting, events.workflowEvents.preTargeting);
    Hooks.on(constants.workflowHookNames.preItemRoll, events.workflowEvents.preItemRoll);
    Hooks.on(constants.workflowHookNames.preambleComplete, events.workflowEvents.preambleComplete);
    Hooks.on(constants.workflowHookNames.preAttackRollConfig, events.workflowEvents.attackRollConfig);
    Hooks.on(constants.workflowHookNames.preRollAttack, events.workflowEvents.preRollAttack);
    Hooks.on(constants.workflowHookNames.postBuildAttack, events.workflowEvents.postBuildAttack);
    Hooks.on(constants.workflowHookNames.postBuildDamage, events.workflowEvents.postBuildDamage);
    Hooks.on(constants.workflowHookNames.postAttackRoll, events.workflowEvents.postAttackRoll);
    Hooks.on(constants.workflowHookNames.checkHitTarget, events.workflowEvents.checkHitTarget);
    Hooks.on(constants.workflowHookNames.hitsChecked, events.workflowEvents.hitsChecked);
    Hooks.on(constants.workflowHookNames.attackRollComplete, events.workflowEvents.attackRollComplete);
    Hooks.on(constants.workflowHookNames.savesComplete, events.workflowEvents.savesComplete);
    Hooks.on(constants.workflowHookNames.damageRollComplete, events.workflowEvents.damageRollComplete);
    Hooks.on(constants.workflowHookNames.utilityRollComplete, events.workflowEvents.utilityRollComplete);
    Hooks.on(constants.workflowHookNames.preTargetDamageApplication, events.workflowEvents.preTargetDamageApplication);
    Hooks.on(constants.workflowHookNames.rollFinished, events.workflowEvents.rollFinished);
    // Condition Resistance / Vulnerability
    Hooks.on(constants.workflowHookNames.preTargetSave, targetRollModes);
    // Rest Events
    Hooks.on(constants.restHookNames.restCompleted, events.restEvents.restCompleted);
    // Item Events
    Hooks.on(constants.itemHookNames.munched, events.itemEvents.actorMunched);
    Hooks.on(constants.itemHookNames.compendiumMunched, ddbi.munched);
    // Effect Events
    Hooks.on(constants.effectHookNames.preCreateActiveEffect, events.effectEvents.preCreateActiveEffect);
    Hooks.on(constants.effectHookNames.preDeleteActiveEffect, events.effectEvents.preDeleteActiveEffect);
    Hooks.on(constants.effectHookNames.preUpdateActiveEffect, events.effectEvents.preUpdateActiveEffect);
    Hooks.on(constants.effectHookNames.createActiveEffect, events.effectEvents.createActiveEffect);
    Hooks.on(constants.effectHookNames.deleteActiveEffect, events.effectEvents.deleteActiveEffect);
    Hooks.on(constants.effectHookNames.updateActiveEffect, events.effectEvents.updateActiveEffect);
    Hooks.on(constants.effectHookNames.suppressionChanged, events.effectEvents.suppressionChanged);
    // Region Events
    Hooks.on(constants.regionHooksNames.preCreateRegion, events.regionEvents.preCreateRegion);
    Hooks.on(constants.regionHooksNames.preUpdateRegion, events.regionEvents.preUpdateRegion);
    Hooks.on(constants.regionHooksNames.createRegion, events.regionEvents.createRegion);
    Hooks.on(constants.regionHooksNames.updateRegion, events.regionEvents.updateRegion);
    Hooks.on(constants.regionHooksNames.deleteRegion, events.regionEvents.deleteRegion);
    Hooks.on(constants.workflowHookNames.regionPlaced, events.regionEvents.createWorkflowRegion);
    // Movement Events
    Hooks.on(constants.movementHookNames.moveToken, events.movementEvents.moveToken);
    Hooks.on(constants.movementHookNames.preMoveToken, events.movementEvents.preMoveToken);
    // Token Events
    Hooks.on(constants.tokenHookNames.preDeleteToken, events.tokenEvents.preDeleteToken);
    Hooks.on(constants.tokenHookNames.preCreateToken, events.tokenEvents.preCreateToken);
    Hooks.on(constants.tokenHookNames.createToken, events.tokenEvents.createToken);
    Hooks.on(constants.tokenHookNames.deleteToken, events.tokenEvents.deleteToken);
    // Actor Events
    Hooks.on(constants.actorHookNames.preDeleteActor, events.actorEvents.preDeleteActor);
    Hooks.on(constants.actorHookNames.createActor, events.actorEvents.createActor);
    Hooks.on(constants.actorHookNames.deleteActor, events.actorEvents.deleteActor);
    // Combat Events
    Hooks.on(constants.combatHookNames.preUpdateCombatant, events.combatEvents.preUpdateCombatant);
    Hooks.on(constants.combatHookNames.deleteCombat, combat => dialogUtils.clearRemembered(combat.id));
    // Item Events
    Hooks.on(constants.itemHookNames.preUpdateItem, events.itemEvents.preUpdateItem);
    Hooks.on(constants.itemHookNames.preCreateItem, events.itemEvents.preCreateItem);
    Hooks.once(constants.auraHookNames.catReady, troubleshooter.resumeRecording);
    Hooks.on(constants.combatHookNames.preUpdateCombat, legendaryActions.preUpdateCombat);
    Hooks.on(constants.combatHookNames.preUpdateCombat, events.combatEvents.preUpdateCombat);
    if (game.user.isGM) {
        // Combat Events
        Hooks.on(constants.combatHookNames.deleteCombat, gmOnly(events.combatEvents.deleteCombat));
        Hooks.on(constants.combatHookNames.updateCombatant, events.combatEvents.updateCombatant);
        Hooks.once(constants.auraHookNames.catReady, events.auraEvents.catReady);
        Hooks.once(constants.auraHookNames.catReady, gmOnly(troubleshooter.startup));
        Hooks.once(constants.auraHookNames.catReady, gmOnly(updates.startup));
        Hooks.on('userConnected', events.auraEvents.userConnected);
        Hooks.on(constants.auraHookNames.canvasReady, events.auraEvents.canvasReady);
        ['createRegion', 'updateRegion', 'deleteRegion'].forEach(hook => Hooks.on(hook, antimagic.regionChanged));
        ['createRegionBehavior', 'updateRegionBehavior', 'deleteRegionBehavior'].forEach(hook => Hooks.on(hook, antimagic.behaviorChanged));
        Hooks.on('createWall', antimagic.wallChanged);
        ['createAmbientLight', 'updateAmbientLight'].forEach(hook => Hooks.on(hook, antimagic.lightChanged));
        Hooks.on(constants.auraHookNames.createScene, events.auraEvents.createScene);
        Hooks.on(constants.auraHookNames.deleteScene, events.auraEvents.deleteScene);
        Hooks.on(constants.auraHookNames.updateScene, events.auraEvents.updateScene);
        Hooks.on(constants.auraHookNames.updateCombat, events.auraEvents.updateCombat);
        Hooks.on(constants.auraHookNames.deleteCombat, events.auraEvents.combatChanged);
        Hooks.on(constants.auraHookNames.createToken, events.auraEvents.createToken);
        Hooks.on(constants.auraHookNames.updateToken, events.auraEvents.updateToken);
        Hooks.on(constants.auraHookNames.moveToken, events.auraEvents.moveToken);
        Hooks.on(constants.auraHookNames.deleteToken, events.auraEvents.deleteToken);
        Hooks.on(constants.auraHookNames.createItem, events.auraEvents.itemChanged);
        Hooks.on(constants.auraHookNames.updateItem, events.auraEvents.updateItem);
        Hooks.on(constants.auraHookNames.deleteItem, events.auraEvents.itemChanged);
        Hooks.on(constants.auraHookNames.createActiveEffect, events.auraEvents.effectChanged);
        Hooks.on(constants.auraHookNames.updateActiveEffect, events.auraEvents.effectChanged);
        Hooks.on(constants.auraHookNames.deleteActiveEffect, events.auraEvents.effectChanged);
        Hooks.on(constants.auraHookNames.updateActor, events.auraEvents.updateActor);
        Hooks.on(constants.auraHookNames.deleteActor, events.auraEvents.deleteActor);
        // Item Events
        Hooks.on(constants.itemHookNames.createItem, events.itemEvents.createItem);
        Hooks.on(constants.itemHookNames.deleteItem, events.itemEvents.deleteItem);
        Hooks.on(constants.itemHookNames.updateItem, events.itemEvents.updateItem);
        // Time Events
        Hooks.on(constants.timeHookNames.updateWorldTime, events.timeEvents.updateWorldTime);
        // Actor Events
        Hooks.on(constants.actorHookNames.updateActor, events.actorEvents.updateActor);
    }
}
export function initHooks() {
    // Context Menus
    Hooks.on(constants.contextMenuHookNames.getActorContextOptions, contextmenu.appendEntryOption);
    Hooks.on(constants.contextMenuHookNames.getItemContextOptions, contextmenu.appendEntryOption);
    Hooks.on(constants.contextMenuHookNames.getSceneContextOptions, contextmenu.appendEntryOption);
    Hooks.on(constants.contextMenuHookNames.getCompendiumContextOptions, contextmenu.appendPackOption);
    Hooks.on(constants.contextMenuHookNames.getSheetItemContextOptions, contextmenu.appendDocumentOption);
    Hooks.on(constants.contextMenuHookNames.getSheetItemContextOptions, summonBag.contextOptions);
    Hooks.on(constants.contextMenuHookNames.getSheetEffectContextOptions, contextmenu.appendDocumentOption);
    Hooks.on(constants.contextMenuHookNames.getSheetActivityContextOptions, contextmenu.appendActivityOption);
    // Handlers
    ['createItem', 'deleteItem', 'createActiveEffect', 'deleteActiveEffect', 'createToken', 'deleteToken'].forEach(hook => Hooks.on(hook, Events.CatEvent.clearActorDocuments));
    const catFlagsChanged = changes => !!changes?.flags && ('cat' in changes.flags || '-=cat' in changes.flags);
    const activitiesChanged = activities => Object.entries(activities ?? {}).some(([key, activity]) => /^[-=]=/.test(key) || activity?.flags);
    Hooks.on('updateItem', (item, changes) => {
        if (catFlagsChanged(changes) || 'type' in changes || (changes.system && ('mastery' in changes.system || activitiesChanged(changes.system.activities)))) Events.CatEvent.clearActorDocuments(item);
    });
    Hooks.on('updateActiveEffect', (effect, changes) => {
        if (catFlagsChanged(changes) || 'type' in changes) Events.CatEvent.clearActorDocuments(effect);
    });
    Hooks.on('updateToken', (token, changes) => {
        const delta = changes.delta;
        if ('actorId' in changes || 'actorLink' in changes || catFlagsChanged(changes) || (delta && ('items' in delta || 'effects' in delta || catFlagsChanged(delta)))) Events.CatEvent.clearActorDocuments(token);
    });
    Hooks.on('updateActor', (actor, changes) => {
        if (catFlagsChanged(changes) || changes.system?.traits?.weaponProf) Events.CatEvent.clearActorDocuments(actor);
    });
    Hooks.on(constants.miscHookNames.applyActiveEffect, effects.applyActiveEffect);
    Hooks.on(constants.miscHookNames.preCreateChatMessage, chat.npcCardDisposition);
    Hooks.on(constants.miscHookNames.preCreateChatMessage, manualRolls.digitalDiceMethods);
    Hooks.on(constants.miscHookNames.renderChatMessageHTML, customMacros.renderWarningCard);
    Hooks.on(constants.miscHookNames.renderChatMessageHTML, troubleshooter.onRenderChatMessage);
    Hooks.on(constants.miscHookNames.renderChatMessageHTML, welcome.onRenderChatMessage);
    Hooks.on(constants.miscHookNames.renderSettingsConfig, credits.renderSettingsConfig);
    // Integration
    Hooks.on(constants.miscHookNames.daeModifySpecials, dae.modifySpecials);
    Hooks.once(constants.miscHookNames.tidyReady, tidy5e.headerControls);
    Hooks.on(constants.miscHookNames.renderTidy5eItemSheetQuadrone, tidy5e.renderTidySheet);
    Hooks.on(constants.miscHookNames.renderTidy5eItemSheetQuadrone, activities.markHiddenActivities);
    Hooks.on(constants.miscHookNames.renderTidy5eCharacterSheetQuadrone, tidy5e.renderTidySheet);
    Hooks.on(constants.miscHookNames.renderTidy5eCharacterSheetQuadrone, activities.markHiddenActivities);
    Hooks.on(constants.miscHookNames.renderTidy5eNpcSheetQuadrone, activities.markHiddenActivities);
    Hooks.on(constants.miscHookNames.tidyGetActivitiesForPlay, activities.tidyActivitiesForPlay);
    Hooks.on(constants.miscHookNames.tidyPrepareSheetContext, activities.tidyHideFromPlayers);
    Hooks.once(constants.miscHookNames.macroautocomplete, macroautocomplete.registerCAT);
}
