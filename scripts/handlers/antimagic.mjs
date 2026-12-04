import {documentUtils, queryUtils, regionUtils} from '../utilities/_module.mjs';
const refreshers = new Map();
function inField(fields, point) {
    return fields.some(region => region.polygonTree.testPoint(point));
}
function suppressionUpdate(document, suppressed, suppressedValues) {
    const stored = document.flags.cat?.antimagic;
    if (suppressed && !stored) return {_id: document.id, ...suppressedValues, 'flags.cat.antimagic': Object.fromEntries(Object.keys(suppressedValues).map(key => [key, document._source[key]]))};
    if (!suppressed && stored) return {_id: document.id, ...stored, 'flags.cat.antimagic': null};
}
const wallSenses = ['move', 'sight', 'light', 'sound'];
function splitSegment(fields, [x1, y1, x2, y2]) {
    const a = {x: x1, y: y1}, b = {x: x2, y: y2};
    const cuts = [0, 1];
    for (const region of fields) {
        for (const polygon of region.polygons) {
            const points = polygon.points;
            for (let i = 0; i < points.length; i += 2) {
                const c = {x: points[i], y: points[i + 1]};
                const d = {x: points[(i + 2) % points.length], y: points[(i + 3) % points.length]};
                const hit = foundry.utils.lineSegmentIntersection(a, b, c, d);
                if (hit && hit.t0 > 0 && hit.t0 < 1) cuts.push(hit.t0);
            }
        }
    }
    cuts.sort((m, n) => m - n);
    const at = t => [Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t)];
    const pieces = [];
    for (let i = 0; i < cuts.length - 1; i++) {
        if (cuts[i + 1] - cuts[i] < 1e-6) continue;
        const suppressed = inField(fields, {x: x1 + (x2 - x1) * (cuts[i] + cuts[i + 1]) / 2, y: y1 + (y2 - y1) * (cuts[i] + cuts[i + 1]) / 2});
        const last = pieces.at(-1);
        if (last && last.suppressed === suppressed) last.c = [last.c[0], last.c[1], ...at(cuts[i + 1])];
        else pieces.push({c: [...at(cuts[i]), ...at(cuts[i + 1])], suppressed});
    }
    return pieces;
}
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
async function refreshWalls(scene, fields) {
    const deletes = [], creates = [];
    for (const {data, walls} of baseWalls(scene)) {
        const pieces = splitSegment(fields, data.c);
        const plain = pieces.length === 1 && !pieces[0].suppressed;
        if (plain ? walls.length === 1 && !walls[0].flags.cat?.antimagicSplit : sameLayout(walls, pieces)) continue;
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
}
async function refresh(scene) {
    const fields = scene.regions.filter(region => regionUtils.isAntimagic(region));
    await refreshWalls(scene, fields);
    const lightUpdates = scene.lights.filter(light => regionUtils.isMagical(fromUuidSync(light.flags.cat?.region ?? '', {strict: false}))).map(light => {
        return suppressionUpdate(light, inField(fields, {x: light.x, y: light.y}), {hidden: true});
    }).filter(Boolean);
    if (lightUpdates.length) await documentUtils.updateEmbeddedDocuments(scene, 'AmbientLight', lightUpdates);
}
function queue(scene) {
    if (!scene || !queryUtils.isTheGM()) return;
    if (!refreshers.has(scene.id)) refreshers.set(scene.id, foundry.utils.debounce(() => refresh(scene), 100));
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
