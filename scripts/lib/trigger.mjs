import {constants, EmbeddedMacros} from '../lib/_module.mjs';
import {automationUtils, documentUtils, rollUtils, tokenUtils} from '../utilities/_module.mjs';
class Trigger {
    static get type() {
        if (this === Trigger) return null;
        throw new Error (`${this.name} must define a type!`);
    }
    static hasMacros(document, pass) {
        const flags = document.flags?.cat;
        const type = this.type;
        if (flags?.embeddedMacros?.some(macro => macro.event === type && macro.pass === pass)) return true;
        if (!constants.macros.hasPass(type, pass)) return false;
        if (flags?.macros?.[type]?.some(entry => constants.macros.getFnMacros(entry.source, entry.rules, entry.identifier, type, pass))) return true;
        const mastery = constants.macros.getMasteryMacroData(document, type);
        return !!mastery && !!constants.macros.getFnMacros(mastery.source, mastery.rules, mastery.identifier, type, pass);
    }
    constructor(document, pass, data) {
        this.type = this.constructor.type;
        this.document = document;
        this.identifier = documentUtils.getIdentifier(document);
        this.name = (document.documentName === 'Activity' ? document.item.name.slugify() + '|' : '') + document.name.slugify();
        this.pass = pass;
        this.fnMacros = [];
        this.embeddedMacros = [];
        if (data && typeof data === 'object') Object.entries(data).forEach(([key, value]) => this[key] = value);
        if (!this.castData) this.castData = documentUtils.getSavedCastData(document);
        if (!this.castData.saveDC) this.castData.saveDC = documentUtils.getSavedCastData(document).saveDC;
        const fnMacroData = this.document.flags.cat?.macros?.[this.constructor.type] ?? [];
        const masteryMacroData = constants.macros.getMasteryMacroData(this.document, this.constructor.type);
        const addMastery = masteryMacroData && !fnMacroData.some(entry => entry.source === 'mastery' && entry.identifier === masteryMacroData.identifier);
        this.processFnMacros(addMastery ? [...fnMacroData, masteryMacroData] : fnMacroData, pass);
        this.processEmbeddedMacro();
        if (this.distances) this.processDistanceMacros();
    }
    processFnMacros(data, pass) {
        this.fnMacros = data.map(i => constants.macros.getFnMacros(i.source, i.rules, i.identifier, this.constructor.type, pass)).filter(i => i);
    }
    processEmbeddedMacro() {
        this.embeddedMacros = new EmbeddedMacros(this.document).getMacros(this.constructor.type, this.pass);
    }
    filterDistance(macro, fnMacro) {
        const target = this.targetToken || this.sourceToken;
        if (!this.distances || !target) return false;
        const getConfig = (key) => {
            if (fnMacro.generic) return automationUtils.getGenericConfigValue(this.document, fnMacro.source, fnMacro.identifier, key, {rules: fnMacro.rules});
            const configDocument = this.document.documentName === 'Activity' ? this.document.item : this.document;
            return automationUtils.getConfigValue(configDocument, key);
        };
        const disabled = macro.configDisabled ? getConfig(macro.configDisabled) : macro.disabled;
        if (disabled) {
            const actor = this.targetToken.actor;
            if (actor && disabled.some(reason => actor.statuses.has(reason))) return false;
        }
        const dispositions = macro.configDispositions ? getConfig(macro.configDispositions) : macro.dispositions;
        if (dispositions) {
            const isEnemy = tokenUtils.isEnemy(this.token, this.targetToken);
            const isAlly = !isEnemy;
            if (!(dispositions.includes('all') || (dispositions.includes('ally') && isAlly) || (dispositions.includes('enemy') && isEnemy))) return false;
        }
        let maxDistance = macro.configDistance ? getConfig(macro.configDistance) : macro.distance;
        if (typeof maxDistance === 'string') maxDistance = rollUtils.rollDiceSync(maxDistance, {document: this.document, options: {maximize: true}}).total;
        if (maxDistance !== undefined) {
            const distance = this.distances[target.id] ?? Infinity;
            if (distance < 0 || maxDistance < distance) return false;
        }
        return macro;
    }
    processDistanceMacros() {
        if (this.fnMacros.length) {
            this.fnMacros.forEach(fnMacro => fnMacro.macros = fnMacro.macros.map(macro => this.filterDistance(macro, fnMacro)).filter(Boolean));
            this.fnMacros = this.fnMacros.filter(fnMacro => fnMacro.macros.length);
        }
        if (this.embeddedMacros.length) {
            this.embeddedMacros.forEach(embeddedMacro => embeddedMacro.macros = embeddedMacro.macros.map(macro => this.filterDistance(macro, embeddedMacro)).filter(Boolean));
            this.embeddedMacros = this.embeddedMacros.filter(embeddedMacro => embeddedMacro.macros.length);
        }
    }
}
class RollTrigger extends Trigger {
    static get type() { return 'roll'; }
}
class MoveTrigger extends Trigger {
    static get type() { return 'move'; }
}
class GrappleTrigger extends Trigger {
    static get type() { return 'grapple'; }
}
class RegionTrigger extends Trigger {
    static get type() { return 'region'; }
}
class EffectTrigger extends Trigger {
    static get type() { return 'effect'; }
}
class CombatTrigger extends Trigger {
    static get type() { return 'combat'; }
}
class AuraTrigger extends Trigger {
    static get type() { return 'aura'; }
}
class ItemTrigger extends Trigger {
    static get type() { return 'item'; }
}
class RestTrigger extends Trigger {
    static get type() { return 'rest'; }
}
class CheckTrigger extends Trigger {
    static get type() { return 'check'; }
}
class SkillTrigger extends Trigger {
    static get type() { return 'skill'; }
}
class SaveTrigger extends Trigger {
    static get type() { return 'save'; }
}
class ToolTrigger extends Trigger {
    static get type() { return 'tool'; }
}
class HitDieTrigger extends Trigger {
    static get type() { return 'hitDie'; }
}
class TimeTrigger extends Trigger {
    static get type() { return 'time'; }
}
class SummonTrigger extends Trigger {
    static get type() { return 'summon'; }
}
class CalledTrigger extends Trigger {
    static get type() { return 'called'; }
}
export default {
    Trigger,
    RollTrigger,
    MoveTrigger,
    GrappleTrigger,
    RegionTrigger,
    EffectTrigger,
    CombatTrigger,
    AuraTrigger,
    ItemTrigger,
    RestTrigger,
    CheckTrigger,
    SkillTrigger,
    SaveTrigger,
    ToolTrigger,
    HitDieTrigger,
    TimeTrigger,
    SummonTrigger,
    CalledTrigger
};
