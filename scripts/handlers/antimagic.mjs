import regionShapes from '../lib/regionShapes.mjs';
import {automationUtils, documentUtils, queryUtils, regionUtils} from '../utilities/_module.mjs';
const refreshers = new Map();
const semaphore = new foundry.utils.Semaphore();
function suppressionUpdate(document, suppressed, suppressedValues) {
    const stored = document.flags.cat?.antimagic;
    if (suppressed && !stored) return {_id: document.id, ...suppressedValues, 'flags.cat.antimagic': Object.fromEntries(Object.keys(suppressedValues).map(key => [key, document._source[key]]))};
    if (!suppressed && stored) return {_id: document.id, ...stored, 'flags.cat.antimagic': null};
}
const wallSenses = ['move', 'sight', 'light', 'sound'];
function baseWalls(scene) {
    const bases = new Map();
    for (const wall of scene.walls) {
        if (!regionUtils.isMagical(fromUuidSync(wall.flags.cat?.pathRegion ?? '', {strict: false}))) continue;
        const split = wall.flags.cat?.antimagicSplit;
        const key = split?.group ?? wall.id;
        if (!bases.has(key)) {
            const data = wall.toObject();
            delete data._id;
            if (split) Object.assign(data, split.original);
            else if (wall.flags.cat?.antimagic) Object.assign(data, wall.flags.cat.antimagic);
            delete data.flags.cat.antimagic;
            delete data.flags.cat.antimagicSplit;
            bases.set(key, {data, walls: []});
        }
        bases.get(key).walls.push(wall);
    }
    return bases.values();
}
function sameLayout(walls, pieces) {
    if (walls.length !== pieces.length) return false;
    return pieces.every(piece => walls.some(wall => !!wall.flags.cat?.antimagicSplit?.suppressed === piece.suppressed && wall.c.every((value, i) => Math.abs(value - piece.c[i]) < 1)));
}
async function redrawWall([uuid, wasCut]) {
    const region = fromUuidSync(uuid, {strict: false});
    const item = region?.parent.isView && regionUtils.getActivity(region)?.item;
    if (!item) return;
    const {animation, options} = automationUtils.getResolvedAnimation(item, 'animation');
    if (!animation?.macros?.reshape) return;
    if (!wasCut && !Sequencer.EffectManager.effects.some(({data}) => data.tiedDocuments?.includes(uuid))) return;
    await animation.macros.reshape(region, {...options, path: regionUtils.getStandingPath(region)});
}
async function refreshWalls(scene, fields) {
    const deletes = [], creates = [];
    const changed = new Map();
    for (const {data, walls} of baseWalls(scene)) {
        const pieces = regionShapes.splitSegment(fields, data.c);
        const plain = pieces.length === 1 && !pieces[0].suppressed;
        if (plain ? walls.length === 1 && !walls[0].flags.cat?.antimagicSplit : sameLayout(walls, pieces)) continue;
        const uuid = data.flags.cat.pathRegion;
        changed.set(uuid, changed.get(uuid) || walls.some(wall => wall.flags.cat.antimagicSplit));
        deletes.push(...walls.map(wall => wall.id));
        if (plain) {
            creates.push(data);
            continue;
        }
        const group = foundry.utils.randomID();
        const original = Object.fromEntries(['c', ...wallSenses].map(key => [key, data[key]]));
        creates.push(...pieces.map(piece => foundry.utils.mergeObject(foundry.utils.deepClone(data), {
            c: piece.c,
            ...(piece.suppressed ? Object.fromEntries(wallSenses.map(key => [key, 0])) : {}),
            flags: {cat: {antimagicSplit: {group, original, suppressed: piece.suppressed}}}
        })));
    }
    if (deletes.length) await documentUtils.deleteEmbeddedDocuments(scene, 'Wall', deletes);
    if (creates.length) await documentUtils.createEmbeddedDocuments(scene, 'Wall', creates);
    return [...changed];
}
// Magical darkness, flat panels, side regions and walls without Wall documents lose the part of their region inside a field
function losesArea(region) {
    const {flatPanel, pathRegion, pathSide, pathWalls} = region.flags.cat ?? {};
    if (flatPanel) return regionUtils.isMagical(fromUuidSync(pathRegion, {strict: false}));
    return (regionUtils.isMagicalDarkness(region) || pathSide || pathWalls === null) && regionUtils.isMagical(region);
}
function sameHoles(shapes, holes) {
    return shapes.length === holes.length && shapes.every((shape, i) => shape.points.length === holes[i].points.length && shape.points.every((value, j) => Math.abs(value - holes[i].points[j]) < 1));
}
async function refreshAreas(scene, fields) {
    const updates = [];
    const redraws = [];
    for (const region of scene.regions.filter(losesArea)) {
        const shapes = regionUtils.getUncutShapes(region);
        const bounds = regionUtils.getUncutBounds(region);
        const {bottom, top} = region.elevation;
        const holes = fields.filter(field => field.elevation.bottom <= top && field.elevation.top >= bottom && field.bounds.intersects(bounds))
            .flatMap(field => field.polygons.filter(polygon => polygon.isPositive).map(({points}) => ({type: 'polygon', hole: true, points: points.map(Math.round)})));
        if (sameHoles(region._source.shapes.slice(shapes.length), holes)) continue;
        updates.push({_id: region.id, shapes: [...shapes, ...holes], 'flags.cat.antimagicHoles': holes.length});
        if (region.flags.cat.pathWalls === null) redraws.push([region.uuid, region.flags.cat.antimagicHoles > 0]);
    }
    if (updates.length) await documentUtils.updateEmbeddedDocuments(scene, 'Region', updates, {cat: {antimagic: true}});
    return redraws;
}
async function refresh(scene) {
    const fields = scene.regions.filter(region => regionUtils.isAntimagic(region));
    const walls = await refreshWalls(scene, fields.map(region => region.clone({'restriction.enabled': false, _shapeConstraints: null})));
    const areas = await refreshAreas(scene, fields);
    const lightUpdates = scene.lights.filter(light => regionUtils.isMagical(fromUuidSync(light.flags.cat?.region ?? '', {strict: false}))).map(light => {
        return suppressionUpdate(light, regionShapes.isInRegions(fields, {x: light.x, y: light.y}), {hidden: true});
    }).filter(Boolean);
    if (lightUpdates.length) await documentUtils.updateEmbeddedDocuments(scene, 'AmbientLight', lightUpdates);
    await Promise.all([...walls, ...areas].map(redrawWall));
}
function queue(scene) {
    if (!scene || !queryUtils.isTheGM()) return;
    if (!refreshers.has(scene.id)) refreshers.set(scene.id, foundry.utils.debounce(() => semaphore.add(refresh, scene), 100));
    refreshers.get(scene.id)();
}
function regionChanged(region) {
    queue(region.parent);
}
function behaviorChanged(behavior) {
    if (behavior.type === 'dnd5e.antimagic') queue(behavior.parent?.parent);
}
function wallChanged(wall) {
    if (wall.flags.cat?.pathRegion) queue(wall.parent);
}
function lightChanged(light) {
    if (light.flags.cat?.region) queue(light.parent);
}
export default {
    regionChanged,
    behaviorChanged,
    wallChanged,
    lightChanged
};
