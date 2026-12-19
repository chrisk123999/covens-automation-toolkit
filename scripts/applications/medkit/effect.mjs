import {constants} from '../../lib/_module.mjs';
import MedkitApp from './base.mjs';
const {fields} = foundry.data;

const SPECIAL_DURATION_GROUPS = {
    Workflow: ['endOfWorkflow', 'forceSave', 'dealtDamage', 'damaged', 'damagedByAlly', 'damagedByEnemy', 'damagedBySourceOrAlly', 'damagedBySourceAlly', 'hitByAnotherCreature', 'attackedByAnotherCreature', 'hitBySource', 'attackedBySource', 'missedBySource'],
    Turn: ['turnStart', 'turnEnd'],
    Movement: ['moveFinished', 'zeroSpeed'],
    HitPoints: ['tempHP', 'tempMaxHP', 'aboveZeroHP'],
    Grapple: ['grappleEnded']
};

export default class EffectMedkit extends MedkitApp {
    static DOCUMENT_TYPE = 'activeeffect';
    static DEFAULT_OPTIONS = {
        id: 'medkit-window-effect'
    };

    static PARTS = {
        ...MedkitApp.SHARED_PARTS,
        docprops: {template: 'modules/cat/templates/medkit/effect/docprops.hbs'},
        ...MedkitApp.GENERIC_PART,
        embedded: {template: 'modules/cat/templates/medkit/shared/embedded-tab.hbs'},
        macros: {template: 'modules/cat/templates/medkit/shared/registered-macros.hbs'}
    };

    static TABS = {
        sheet: {
            tabs: [
                {id: 'docprops', icon: 'fa-solid fa-sliders', label: 'CAT.MEDKIT.TABS.DocProps'},
                MedkitApp.GENERIC_TAB,
                {id: 'embedded', icon: 'fa-solid fa-feather-pointed', label: 'CAT.MEDKIT.TABS.Embedded'},
                {id: 'macros', icon: 'fa-solid fa-wand-magic-sparkles', label: 'CAT.MEDKIT.TABS.Macros'}
            ],
            initial: 'docprops'
        }
    };

    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        const flags = this._getFlags();
        context.fields = {
            hidden: new fields.BooleanField({label: _loc('CAT.MEDKIT.Effect.Hidden.Label')}),
            noAnimation: new fields.BooleanField({label: _loc('CAT.MEDKIT.Effect.NoAnimation.Label')}),
            grappleDrag: new fields.BooleanField({label: _loc('CAT.MEDKIT.Effect.GrappleDrag.Label')})
        };
        context.hidden = flags.hidden ?? false;
        context.noAnimation = flags.noAnimation ?? false;
        context.isGrappleSource = flags.identifier === 'grappleSource';
        context.grappleDrag = flags.grapple?.drag ?? true;
        context.animationCreate = this._animationFlagOption({key: 'effect-animation-create', label: _loc('CAT.MEDKIT.Effect.AnimationCreate.Label'), hint: _loc('CAT.MEDKIT.Effect.AnimationCreate.Tooltip'), path: 'animation.create', macroKey: 'create'});
        context.animationDelete = this._animationFlagOption({key: 'effect-animation-delete', label: _loc('CAT.MEDKIT.Effect.AnimationDelete.Label'), hint: _loc('CAT.MEDKIT.Effect.AnimationDelete.Tooltip'), path: 'animation.delete', macroKey: 'delete'});

        const pickedConditions = new Set(this._getStatusesValue());
        context.conditionChoices = constants.statusOptions
            .map(({value, label}) => ({value, label}))
            .sort((a, b) => a.label.localeCompare(b.label, 'en', {sensitivity: 'base'}))
            .map(c => ({...c, selected: pickedConditions.has(c.value)}));

        let pickedDurations = new Set(flags.specialDuration ?? []);
        const sortChoices = choices => choices
            .sort((a, b) => a.label.localeCompare(b.label, 'en', {sensitivity: 'base'}))
            .map(c => ({...c, selected: pickedDurations.has(c.value)}));
        const groupLabel = key => _loc(`CAT.MEDKIT.Effect.SpecialDurations.Groups.${key}`);
        const prefixedGroup = (key, options) => {
            const label = groupLabel(key);
            return {label, options: sortChoices(options.map(o => ({value: o.value, label: `${label}: ${o.label}`})))};
        };
        const statusChoices = suffix => constants.statusOptions.map(o => ({value: o.value + suffix, label: o.label}));
        const toolChoices = suffix => Object.entries(CONFIG.DND5E.tools).map(([key, tool]) => ({value: key + suffix, label: fromUuidSync(tool.id)?.name ?? key}));
        context.specialDurationGroups = [
            ...Object.entries(SPECIAL_DURATION_GROUPS).map(([key, list]) => ({
                label: groupLabel(key),
                options: sortChoices(list.map(k => ({value: k, label: _loc(`CAT.MEDKIT.Effect.SpecialDurations.${k}`)})))
            })),
            prefixedGroup('MissedAttack', [{value: 'missedAttack', label: _loc('CAT.MEDKIT.Effect.SpecialDurations.missedAttack')}, ...['mwak', 'rwak', 'msak', 'rsak'].map(type => ({value: 'missedAttack:' + type, label: CONFIG.DND5E.itemActionTypes[type]}))]),
            prefixedGroup('ConditionAdded', statusChoices('')),
            prefixedGroup('ConditionRemoved', statusChoices('Removed')),
            prefixedGroup('Equipped', Object.entries(CONFIG.DND5E.armorTypes).map(([key, label]) => ({value: key, label}))),
            prefixedGroup('Unequipped', Object.entries(CONFIG.DND5E.armorTypes).map(([key, label]) => ({value: key + 'Removed', label}))),
            prefixedGroup('ToolRolled', [{value: 'toolCheck', label: _loc('CAT.MEDKIT.Effect.SpecialDurations.toolCheck')}, ...toolChoices('')]),
            prefixedGroup('ToolFailed', toolChoices('Fail')),
            prefixedGroup('ToolSucceeded', toolChoices('Succeed'))
        ];
        pickedDurations = new Set(flags.disableCondition ?? []);
        context.disableConditionGroups = [
            {label: groupLabel('Turn'), options: sortChoices([{value: 'combatTurn', label: _loc('CAT.MEDKIT.Effect.DisableConditions.combatTurn')}])},
            prefixedGroup('ConditionAdded', statusChoices('')),
            prefixedGroup('Equipped', Object.entries(CONFIG.DND5E.armorTypes).map(([key, label]) => ({value: key, label})))
        ];

        this._prepareIdentifierField(context);
        return context;
    }
}
