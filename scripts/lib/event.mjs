import {constants, D20Bonus, DamageBonus, Logging, Triggers} from '../lib/_module.mjs';
import * as utils from '../utilities/_module.mjs';
import {actorUtils, tokenUtils} from '../utilities/_module.mjs';
class CatEvent {
    static #running = new Map();
    static async track(actor, callback) {
        const uuid = actor?.uuid;
        if (uuid) CatEvent.#running.set(uuid, (CatEvent.#running.get(uuid) ?? 0) + 1);
        try {
            return await callback();
        } finally {
            if (uuid) {
                const count = CatEvent.#running.get(uuid) - 1;
                if (count) CatEvent.#running.set(uuid, count);
                else CatEvent.#running.delete(uuid);
            }
        }
    }
    static isRunning(actor) {
        return !!actor && CatEvent.#running.has(actor.uuid);
    }
    constructor(pass) {
        this.pass = pass;
        this.trigger;
        this._sortedTriggers;
        this.multiResult = false;
    }
    setContext(actor, {token} = {}) {
        this.actor = actor;
        this.token = token || (this.actor ? actorUtils.getFirstToken(this.actor) : undefined);
        this.groups = this.actor ? actorUtils.getGroups(this.actor) : [];
        this.encounters = this.actor ? actorUtils.getEncounters(this.actor) : [];
        this.vehicles = this.actor ? actorUtils.getVehicles(this.actor) : [];
        if (this.token) {
            this.scene = this.token.parent;
            this.regions = this.token.regions;
        }
        this._distances = null;
        if (this.token && this.scene) this.level = this.scene.levels.get(this.token.level);
    }
    get distances() {
        if (this._distances !== null) return this._distances;
        this._distances = {};
        if (this.token && this.scene) {
            const token = this.token;
            this.scene.tokens.forEach(t => {
                let distance;
                Object.defineProperty(this._distances, t.id, {
                    get: () => distance ??= tokenUtils.getDistance(token, t),
                    enumerable: true,
                    configurable: true
                });
            });
        }
        return this._distances;
    }
    buildScriptFunction(script, scope) {
        const defaultScope = {
            ...utils,
            constants
        };
        scope = {...defaultScope, ...scope};
        let argNames = Object.keys(scope);
        if (argNames.some(k => Number.isNumeric(k))) throw new Error('Illegal numeric Macro parameter passed to execution scope.');
        return {
            fn: new foundry.utils.AsyncFunction(...argNames, '{' + script + '\n}\n'),
            argValues: Object.values(scope)
        };
    }
    buildSyncScriptFunction(script, scope) {
        const defaultScope = {
            ...utils,
            constants
        };
        scope = {...defaultScope, ...scope};
        let argNames = Object.keys(scope);
        if (argNames.some(k => Number.isNumeric(k))) throw new Error('Illegal numeric Macro parameter passed to execution scope.');
        return {
            fn: new Function(...argNames, '{' + script + '\n}\n'),
            argValues: Object.values(scope)
        };
    }
    appendData(data = {}) {
        return {
            ...data,
            item: this.item,
            token: this.token,
            actor: this.actor,
            scene: this.scene,
            regions: this.regions,
            groups: this.groups,
            encounters: this.encounters,
            vehicles: this.vehicles,
            level: this.level,
            pass: this.pass
        };
    }
    getActorTriggers(actor, pass, data, {token} = {}) {
        const triggers = [];
        const resolveData = () => typeof data === 'function' ? data() : data;
        if (this.trigger.hasMacros(actor, pass)) triggers.push(new this.trigger(actor, pass, resolveData()));
        if (token && this.trigger.hasMacros(token, pass)) triggers.push(new this.trigger(token, pass, resolveData()));
        const {documents, embedded} = CatEvent.actorDocuments(actor);
        if (!constants.macros.hasPass(this.trigger.type, pass) && !embedded.get(this.trigger.type)?.has(pass)) return triggers;
        documents.forEach(document => {
            if (document.documentName === 'ActiveEffect' && (!document.active || (document.type === 'enchantment' && !document.isAppliedEnchantment))) return;
            if (this.trigger.hasMacros(document, pass)) triggers.push(new this.trigger(document, pass, resolveData()));
        });
        return triggers;
    }
    static #documentsVersion = 0;
    static #candidatesVersion = 0;
    static #actorVersions = new Map();
    static #actorDocuments = new WeakMap();
    static #tokenCandidates = new WeakMap();
    static clearActorDocuments(document) {
        let actor;
        if (document?.documentName === 'Actor') actor = document;
        else if (document?.documentName === 'ActiveEffect') actor = utils.effectUtils.getActor(document);
        else actor = document?.actor;
        if (!actor) {
            if (['Item', 'ActiveEffect'].includes(document?.documentName)) return;
            CatEvent.#documentsVersion++;
            CatEvent.#candidatesVersion++;
            return;
        }
        const bump = () => {
            CatEvent.#candidatesVersion++;
            CatEvent.#actorVersions.set(actor.id, (CatEvent.#actorVersions.get(actor.id) ?? 0) + 1);
        };
        bump();
        if (!actor.isToken) queueMicrotask(bump);
    }
    static actorDocuments(actor) {
        const cached = CatEvent.#actorDocuments.get(actor);
        const actorVersion = CatEvent.#actorVersions.get(actor.id) ?? 0;
        if (cached?.version === CatEvent.#documentsVersion && cached.actorVersion === actorVersion) return cached;
        const flagged = document => !!(document.flags?.cat?.macros || document.flags?.cat?.embeddedMacros);
        const documents = [];
        actor.items.forEach(item => {
            if (flagged(item) || (item.type === 'weapon' && item.system.mastery)) documents.push(item);
            item.effects.forEach(effect => {
                if (effect.type === 'enchantment' && flagged(effect)) documents.push(effect);
            });
            item.system.activities?.forEach(activity => {
                if (flagged(activity)) documents.push(activity);
            });
        });
        documents.push(...actorUtils.getEffects(actor).filter(flagged));
        const embedded = new Map();
        documents.flatMap(document => document.flags.cat?.embeddedMacros ?? []).forEach(macro => {
            if (!embedded.has(macro.event)) embedded.set(macro.event, new Set());
            embedded.get(macro.event).add(macro.pass);
        });
        const cache = {version: CatEvent.#documentsVersion, actorVersion, documents, embedded};
        CatEvent.#actorDocuments.set(actor, cache);
        return cache;
    }
    static tokenCandidates(scene, trigger, pass) {
        let cached = CatEvent.#tokenCandidates.get(scene);
        if (cached?.version !== CatEvent.#candidatesVersion || cached.macrosVersion !== constants.macros.version) {
            cached = {version: CatEvent.#candidatesVersion, macrosVersion: constants.macros.version, passes: new Map()};
            CatEvent.#tokenCandidates.set(scene, cached);
        }
        const key = trigger.type + '|' + pass;
        if (!cached.passes.has(key)) cached.passes.set(key, scene.tokens.filter(token => token.actor && (trigger.hasMacros(token, pass) || trigger.hasMacros(token.actor, pass) || CatEvent.actorDocuments(token.actor).documents.some(document => trigger.hasMacros(document, pass)))));
        return cached.passes.get(key);
    }
    getGroupTriggers(group, pass, data) {
        const triggers = [];
        if (this.trigger.hasMacros(group, pass)) triggers.push(new this.trigger(group, pass, data));
        group.system.creatures.forEach(actor => {
            triggers.push(...this.getActorTriggers(actor, pass, data));
        });
        return triggers;
    }
    getEncounterTriggers(encounter, pass, data) {
        const triggers = [];
        if (this.trigger.hasMacros(encounter, pass)) triggers.push(new this.trigger(encounter, pass, data));
        const creatures = encounter.system.members.uuids.map(uuid => {
            return fromUuidSync(uuid, {strict: false});
        }).filter(i => i);
        creatures.forEach(actor => {
            triggers.push(...this.getActorTriggers(actor, pass, data));
        });
        return triggers;
    }
    getVehicleTriggers(vehicle, pass, data) {
        const triggers = [];
        if (this.trigger.hasMacros(vehicle, pass)) triggers.push(new this.trigger(vehicle, pass, data));
        const creatures = [];
        creatures.push(...vehicle.system.crew.value.map(uuid => {
            return fromUuidSync(uuid, {strict: false});
        }).filter(i => i));
        creatures.push(...vehicle.system.passengers.value.map(uuid => {
            return fromUuidSync(uuid, {strict: false});
        }).filter(i => i));
        creatures.push(...vehicle.system.draft.value.map(uuid => {
            return fromUuidSync(uuid, {strict: false});
        }).filter(i => i));
        creatures.forEach(actor => {
            triggers.push(...this.getActorTriggers(actor, pass, data));
        });
        return triggers;
    }
    actorTokens(tokens) {
        const linked = new Map();
        const result = new Set();
        tokens.forEach(token => {
            if (!token.actor) return;
            if (!token.actorLink) return result.add(token);
            const kept = linked.get(token.actor.id);
            if (!kept || (this.distances[token.id] ?? Infinity) < (this.distances[kept.id] ?? Infinity)) linked.set(token.actor.id, token);
        });
        linked.forEach(token => result.add(token));
        return result;
    }
    getTokenTriggers(tokens, pass, getData) {
        const triggers = [];
        const actorTokens = this.actorTokens(tokens);
        tokens.forEach(token => {
            if (!token.actor) return;
            let data;
            const lazyData = () => data ??= getData(token);
            if (this.trigger.hasMacros(token, pass)) triggers.push(new this.trigger(token, pass, lazyData()));
            if (actorTokens.has(token)) triggers.push(...this.getActorTriggers(token.actor, pass, lazyData));
        });
        return triggers;
    }
    getSceneTriggers(scene, pass, data) {
        const triggers = [];
        if (this.trigger.hasMacros(scene, pass)) triggers.push(new this.trigger(scene, pass, data));
        triggers.push(...this.getTokenTriggers(CatEvent.tokenCandidates(scene, this.trigger, pass), pass, () => data));
        return triggers;
    }
    nearbyData(data) {
        const event = this;
        return token => ({
            ...data,
            targetToken: token,
            get distances() {
                return event.distances;
            },
            token: this.token
        });
    }
    getNearbyTriggers(scene, pass, data) {
        return this.getTokenTriggers(CatEvent.tokenCandidates(scene, this.trigger, pass), pass, this.nearbyData(data));
    }
    getLevelTriggers(level, pass, data) {
        const triggers = [];
        if (this.trigger.hasMacros(level, pass)) triggers.push(new this.trigger(level, pass, data));
        triggers.push(...this.getTokenTriggers(level.parent.tokens.filter(token => token.level === level.id), pass, this.nearbyData(data)));
        return triggers;
    }
    get sortedTriggers() {
        if (this._sortedTriggers) return this._sortedTriggers;
        const startTime = performance.now();
        const unsortedTriggers = this.unsortedTriggers;
        let winningTriggers = new Set();
        if (!this.canOverlap) {
            Object.values(Object.groupBy(unsortedTriggers, trigger => trigger.name)).forEach(group => {
                if (group.length === 1) return winningTriggers.add(group[0]);
                let maxLevel = Math.max(...group.map(trigger => trigger.castData.castLevel));
                let maxDC = Math.max(...group.map(trigger => trigger.castData.saveDC));
                let maxDCTrigger = group.find(trigger => trigger.castData.saveDC === maxDC);
                let selectedTrigger;
                if (maxDCTrigger.castData.castLevel === maxLevel) {
                    selectedTrigger = maxDCTrigger;
                } else {
                    selectedTrigger = group.find(j => j.castData.castLevel === maxLevel);
                }
                winningTriggers.add(selectedTrigger);
            });

        } else {
            unsortedTriggers.forEach(trigger => winningTriggers.add(trigger));
        }
        let sortedTriggers = [];
        let uniqueMacros = new Set();
        unsortedTriggers.forEach(trigger => {
            const isWinner = winningTriggers.has(trigger);
            [...trigger.fnMacros, ...trigger.embeddedMacros].forEach(i => {
                i.macros.forEach(macro => {
                    if (!isWinner && !macro.canOverlap) return;
                    if (macro.thirdParty && !game.settings.get('cat', 'thirdPartyReactions')) return;
                    if (macro.unique) {
                        if (uniqueMacros.has(macro.unique)) return;
                        uniqueMacros.add(macro.unique);
                    }
                    const data = {
                        macro: macro.macro,
                        priority: macro.priority,
                        castData: trigger.castData,
                        document: trigger.document,
                        identifier: trigger.identifier,
                        name: trigger.name,
                        macroClass: i,
                        macroConfig: macro,
                        macroName: macro.macro.name ?? i.name
                    };
                    if (trigger.sourceToken) data.sourceToken = trigger.sourceToken;
                    sortedTriggers.push(this.appendData(data));
                });
            });
        });
        sortedTriggers = sortedTriggers.sort((a, b) => a.priority - b.priority);
        const endTime = performance.now();
        Logging.addEntry(Logging.DEBUG, 'Trigger Collection Time: ' + (endTime - startTime) + ' milliseconds');
        this._sortedTriggers = sortedTriggers;
        return this._sortedTriggers;
    }
    get unsortedTriggers() {
        let triggers = [];
        const passName = this.pass.capitalize();
        if (this.actor) triggers.push(...this.getActorTriggers(this.actor, 'actor' + passName, undefined, {token: this.token}));
        if (this.scene) {
            triggers.push(...this.getSceneTriggers(this.scene, 'scene' + passName));
            triggers.push(...this.getNearbyTriggers(this.scene, 'nearby' + passName));
        }
        if (this.regions) {
            this.regions.filter(region => CatEvent.hasCatFlag(region)).forEach(region => {
                triggers.push(new this.trigger(region, 'region' + passName));
            });
        }
        if (this.level) triggers.push(...this.getLevelTriggers(this.level, 'level' + passName));
        this.groups.forEach(group => triggers.push(...this.getGroupTriggers(group, 'group' + passName)));
        this.vehicles.forEach(vehicle => triggers.push(...this.getVehicleTriggers(vehicle, 'vehicle' + passName)));
        this.encounters.forEach(encounter => triggers.push(...this.getEncounterTriggers(encounter, 'encounter' + passName)));
        triggers = triggers.filter(trigger => trigger.fnMacros.length || trigger.embeddedMacros.length);
        return triggers;
    }
    static hasCatFlag(document, type) {
        return !!(document.flags?.cat?.macros || document.flags?.cat?.embeddedMacros || constants.macros.getMasteryMacroData(document, type));
    }
    async run({canOverlap = false, multiResult = false} = {}) {
        if (!this.actor) return;
        Logging.addEntry(Logging.DEBUG, 'Executing ' + this.name + ' event for pass ' + this.pass + ' for ' + this.actor.name);
        this.canOverlap = canOverlap;
        this.multiResult = multiResult;
        this._debugEvent();
        const results = this.multiResult ? [] : undefined;
        for (let trigger of this.sortedTriggers) {
            let result;
            if (typeof trigger.macro === 'string') {
                Logging.addEntry(Logging.DEBUG, 'Executing Embedded Macro: ' + trigger.macroName + ' from ' + trigger.name);
                result = await CatEvent.track(this.actor, () => this.executeScript(trigger.macro, trigger));
            } else {
                Logging.addEntry(Logging.DEBUG, 'Executing Macro: ' + trigger.macroName + ' from ' + trigger.name);
                try {
                    result = await CatEvent.track(this.actor, () => trigger.macro(trigger));
                } catch (error) {
                    Logging.logMacroException(trigger, error);
                }
            }
            if (result) {
                if (!this.multiResult) {
                    return result;
                } else {
                    results.push(result);
                }
            }
        }
        return results;
    }
    runSync({canOverlap = false, multiResult = false} = {}) {
        Logging.addEntry(Logging.DEBUG, 'Executing ' + this.name + ' event for pass ' + this.pass);
        this.canOverlap = canOverlap;
        this.multiResult = multiResult;
        this._debugEvent();
        const results = this.multiResult ? [] : undefined;
        for (let trigger of this.sortedTriggers) {
            let result;
            if (typeof trigger.macro === 'string') {
                Logging.addEntry(Logging.DEBUG, 'Executing Embedded Macro: ' + trigger.macroName + ' from ' + trigger.name);
                result = this.executeScriptSync(trigger.macro, trigger);
            } else {
                Logging.addEntry(Logging.DEBUG, 'Executing Macro: ' + trigger.macroName + ' from ' + trigger.name);
                try {
                    result = trigger.macro(trigger);
                } catch (error) {
                    Logging.logMacroException(trigger, error);
                }
            }
            if (result) {
                if (!this.multiResult) {
                    return result;
                } else {
                    results.push(result);
                }
            }
        }
        return results;
    }
    async executeScript(script, scope) {
        const {fn, argValues} = this.buildScriptFunction(script, scope);
        try {
            return await fn(...argValues);
        } catch (error) {
            Logging.addEmbeddedMacroError(scope, error);
        }
    }
    executeScriptSync(script, scope) {
        const {fn, argValues} = this.buildSyncScriptFunction(script, scope);
        try {
            return fn(...argValues);
        } catch (error) {
            Logging.addEmbeddedMacroError(scope, error);
        }
    }
    _debugEvent() {
        if (!Logging.debugSetting('displayDebugEventData')) return;
        let sample = this.sortedTriggers[0];
        if (!sample) {
            sample = this.appendData({
                name: 'Developer Sample Trigger',
                identifier: 'developerSample',
                priority: 50,
                macroConfig: {pass: this.pass, priority: 50},
                document: null,
                macro: function() {},
                castData: this.castData ?? {castLevel: 3, saveDC: 10},
                macroClass: null
            });
        }
        console.log(sample);
    }
}
class BaseWorkflowEvent extends CatEvent {
    constructor(pass) {
        super(pass);
        this.name = 'Workflow';
        this.trigger = Triggers.RollTrigger;
    }
    get unsortedTriggers() {
        let triggers = [];
        const passName = this.pass.capitalize();
        if (this.activity && CatEvent.hasCatFlag(this.activity)) triggers.push(new this.trigger(this.activity, 'activity' + passName, {castData: this.castData}));
        if (this.item) {
            if (CatEvent.hasCatFlag(this.item, this.trigger.type)) triggers.push(new this.trigger(this.item, 'item' + passName, {castData: this.castData}));
            this.item.system.activities?.contents?.filter(activity => CatEvent.hasCatFlag(activity)).forEach(activity => {
                triggers.push(new this.trigger(activity, 'item' + passName, {castData: this.castData}));
            });
            this.item.effects.filter(effect => effect.type === 'enchantment' && effect.isAppliedEnchantment && CatEvent.hasCatFlag(effect)).forEach(effect => {
                triggers.push(new this.trigger(effect, 'enchantment' + passName, {castData: this.castData}));
            });
            const cachedForUuid = this.item.flags.dnd5e?.cachedFor;
            if (cachedForUuid && this.actor) {
                const castActivity = fromUuidSync(cachedForUuid, {relative: this.actor});
                if (castActivity && CatEvent.hasCatFlag(castActivity)) triggers.push(new this.trigger(castActivity, 'castEnchantment' + passName, {sourceItem: this.item, castData: this.castData}));
            }
        }
        if (this.actor) triggers.push(...this.getActorTriggers(this.actor, 'actor' + passName, undefined, {token: this.token}));
        if (this.token && CatEvent.hasCatFlag(this.token)) triggers.push(new this.trigger(this.token, 'token' + passName, {castData: this.castData}));
        if (this.scene) {
            triggers.push(...this.getSceneTriggers(this.scene, 'scene' + passName));
            triggers.push(...this.getNearbyTriggers(this.scene, 'nearby' + passName));
        }
        if (this.regions) {
            this.regions.filter(region => CatEvent.hasCatFlag(region)).forEach(region => {
                triggers.push(new this.trigger(region, 'region' + passName, {castData: this.castData}));
            });
        }
        if (this.level) triggers.push(...this.getLevelTriggers(this.level, 'level' + passName));
        if (this.targets?.size) {
            this.targets.forEach(token => {
                if (!token.actor) return;
                if (CatEvent.hasCatFlag(token)) triggers.push(new this.trigger(token, 'target' + passName, {sourceToken: token, distances: this.distances, castData: this.castData}));
                triggers.push(...this.getActorTriggers(token.actor, 'target' + passName, {sourceToken: token, distances: this.distances}));
                token.regions.filter(region => CatEvent.hasCatFlag(region)).forEach(region => {
                    triggers.push(new this.trigger(region, 'target' + passName, {sourceToken: token, distances: this.distances, castData: this.castData}));
                });
            });
        }
        if (this.groups.length) {
            this.groups.forEach(group => {
                triggers.push(...this.getGroupTriggers(group, 'group' + passName));
            });
        }
        if (this.encounters.length) {
            this.encounters.forEach(encounter => {
                triggers.push(...this.getEncounterTriggers(encounter, 'encounter' + passName));
            });
        }
        if (this.vehicles.length) {
            this.vehicles.forEach(vehicle => {
                triggers.push(...this.getVehicleTriggers(vehicle, 'vehicle' + passName));
            });
        }
        triggers = triggers.filter(trigger => trigger.fnMacros.length || trigger.embeddedMacros.length);
        return triggers;
    }
}
class WorkflowEvent extends BaseWorkflowEvent {
    constructor(pass, workflow, data = {}) {
        super(pass);
        this.data = data;
        this.workflow = workflow;
        this.activity = workflow.activity;
        this.item = workflow.item;
        this.targets = new Set(workflow.targets.documents);
        this.setContext(workflow.actor, {token: workflow.token?.document});
        this.castData = workflow.castData;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            workflow: this.workflow,
            activity: this.activity,
            DamageBonus,
            D20Bonus,
            ...this.data
        };
    }
}
class PreTargetingWorkflowEvent extends BaseWorkflowEvent {
    constructor(pass, {activity, token, config, dialog, message} = {}) {
        super(pass);
        this.activity = activity;
        this.item = activity.item;
        this.config = config;
        this.dialog = dialog;
        this.message = message;
        this.setContext(this.item?.actor, {token: token?.document});
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            activity: this.activity,
            config: this.config,
            dialog: this.dialog,
            message: this.message
        };
    }
}
class TokenHitWorkflowEvent extends WorkflowEvent {
    constructor(pass, workflow, token, attackTotal, hitData) {
        super(pass, workflow);
        this.targetToken = token;
        this.targets = new Set([token]);
        this.attackTotal = attackTotal;
        this.hitData = hitData;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            attackTotal: this.attackTotal,
            targetToken: this.targetToken,
            hitData: this.hitData
        };
    }
}
class TokenDamageWorkflowEvent extends WorkflowEvent {
    constructor(pass, workflow, token, ditem) {
        super(pass, workflow);
        this.ditem = ditem;
        this.targetToken = token;
        this.targets = new Set([token]);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            ditem: this.ditem,
            targetToken: this.targetToken
        };
    }
}
class MovementEvent extends CatEvent {
    constructor(token, pass, {options, origin, destination, animation, range, sourceToken, action, teleport} = {}) {
        super(pass);
        this.name = 'Movement';
        this.origin = origin;
        this.trigger = Triggers.MoveTrigger;
        this.options = options;
        this.destination = destination;
        this.animation = animation;
        this.range = range;
        this.sourceToken = sourceToken;
        this.setContext(token.actor, {token});
        this.action = action;
        this.teleport = teleport;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            options: this.options,
            origin: this.origin,
            destination: this.destination,
            animation: this.animation,
            range: this.range,
            sourceToken: this.sourceToken,
            teleport: this.teleport,
            action: this.action
        };
    }
}
class GrappleEvent extends CatEvent {
    constructor(sourceToken, targetToken, pass, {data} = {}) {
        super(pass);
        this.name = 'Grapple',
        this.trigger = Triggers.GrappleTrigger;
        this.canOverlap = true;
        this.targetToken = targetToken;
        this.setContext(sourceToken.actor, {token: sourceToken});
        this.data = data;
    }
    get unsortedTriggers() {
        const triggers = [];
        const passName = this.pass.capitalize();
        if (this.token && CatEvent.hasCatFlag(this.token)) triggers.push(new this.trigger(this.token, 'token' + passName));
        triggers.push(...super.unsortedTriggers);
        if (CatEvent.hasCatFlag(this.targetToken)) triggers.push(new this.trigger(this.targetToken, 'target' + passName, {sourceToken: this.targetToken, distances: this.distances}));
        if (this.targetToken.actor) {
            triggers.push(...this.getActorTriggers(this.targetToken.actor, 'target' + passName, {sourceToken: this.targetToken, distances: this.distances}));
            this.targetToken.regions.filter(region => CatEvent.hasCatFlag(region)).forEach(region => {
                triggers.push(new this.trigger(region, 'target' + passName, {sourceToken: this.targetToken, distances: this.distances}));
            });
        }
        return triggers.filter(trigger => trigger.fnMacros.length || trigger.embeddedMacros.length);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            targetToken: this.targetToken,
            data: this.data
        };
    }
}
class RegionEvent extends CatEvent {
    constructor(regions, pass, {tokens, workflow, options, updates, locationData} = {}) {
        super(pass);
        this.name = 'Region';
        this.trigger = Triggers.RegionTrigger;
        this.regions = regions;
        this.tokens = tokens;
        this.workflow = workflow;
        this.options = options;
        this.updates = updates;
    }
    get unsortedTriggers() {
        let triggers = [];
        this.regions.filter(region => CatEvent.hasCatFlag(region)).forEach(region => {
            triggers.push(new Triggers.RegionTrigger(region, this.pass, {tokens: this.tokens, workflow: this.workflow, options: this.options, updates: this.updates}));
        });
        triggers = triggers.filter(trigger => trigger.fnMacros.length || trigger.embeddedMacros.length);
        return triggers;
    }
    async run() {
        if (this.regions.length > 1) {
            Logging.addEntry(Logging.DEBUG, 'Executing ' + this.name + ' event for pass ' + this.pass + ' for ' + this.regions.length + ' regions');
        } else {
            Logging.addEntry(Logging.DEBUG, 'Executing ' + this.name + ' event for pass ' + this.pass + ' for ' + this.regions[0].name);
        }
        this._debugEvent();
        for (let trigger of this.sortedTriggers) {
            if (typeof trigger.macro === 'string') {
                Logging.addEntry(Logging.DEBUG, 'Executing Embedded Macro: ' + trigger.macroName + ' from ' + trigger.name);
                await this.executeScript(trigger.macro, trigger);
            } else {
                Logging.addEntry(Logging.DEBUG, 'Executing Macro: ' + trigger.macroName + ' from ' + trigger.name);
                try {
                    await trigger.macro(trigger);
                } catch (error) {
                    Logging.logMacroException(trigger, error);
                }
            }
        }
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            tokens: this.tokens,
            workflow: this.workflow,
            options: this.options,
            updates: this.updates
        };
    }
}
class EffectEvent extends CatEvent {
    constructor(effect, pass, {options, updates, parent} = {}) {
        super(pass);
        this.name = 'Effect';
        this.trigger = Triggers.EffectTrigger;
        this.effect = effect;
        if (!parent) {
            if (effect.parent instanceof Actor) {
                this.actor = effect.parent;
            } else if (effect.parent instanceof Item) {
                this.item = effect.parent;
                this.actor = this.item.actor;
            }

        } else if (parent instanceof Actor) {
            this.actor = parent;
        } else if (parent instanceof Item) {
            this.item = parent;
            this.actor = parent.actor;
        }
        this.options = options;
        this.updates = updates;
        this.setContext(this.actor);
    }
    get unsortedTriggers() {
        let triggers = [];
        if (CatEvent.hasCatFlag(this.effect)) triggers.push(new Triggers.EffectTrigger(this.effect, this.pass));
        triggers.push(...super.unsortedTriggers);
        return triggers.filter(trigger => trigger.fnMacros.length || trigger.embeddedMacros.length);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            effect: this.effect,
            options: this.options,
            updates: this.updates
        };
    }
}
class CombatEvent extends CatEvent {
    constructor(combat, pass, token, {context, combatant, previousCombatant, round, turn, previousRound, previousTurn} = {}) {
        super(pass);
        this.name = 'Combat';
        this.trigger = Triggers.CombatTrigger;
        this.combat = combat;
        this.combatant = combatant;
        this.previousCombatant = previousCombatant;
        this.context = context;
        this.round = round;
        this.turn = turn;
        this.previousRound = previousRound;
        this.previousTurn = previousTurn;
        this.setContext(token?.actor ?? combatant?.actor, {token});
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            combat: this.combat,
            context: this.context,
            combatant: this.combatant,
            previousCombatant: this.previousCombatant,
            round: this.round,
            turn: this.turn,
            previousRound: this.previousRound,
            previousTurn: this.previousTurn
        };
    }
}
class ItemEvent extends CatEvent {
    constructor(item, pass, {options, updates, massApply = false} = {}) {
        super(pass);
        this.name = 'Item';
        this.trigger = Triggers.ItemTrigger;
        this.item = item;
        this.options = options;
        this.updates = updates;
        this.massApply = massApply;
        this.setContext(this.item.actor);
    }
    get unsortedTriggers() {
        let triggers = [];
        if (CatEvent.hasCatFlag(this.item, Triggers.ItemTrigger.type)) triggers.push(new Triggers.ItemTrigger(this.item, this.pass));
        triggers.push(...super.unsortedTriggers);
        return triggers.filter(trigger => trigger.fnMacros.length || trigger.embeddedMacros.length);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            options: this.options,
            updates: this.updates,
            massApply: this.massApply
        };
    }
}
class ItemsEvent extends CatEvent {
    constructor(items, pass, {ddbCharacter} = {}) {
        super(pass);
        this.name = 'Item';
        this.trigger = Triggers.ItemTrigger;
        this.items = items;
        this.ddbCharacter = ddbCharacter;
    }
    get unsortedTriggers() {
        let triggers = [];
        this.items.forEach(item => {
            if (CatEvent.hasCatFlag(item, Triggers.ItemTrigger.type)) triggers.push(new Triggers.ItemTrigger(item, this.pass));
        });
        return triggers.filter(trigger => trigger.fnMacros.length || trigger.embeddedMacros.length);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            ddbCharacter: this.ddbCharacter,
            massApply: true
        };
    }
}
class RestEvent extends CatEvent {
    constructor(actor, pass, {result, config} = {}) {
        super(pass);
        this.name = 'Rest';
        this.trigger = Triggers.RestTrigger;
        this.result = result;
        this.config = config;
        this.setContext(actor);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            result: this.result,
            config: this.config
        };
    }
}
class BaseRollEvent extends CatEvent {
    constructor(actor, pass, data = {}) {
        super(pass);
        this.data = data;
        this.config = data.config;
        this.dialog = data.dialog;
        this.message = data.message;
        this.options = data.options;
        this.roll = data.roll;
        this.setContext(actor);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            ...this.data,
            D20Bonus
        };
    }
}
class CheckEvent extends BaseRollEvent {
    constructor(actor, pass, data) {
        super(actor, pass, data);
        this.name = 'Check';
        this.trigger = Triggers.CheckTrigger;
        this.checkId = data.checkId;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            checkId: this.checkId
        };
    }
}
class SkillEvent extends BaseRollEvent {
    constructor(actor, pass, data) {
        super(actor, pass, data);
        this.name = 'Skill';
        this.trigger = Triggers.SkillTrigger;
        this.skillId = data.skillId;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            skillId: this.skillId
        };
    }
}
class SaveEvent extends BaseRollEvent {
    constructor(actor, pass, data) {
        super(actor, pass, data);
        this.name = 'Save';
        this.trigger = Triggers.SaveTrigger;
        this.saveId = data.saveId;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            saveId: this.saveId
        };
    }
}
class ToolEvent extends BaseRollEvent {
    constructor(actor, pass, data) {
        super(actor, pass, data);
        this.name = 'Tool';
        this.trigger = Triggers.ToolTrigger;
        this.toolId = data.toolId;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            toolId: this.toolId
        };
    }
}
class HitDieEvent extends BaseRollEvent {
    constructor(actor, pass, data) {
        super(actor, pass, data);
        this.name = 'HitDie';
        this.trigger = Triggers.HitDieTrigger;
        this.denomination = data.config.denomination;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            denomination: this.denomination
        };
    }
}
class TimeEvent extends CatEvent {
    constructor(actor, pass, {worldTime, diff, options} = {}) {
        super(pass);
        this.name = 'Time';
        this.trigger = Triggers.TimeTrigger;
        this.worldTime = worldTime;
        this.diff = diff;
        this.options = options;
        this.setContext(actor);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            worldTime: this.worldTime,
            diff: this.diff,
            options: this.options
        };
    }
}
class SummonEvent extends CatEvent {
    constructor(summon, pass, {updates} = {}) {
        super(pass);
        this.name = 'Summon';
        this.trigger = Triggers.SummonTrigger;
        this.updates = updates;
        this.setContext(summon.owner);
        this.summon = summon;
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            updates: this.updates,
            summon: this.summon
        };
    }
    get unsortedTriggers() {
        let triggers = [];
        if (this.summon.sourceDocument && CatEvent.hasCatFlag(this.summon.sourceDocument)) {
            triggers.push(new this.trigger(this.summon.sourceDocument, this.pass));
        }
        triggers.push(...super.unsortedTriggers);
        return triggers.filter(trigger => trigger.fnMacros.length || trigger.embeddedMacros.length);
    }
}
class CalledEvent extends CatEvent {
    constructor(actor, pass, data) {
        super(pass);
        this.name = 'Called';
        this.trigger = Triggers.CalledTrigger;
        this.data = data;
        this.setContext(actor);
    }
    appendData(data) {
        return {
            ...super.appendData(data),
            data: this.data
        };
    }
}
export default {
    CatEvent,
    WorkflowEvent,
    PreTargetingWorkflowEvent,
    TokenHitWorkflowEvent,
    TokenDamageWorkflowEvent,
    MovementEvent,
    GrappleEvent,
    RegionEvent,
    EffectEvent,
    CombatEvent,
    ItemEvent,
    ItemsEvent,
    RestEvent,
    CheckEvent,
    SkillEvent,
    SaveEvent,
    ToolEvent,
    HitDieEvent,
    TimeEvent,
    SummonEvent,
    CalledEvent
};
