import {Logging} from '../lib/_module.mjs';
import {animationUtils, automationUtils, genericUtils, regionUtils} from '../utilities/_module.mjs';
const fields = foundry.data.fields;
export class RegisteredAnimations {
    #animationSchema;
    #multiAnimationSchema;
    constructor() {
        this.animations = new Map();
        this.#animationSchema = new fields.SchemaField({
            source: new fields.StringField({required: true, nullable: false}),
            identifier: new fields.StringField({required: true, nullable: false}),
            name: new fields.StringField({required: true, nullable: false}),
            macros: new fields.ObjectField({required: true, nullable: false}),
            inputs: new fields.ArrayField(new fields.StringField({required: true, nullable: false}), {required: true, nullable: false}),
            requirements: new fields.ArrayField(new fields.StringField({required: false, nullable: false}), {required: false}),
            config: new fields.ObjectField({required: false, nullable: false}),
            category: new fields.StringField({required: false, nullable: false}),
            sound: new fields.StringField({required: false, nullable: false}),
            impactSound: new fields.StringField({required: false, nullable: false}),
            manual: new fields.ArrayField(new fields.StringField({required: true, nullable: false, choices: ['cast', 'beam', 'hit', 'token', 'area', 'fill', 'wallStrip', 'aura']}), {required: false}),
            credits: new fields.ArrayField(new fields.SchemaField({
                name: new fields.StringField({required: true, nullable: false}),
                discord: new fields.StringField({required: false, nullable: false}),
                patreon: new fields.StringField({required: false, nullable: false})
            }), {required: false, nullable: false})
        });
        this.#multiAnimationSchema = new fields.ArrayField(new fields.ObjectField({required: true, nullable: false}));
    }
    #makeKey(source, identifier) {
        return source + '|' + identifier;
    }
    registerAnimation(data) {
        const validationError = this.#animationSchema.validate(data);
        if (validationError) {
            Logging.addRegistrationError(data, 'animation', validationError.asError());
            return false;
        }
        const {source, identifier, name, macros, inputs} = data;
        this.animations.set(this.#makeKey(source, identifier), new Animation(source, identifier, name, macros, inputs, data));
        return true;
    }
    registerAnimations(data = []) {
        const validationError = this.#multiAnimationSchema.validate(data);
        if (validationError) {
            Logging.addRegistrationError(data, 'animation', validationError.asError());
            return false;
        }
        return data.map(i => this.registerAnimation(i));
    }
    getAnimation(source, identifier) {
        return this.animations.get(this.#makeKey(source, identifier));
    }
    getGenericAnimationConfig(document, source, identifier, settingKey, key) {
        const animationData = automationUtils.getGenericConfigValue(document, source, identifier, settingKey);
        if (!animationData) return;
        const value = document.flags.cat?.animationGenericConfig?.[source]?.[identifier]?.[animationData.source]?.[animationData.identifier]?.[key];
        if (value != undefined) return this.#availableChoice(animationData.source, animationData.identifier, key, value);
        return this.getAnimationConfig(document, animationData.source, animationData.identifier, key, {skipDocument: true});
    }
    getAnimationConfig(document, source, identifier, key, {skipDocument = false} = {}) {
        const value = !skipDocument ? document.flags?.cat?.animationConfig?.[source]?.[identifier]?.[key] : undefined;
        return this.#availableChoice(source, identifier, key, value ?? this.getAnimation(source, identifier)?.config?.[key]?.default);
    }
    #availableChoice(source, identifier, key, value) {
        const choices = this.getAnimation(source, identifier)?.config?.[key]?.options;
        if (!choices) return value;
        const available = choice => !choice?.requirements?.length || choice.requirements.every(requirement => animationUtils.meetsRequirement(requirement));
        if (available(choices[value])) return value;
        return Object.keys(choices).find(choice => available(choices[choice])) ?? value;
    }
    getEffectAnimationConfig(effect, type, key) {
        const animationData = effect.flags.cat?.animation?.[type];
        if (!animationData) return;
        const value = animationData.config?.[key];
        if (value != undefined) return this.#availableChoice(animationData.source, animationData.identifier, key, value);
        return this.getAnimationConfig(effect, animationData.source, animationData.identifier, key, {skipDocument: true});
    }
    getEffectAnimationConfigs(effect, type) {
        const animationData = effect.flags.cat?.animation?.[type];
        if (!animationData) return {};
        const configs = genericUtils.deepClone(animationData.config ?? {});
        const animation = this.getAnimation(animationData.source, animationData.identifier);
        if (animation?.config) Object.keys(animation.config).forEach(key => configs[key] = this.getEffectAnimationConfig(effect, type, key));
        return configs;
    }
}
class Animation {
    constructor(source, identifier, name, macros, inputs, {requirements, config, category, credits, sound = '', impactSound = '', manual = []} = {}) {
        this.source = source;
        this.identifier = identifier;
        this.name = name;
        this.macros = macros;
        this.inputs = inputs;
        this.requirements = requirements;
        this.ownSound = Object.keys(config ?? {}).some(key => key.startsWith('sound'));
        this.config = this.ownSound ? config : {
            ...config,
            sound: {default: sound, type: 'file', sequencer: true, fileType: 'audio', label: 'CAT.Sound.Label', hint: 'CAT.Sound.Hint'},
            impactSound: {default: impactSound, type: 'file', sequencer: true, fileType: 'audio', label: 'CAT.ImpactSound.Label', hint: 'CAT.ImpactSound.Hint'},
            soundVolume: {default: 0.8, type: 'number', label: 'CAT.SoundVolume.Label', hint: 'CAT.SoundVolume.Hint'}
        };
        this.manual = manual;
        if (manual.length) this.config = {
            manual: {default: false, type: 'checkbox', label: 'CAT.Animation.Manual.Label', hint: 'CAT.Animation.Manual.Hint'},
            ...this.config,
            ...Object.fromEntries(manual.map(role => ['manual' + role.capitalize(), {default: '', type: 'file', sequencer: true, label: 'CAT.Animation.Manual.' + role.capitalize() + '.Label', hint: 'CAT.Animation.Manual.' + role.capitalize() + '.Hint'}]))
        };
        this.category = category ?? 'default';
        this.credits = credits;
    }
    getMacros(options) {
        return this.manual.length && options.manual ? this.manualMacros(options) : this.macros;
    }
    manualMacros(options) {
        let cast = !!options.manualCast;
        const persistName = doc => 'cat-manual-' + doc.uuid;
        const addRegion = (sequence, region, path) => {
            if (options.manualFill) sequence.effect()
                .name(persistName(region))
                .file(options.manualFill)
                .atLocation(region.bounds.center)
                .size({width: region.bounds.width, height: region.bounds.height})
                .mask(region)
                .belowTokens()
                .fadeIn(1000)
                .fadeOut(1000)
                .persist()
                .tieToDocuments(region);
            if (options.manualWallStrip && path) regionUtils.pathSegments(path).forEach(([start, end]) => sequence.effect()
                .name(persistName(region))
                .file(options.manualWallStrip)
                .atLocation(start)
                .stretchTo(end, {onlyX: true})
                .fadeIn(500)
                .fadeOut(1000)
                .persist()
                .tieToDocuments(region));
        };
        const play = (key, ...args) => {
            const effect = args.find(arg => arg instanceof ActiveEffect);
            const region = args.find(arg => arg?.documentName === 'Region');
            const tokens = args.flat().filter(arg => arg instanceof TokenDocument);
            const playOptions = args.findLast(arg => arg?.constructor === Object) ?? {};
            const hasSource = tokens.length > 1 || (this.inputs[0] === 'sourceToken' && !effect);
            const source = hasSource ? tokens[0] : undefined;
            const targets = (hasSource ? tokens.slice(1) : tokens).filter(target => target.object);
            const missed = playOptions.missed ?? (playOptions.hit === false || playOptions.saved === true);
            const sequence = new Sequence();
            if (key === 'reshape') {
                if (!region) return;
                Sequencer.EffectManager.endEffects({name: persistName(region)});
                addRegion(sequence, region, playOptions.path);
                return sequence.play();
            }
            if (cast && source?.object) sequence.effect().file(options.manualCast).atLocation(source.object).scaleToObject(1.5).wait(600);
            if (source) cast = false;
            for (const target of targets) {
                if (options.manualBeam && source?.object && source !== target) sequence.effect().file(options.manualBeam).atLocation(source.object).stretchTo(target.object).missed(missed).waitUntilFinished(-600);
                if (options.manualToken && !effect) sequence.effect().file(options.manualToken).atLocation(target.object).scaleToObject(1.5);
                if (options.manualHit && !missed) sequence.effect().file(options.manualHit).atLocation(target.object).scaleToObject(1.5);
                if (options.manualAura && effect) sequence.effect().name(persistName(effect)).file(options.manualAura).attachTo(target.object).scaleToObject(1.5).belowTokens().fadeIn(500).fadeOut(500).persist().tieToDocuments(effect);
            }
            if (region) {
                if (options.manualArea) sequence.effect().file(options.manualArea).atLocation(region.bounds.center).size({width: region.bounds.width, height: region.bounds.height}).waitUntilFinished(-500);
                addRegion(sequence, region, playOptions.path);
                if (options.manualHit) (playOptions.targets ?? []).filter(target => (target.saved === false || target.hit === true) && target.token?.object).forEach(target => sequence.effect().file(options.manualHit).atLocation(target.token.object).scaleToObject(1.5));
            }
            if (this.ownSound && options.sound && (targets.length || region)) animationUtils.playSound(options.sound, {volume: options.soundVolume});
            if (sequence.sections.length) return sequence.play();
        };
        return Object.fromEntries(Object.keys(this.macros).map(key => [key, ['end', 'remove', 'preRemove', 'delete'].includes(key) ? () => {} : (...args) => play(key, ...args)]));
    }
}
export default {
    RegisteredAnimations,
    Animation
};
