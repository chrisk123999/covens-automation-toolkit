function preItemRoll(workflow) {
    const activity = workflow.activity;
    if (workflow.item?.type !== 'spell' || !activity?.flags?.cat?.hidden || activity.consumption?.spellSlot) return;
    workflow.gps ??= {};
    workflow.gps.counterspellResolved = true;
}
export default {
    preItemRoll
};
