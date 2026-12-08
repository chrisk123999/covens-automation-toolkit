import {summonUtils} from '../utilities/_module.mjs';
function renderCombatTracker(app, html, data) {
    const combatantRows = html.querySelectorAll('.combatant');
    combatantRows.forEach(combatantRow => {
        const combatantId = combatantRow.dataset.combatantId;
        const combatant = app.viewed.combatants.get(combatantId);
        if (!combatant?.actor) return;
        const summonData = summonUtils.getSummonData(combatant.actor);
        const isFollowerSummon = summonData?.initiative === 'follows';
        if (!isFollowerSummon) return;
        const ownerActor = summonData.owner;
        if (ownerActor) {
            const ownerCombatant = app.viewed.getCombatantsByActor(ownerActor)[0];
            if (ownerCombatant && ownerCombatant.initiative !== null) return;
        }
        const rollButton = combatantRow.querySelector(".combatant-control[data-action='rollInitiative']");
        if (rollButton) rollButton.remove();
    });
    html.querySelectorAll('.combatant-group[data-group-key*=":summons:"]').forEach(group => {
        const owner = fromUuidSync(group.dataset.groupKey.split(':summons:')[1]);
        const ownerCombatant = owner ? app.viewed.getCombatantsByActor(owner)[0] : undefined;
        if (ownerCombatant) group.querySelector('.name').innerText = _loc('DND5E.COMBAT.Group.Title', {name: ownerCombatant.name});
    });
}
export default {
    renderCombatTracker
};
